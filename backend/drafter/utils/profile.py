from datetime import datetime

from langchain.chat_models import init_chat_model
from pydantic import BaseModel, ValidationInfo, field_validator, model_validator
from sqlalchemy import func
from sqlmodel import Session, SQLModel, desc, select

from drafter.schema import CheckedJob, DisabledBy, SearchProfile
from drafter.telegram_api_wrapper import delete_message, send_message
from drafter.upwork_graphql_wrapper import validate_query
from shared import (
    BadRequestException,
    ForbiddenException,
    OffsetPaginationRequest,
    RedisLockError,
    get_logger,
    get_redis_lock,
)
from user.schema import UserRole
from user.utils import UserRepresent

logger = get_logger(__name__)


SEARCH_PROFILE_FIELD_LIMITS = {
    "validation_prompt": {"min": 10, "max": 10000, "label": "Validation prompt"},
    "cover_letter_prompt": {"min": 10, "max": 16000, "label": "Cover letter prompt"},
    "cover_letter_refinement_prompt": {
        "min": 10,
        "max": 16000,
        "label": "Cover letter refinement prompt",
    },
    "screening_question_prompt": {
        "min": 10,
        "max": 16000,
        "label": "Screening question prompt",
    },
    "screening_question_refinement_prompt": {
        "min": 10,
        "max": 16000,
        "label": "Screening question refinement prompt",
    },
}


PER_USER_MAXIMUM_ACTIVE_PROFILE_LIMIT: int = 3

PER_USER_MAXIMUM_TOTAL_PROFILE_LIMIT: int = 10


class SearchProfilePayload(BaseModel):
    model: str
    model_api_key: str
    query: str

    validation_prompt: str | None = None

    cover_letter_prompt: str
    cover_letter_refinement_prompt: str | None = None

    screening_question_prompt: str | None = None
    screening_question_refinement_prompt: str | None = None

    telegram_api: str
    telegram_receiver_id: str

    generate_draft_even_if_have_attachments: bool = False
    total_spend_usd: float = 1.0

    hire_rate: float = 40.0
    review: float = 4.0

    active_hours_start: int | None = None
    active_hours_end: int | None = None

    @field_validator(
        "active_hours_start",
        "active_hours_end",
    )
    @classmethod
    def validate_active_hours_range(cls, v: int | None) -> int | None:
        if v is not None and (v < 0 or v > 23):
            raise BadRequestException("Active hours must be between 0 and 23.")
        return v

    @field_validator(
        "validation_prompt",
        "cover_letter_prompt",
        "cover_letter_refinement_prompt",
        "screening_question_prompt",
        "screening_question_refinement_prompt",
    )
    @classmethod
    def trim_and_validate_fields(
        cls, v: str | None, info: ValidationInfo
    ) -> str | None:
        field_name = info.field_name

        if v is None:
            return None

        trimmed = v.strip()
        if not trimmed:
            raise BadRequestException(
                f"Field '{field_name}' cannot be empty or contain only whitespace."
            )

        if field_name in SEARCH_PROFILE_FIELD_LIMITS:
            limits = SEARCH_PROFILE_FIELD_LIMITS[field_name]
            min_len = limits["min"]
            max_len = limits["max"]
            label = limits["label"]

            if len(trimmed) < min_len or len(trimmed) > max_len:
                raise BadRequestException(
                    f"{label} must be between {min_len} and {max_len} characters."
                )

        return trimmed

    @field_validator("query")
    @classmethod
    def validate_query_field(cls, v: str) -> str:
        try:
            return validate_query(v)
        except ValueError as e:
            raise BadRequestException(str(e))

    @model_validator(mode="after")
    def validate_credentials(self):
        if (
            self.screening_question_refinement_prompt
            and not self.screening_question_prompt
        ):
            raise BadRequestException(
                "'Screening question refinement prompt' requires 'Screening question prompt' to be set."
            )

        if (self.active_hours_start is None) != (self.active_hours_end is None):
            raise BadRequestException(
                "Both active hours start and end must be set, or both must be empty."
            )

        if (
            self.active_hours_start is not None
            and self.active_hours_start == self.active_hours_end
        ):
            raise BadRequestException(
                "Active hours start and end cannot be the same. Use a time range."
            )

        try:
            init_chat_model(self.model, api_key=self.model_api_key).invoke("Hello!")
        except Exception as e:
            logger.debug(
                f"SearchProfilePayload, validate model configuration, error: {e}"
            )
            raise BadRequestException("Invalid Model configuration.")

        try:
            result = send_message(
                bot_token=self.telegram_api,
                chat_id=self.telegram_receiver_id,
                message="Telegram validation successful.",
            )
            logger.debug(
                f"SearchProfilePayload, validate telegram credentials, send test message, telegram_response: {result}"
            )

            delete_message(
                bot_token=self.telegram_api,
                chat_id=self.telegram_receiver_id,
                message_id=result[0].message_id,
            )
            logger.debug(
                "SearchProfilePayload, validate telegram credentials, deleted test message"
            )
        except Exception as e:
            logger.debug(
                f"SearchProfilePayload, validate telegram credentials, error: {e}"
            )
            raise BadRequestException("Invalid Telegram configuration.")

        return self


