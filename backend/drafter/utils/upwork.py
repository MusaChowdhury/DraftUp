from datetime import datetime, timedelta, timezone
from typing import Literal

from pydantic import BaseModel
from sqlmodel import Session, select

from drafter.schema import (
    UpworkApiCredential,
    UpworkAuthTokens,
)
from drafter.upwork_graphql_wrapper import (
    Job,
    get_access_token,
    get_authenticated_user_profile,
    get_authorization_url,
    search_jobs_by_recency,
    validate_query,
)
from drafter.upwork_graphql_wrapper.user import AuthenticatedUserProfile
from shared import (
    BadRequestException,
    ForbiddenException,
    get_logger,
    redis_client,
)
from user.schema import UserRole
from user.utils import UserRepresent

logger = get_logger(__name__)


PER_USER_UPWORK_JOB_QUERY_LIMIT_PER_DAY: int = 50


class UpworkCredentialNotConfigured(BadRequestException):
    def __init__(self):
        super().__init__("Upwork credentials are not configured.")


class UpworkAlreadyAuthenticated(BadRequestException):
    def __init__(self):
        super().__init__("Already authenticated with Upwork API.")


class UpworkNotAuthenticated(BadRequestException):
    def __init__(self):
        super().__init__("Not authenticated with Upwork API.")


def internal_db_get_credentials(session: Session) -> UpworkApiCredential | None:
    credential: UpworkApiCredential | None = session.exec(
        select(UpworkApiCredential)
    ).first()

    return credential


def internal_db_get_access_tokens(
    session: Session,
    presence_policy: Literal[
        "default", "raise_on_absent", "raise_on_present"
    ] = "default",
) -> UpworkAuthTokens | None:
    tokens: UpworkAuthTokens | None = session.exec(select(UpworkAuthTokens)).first()

    if tokens is not None:
        expires_at = tokens.last_updated + timedelta(seconds=tokens.expires_in - 300)
        if expires_at < datetime.now(timezone.utc):
            tokens = None

    if (tokens is not None) and presence_policy == "raise_on_present":
        raise UpworkAlreadyAuthenticated()

    elif (tokens is None) and presence_policy == "raise_on_absent":
        raise UpworkNotAuthenticated()

    return tokens


def internal_db_safe_remove_access_tokens_with_manual_commit(session: Session):
    tokens: UpworkAuthTokens | None = session.exec(select(UpworkAuthTokens)).first()
    if tokens:
        session.delete(tokens)
        session.flush()


class UpworkAuthUrlResponse(BaseModel):
    authorization_url: str


def get_auth_url(session: Session, user: UserRepresent) -> UpworkAuthUrlResponse:
    if user.role != UserRole.ADMIN:
        raise ForbiddenException()

    credentials = internal_db_get_credentials(session)

    if credentials is None:
        raise UpworkCredentialNotConfigured()

    internal_db_get_access_tokens(session, "raise_on_present")

    url = get_authorization_url(credentials.client_id, credentials.callback_url)

    return UpworkAuthUrlResponse(authorization_url=url)


class UpworkApiCredentialRepresent(BaseModel):
    client_id: str
    client_secret: str
    callback_url: str


def get_credentials(
    session: Session, user: UserRepresent
) -> UpworkApiCredentialRepresent:
    if user.role != UserRole.ADMIN:
        raise ForbiddenException()

    credentials = internal_db_get_credentials(session)

    if credentials is None:
        raise UpworkCredentialNotConfigured()

    return UpworkApiCredentialRepresent(**credentials.model_dump())


class UpworkApiCredentialSet(BaseModel):
    client_id: str
    client_secret: str
    callback_url: str


def set_credential(
    session: Session, payload: UpworkApiCredentialSet, user: UserRepresent
) -> None:
    if user.role != UserRole.ADMIN:
        raise ForbiddenException()

    credential = internal_db_get_credentials(session)

    internal_db_get_access_tokens(session, "raise_on_present")

    if credential:
        credential.client_id = payload.client_id
        credential.client_secret = payload.client_secret
        credential.callback_url = payload.callback_url

    else:
        credential = UpworkApiCredential(
            client_id=payload.client_id,
            client_secret=payload.client_secret,
            callback_url=payload.callback_url,
        )

    session.add(credential)

    internal_db_safe_remove_access_tokens_with_manual_commit(session)

    session.commit()


def delete_credential(session: Session, user: UserRepresent):
    if user.role != UserRole.ADMIN:
        raise ForbiddenException()

    credential = internal_db_get_credentials(session)

    session.delete(credential)

    internal_db_safe_remove_access_tokens_with_manual_commit(session)

    session.commit()


class ValidateAuthorizationCodeRequest(BaseModel):
    code: str


def validate_authorisation_code(
    session: Session, payload: ValidateAuthorizationCodeRequest, user: UserRepresent
) -> None:
    if user.role != UserRole.ADMIN:
        raise ForbiddenException()

    credential = internal_db_get_credentials(session)

    internal_db_get_access_tokens(session, "raise_on_present")
    internal_db_safe_remove_access_tokens_with_manual_commit(session)

    try:
        new_tokens = get_access_token(
            client_id=credential.client_id,
            client_secret=credential.client_secret,
            callback_url=credential.callback_url,
            code=payload.code,
        )

        user_profile = get_authenticated_user_profile(new_tokens.access_token)

        new_db_tokens = UpworkAuthTokens(
            access_token=new_tokens.access_token,
            refresh_token=new_tokens.refresh_token,
            last_updated=datetime.now(timezone.utc),
            profile_url=user_profile.profile_url,
        )

        session.add(new_db_tokens)
        session.commit()

    except Exception as e:
        logger.debug(f"validate_authorisation_code, error: {e}")
        raise BadRequestException("Failed to exchange code for tokens.")


class UpworkAuthStatusResponse(BaseModel):
    is_authenticated: bool


def upwork_get_status(
    session: Session, user: UserRepresent
) -> UpworkAuthStatusResponse:
    if user.role != UserRole.ADMIN:
        raise ForbiddenException()

    tokens = internal_db_get_access_tokens(session, "default")

    return UpworkAuthStatusResponse(is_authenticated=tokens is not None)


class JobQueryRequest(BaseModel):
    query: str


class JobQueryResponse(BaseModel):
    jobs: list[Job]


def query_jobs(session: Session, query: str, user: UserRepresent) -> list[Job]:
    try:
        validated_query = validate_query(query)
    except ValueError as e:
        raise BadRequestException(str(e))

    date_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    rate_limit_key = f"drafter:upwork:query_jobs:{user.username}:{date_str}"

    redis_client.set(rate_limit_key, 0, nx=True, ex=86400 * 2)
    current_count = redis_client.incr(rate_limit_key)

    if current_count > PER_USER_UPWORK_JOB_QUERY_LIMIT_PER_DAY:
        raise BadRequestException("You exceeded your daily limit.")

    try:
        tokens = internal_db_get_access_tokens(session, "raise_on_absent")

        jobs = search_jobs_by_recency(
            query=validated_query,
            bearer_token=tokens.access_token,
            priority="low",
        )
        return jobs
    except ValueError as e:
        raise BadRequestException(str(e))


def get_authenticated_user(
    session: Session, user: UserRepresent
) -> AuthenticatedUserProfile:
    if user.role != UserRole.ADMIN:
        raise ForbiddenException()

    tokens = internal_db_get_access_tokens(session, "raise_on_absent")

    return AuthenticatedUserProfile(profile_url=tokens.profile_url)