def internal_check_query_receiver_uniqueness(
    session: Session,
    query: str,
    receiver_id: str,
    exclude_profile_id: str | None = None,
) -> None:
    statement = select(SearchProfile).where(
        SearchProfile.query == query,
        SearchProfile.telegram_receiver_id == receiver_id,
    )
    if exclude_profile_id:
        statement = statement.where(SearchProfile.id != exclude_profile_id)

    existing = session.exec(statement).first()
    if existing:
        raise BadRequestException(
            "A profile with this query and receiver already exists."
        )


def profile_create(
    session: Session, payload: SearchProfilePayload, user: UserRepresent
):
    try:
        with get_redis_lock(
            name=f"drafter:profile_create:{user.username}",
            expire_seconds=60,
            blocking=False,
        ):
            total_count_statement = (
                select(func.count())
                .select_from(SearchProfile)
                .where(SearchProfile.created_by == user.username)
            )
            total_count = session.exec(total_count_statement).one()

            if total_count >= PER_USER_MAXIMUM_TOTAL_PROFILE_LIMIT:
                raise BadRequestException(
                    f"You have reached the maximum total profile limit ({PER_USER_MAXIMUM_TOTAL_PROFILE_LIMIT})."
                )

            active_count_statement = (
                select(func.count())
                .select_from(SearchProfile)
                .where(
                    SearchProfile.created_by == user.username,
                    SearchProfile.disabled == False,  # noqa
                )
            )
            active_count = session.exec(active_count_statement).one()

            if active_count >= PER_USER_MAXIMUM_ACTIVE_PROFILE_LIMIT:
                raise BadRequestException(
                    f"You have reached the maximum active profile limit ({PER_USER_MAXIMUM_ACTIVE_PROFILE_LIMIT})."
                )

            internal_check_query_receiver_uniqueness(
                session, payload.query, payload.telegram_receiver_id
            )

            profile = SearchProfile(
                model=payload.model,
                model_api_key=payload.model_api_key,
                query=payload.query,
                validation_prompt=payload.validation_prompt,
                cover_letter_prompt=payload.cover_letter_prompt,
                cover_letter_refinement_prompt=payload.cover_letter_refinement_prompt,
                screening_question_prompt=payload.screening_question_prompt,
                screening_question_refinement_prompt=payload.screening_question_refinement_prompt,
                telegram_api=payload.telegram_api,
                telegram_receiver_id=payload.telegram_receiver_id,
                generate_draft_even_if_have_attachments=payload.generate_draft_even_if_have_attachments,
                total_spend_usd=payload.total_spend_usd,
                hire_rate=payload.hire_rate,
                review=payload.review,
                active_hours_start=payload.active_hours_start,
                active_hours_end=payload.active_hours_end,
                created_by=user.username,
            )

            session.add(profile)
            session.commit()
            session.refresh(profile)
    except RedisLockError:
        raise BadRequestException(
            "Currently this function is blocked by system. Try again later."
        )


def profile_update(
    session: Session,
    profile_id: str,
    payload: SearchProfilePayload,
    user: UserRepresent,
):
    statement = select(SearchProfile).where(SearchProfile.id == profile_id)
    profile = session.exec(statement).first()

    if not profile:
        raise BadRequestException("Profile not found.")

    if profile.created_by != user.username:
        raise ForbiddenException()

    if (
        profile.query != payload.query
        or profile.telegram_receiver_id != payload.telegram_receiver_id
    ):
        internal_check_query_receiver_uniqueness(
            session,
            payload.query,
            payload.telegram_receiver_id,
            exclude_profile_id=profile_id,
        )

    profile.model = payload.model
    profile.model_api_key = payload.model_api_key
    profile.query = payload.query
    profile.validation_prompt = payload.validation_prompt
    profile.cover_letter_prompt = payload.cover_letter_prompt
    profile.cover_letter_refinement_prompt = payload.cover_letter_refinement_prompt
    profile.screening_question_prompt = payload.screening_question_prompt
    profile.screening_question_refinement_prompt = (
        payload.screening_question_refinement_prompt
    )
    profile.telegram_api = payload.telegram_api
    profile.telegram_receiver_id = payload.telegram_receiver_id
    profile.generate_draft_even_if_have_attachments = (
        payload.generate_draft_even_if_have_attachments
    )
    profile.total_spend_usd = payload.total_spend_usd
    profile.hire_rate = payload.hire_rate
    profile.review = payload.review
    profile.active_hours_start = payload.active_hours_start
    profile.active_hours_end = payload.active_hours_end

    session.add(profile)
    session.commit()
    session.refresh(profile)


class SearchProfileRepresent(SQLModel):
    id: str
    model: str
    model_api_key: str
    query: str
    validation_prompt: str | None
    cover_letter_prompt: str
    cover_letter_refinement_prompt: str | None
    screening_question_prompt: str | None
    screening_question_refinement_prompt: str | None
    telegram_api: str
    telegram_receiver_id: str
    generate_draft_even_if_have_attachments: bool
    total_spend_usd: float
    hire_rate: float
    review: float
    active_hours_start: int | None
    active_hours_end: int | None
    disabled: bool
    disabled_by: str | None
    system_error_reason: str | None
    created_at: datetime
    created_by: str


def profile_get(
    session: Session, profile_id: str, user: UserRepresent
) -> SearchProfileRepresent:
    statement = select(SearchProfile).where(SearchProfile.id == profile_id)
    profile = session.exec(statement).first()

    if not profile:
        raise BadRequestException("Profile not found.")

    if profile.created_by != user.username and user.role != UserRole.ADMIN:
        raise ForbiddenException()

    profile_represent = SearchProfileRepresent.model_validate(profile)
    if profile.disabled_by == DisabledBy.SYSTEM_ERROR:
        if user.role == UserRole.ADMIN:
            pass
        else:
            profile_represent.system_error_reason = "Ask an admin to check the error for you. You are not authorized to see the system error log message."
    else:
        profile_represent.system_error_reason = None

    return profile_represent


def profile_delete(session: Session, profile_id: str, user: UserRepresent):
    statement = select(SearchProfile).where(SearchProfile.id == profile_id)
    profile = session.exec(statement).first()

    if not profile:
        raise BadRequestException("Profile not found.")

    if profile.created_by != user.username and user.role != UserRole.ADMIN:
        raise ForbiddenException()

    session.delete(profile)
    session.commit()


def profile_enable(session: Session, profile_id: str, user: UserRepresent):
    statement = select(SearchProfile).where(SearchProfile.id == profile_id)
    profile: SearchProfile = session.exec(statement).first()

    if not profile:
        raise BadRequestException("Profile not found.")

    if not profile.disabled:
        raise BadRequestException("Profile is already enabled.")

    if profile.disabled_by == DisabledBy.BY_ADMIN and user.role != UserRole.ADMIN:
        raise ForbiddenException(
            "This profile was disabled by an admin. Only an admin can re-enable it."
        )

    if profile.created_by != user.username and user.role != UserRole.ADMIN:
        raise ForbiddenException()

    try:
        SearchProfilePayload(
            model=profile.model,
            model_api_key=profile.model_api_key,
            query=profile.query,
            validation_prompt=profile.validation_prompt,
            cover_letter_prompt=profile.cover_letter_prompt,
            cover_letter_refinement_prompt=profile.cover_letter_refinement_prompt,
            screening_question_prompt=profile.screening_question_prompt,
            screening_question_refinement_prompt=profile.screening_question_refinement_prompt,
            telegram_api=profile.telegram_api,
            telegram_receiver_id=profile.telegram_receiver_id,
            generate_draft_even_if_have_attachments=profile.generate_draft_even_if_have_attachments,
            total_spend_usd=profile.total_spend_usd,
            hire_rate=profile.hire_rate,
            review=profile.review,
        )
    except Exception as e:
        logger.debug(f"profile_enable, validation failed, error: {e}")
        raise BadRequestException(
            "Profile can't be enabled due to incorrect configurations. Update the profile first."
        )

    profile.disabled = False
    profile.disabled_by = None
    session.add(profile)
    session.commit()


def profile_disable(session: Session, profile_id: str, user: UserRepresent):
    statement = select(SearchProfile).where(SearchProfile.id == profile_id)
    profile = session.exec(statement).first()

    if not profile:
        raise BadRequestException("Profile not found.")

    if profile.disabled is None:
        raise BadRequestException("Profile is already disabled.")

    if profile.created_by != user.username and user.role != UserRole.ADMIN:
        raise ForbiddenException()

    profile.disabled = True

    if profile.created_by != user.username and user.role == UserRole.ADMIN:
        profile.disabled_by = DisabledBy.BY_ADMIN
    else:
        profile.disabled_by = DisabledBy.BY_USER

    session.add(profile)
    session.commit()


class SearchProfileListItem(SQLModel):
    id: str
    query: str
    telegram_receiver_id: str
    disabled: bool
    disabled_by: DisabledBy | None
    created_by: str
    created_at: datetime


class SearchProfileListResponse(OffsetPaginationRequest):
    count: int
    data: list[SearchProfileListItem]


def profile_list(
    session: Session,
    pagination: OffsetPaginationRequest,
    user: UserRepresent,
    internal: bool,
) -> SearchProfileListResponse:
    if internal:
        if user.role != UserRole.ADMIN:
            raise ForbiddenException()
        base_filter = select(SearchProfile)
    else:
        base_filter = select(SearchProfile).where(
            SearchProfile.created_by == user.username
        )

    sub_query = base_filter.subquery()
    count_statement = select(func.count()).select_from(sub_query)
    count = session.exec(count_statement).one()

    statement = (
        base_filter.order_by(
            desc(SearchProfile.disabled_by == DisabledBy.SYSTEM_ERROR),
            desc(SearchProfile.created_at),
        )
        .offset(pagination.offset)
        .limit(pagination.limit)
    )
    profiles = session.exec(statement).all()

    return SearchProfileListResponse(
        offset=pagination.offset,
        limit=pagination.limit,
        count=count,
        data=[SearchProfileListItem.model_validate(p) for p in profiles],
    )


def delete_profile_checked_job_cache(
    session: Session, profile_id: str, user: UserRepresent
) -> None:
    statement = select(SearchProfile).where(SearchProfile.id == profile_id)
    profile = session.exec(statement).first()

    if not profile:
        raise BadRequestException("Profile not found.")

    if profile.created_by != user.username and user.role != UserRole.ADMIN:
        raise ForbiddenException()

    statement = select(CheckedJob).where(CheckedJob.profile_id == profile_id)
    checked_jobs = session.exec(statement).all()

    for job in checked_jobs:
        session.delete(job)

    session.commit()
