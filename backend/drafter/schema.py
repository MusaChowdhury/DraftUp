from datetime import datetime, timedelta, timezone
from enum import Enum

from sqlalchemy import Column, ForeignKey, String
from sqlmodel import Field, SQLModel

from shared import CreatedAt, DateTimeWithZone, Id


class DisabledBy(str, Enum):
    SYSTEM_ERROR = "SYSTEM_ERROR"
    BY_USER = "BY_USER"
    BY_ADMIN = "BY_ADMIN"


class UpworkApiCredential(SQLModel, table=True):
    __tablename__ = "upwork_api_credentials"

    singleton: str = Field(default="singleton", primary_key=True, unique=True)
    client_id: str
    client_secret: str
    callback_url: str


class UpworkAuthTokens(SQLModel, table=True):
    __tablename__ = "upwork_auth_tokens"

    singleton: str = Field(default="singleton", primary_key=True, unique=True)
    access_token: str
    refresh_token: str
    profile_url: str | None = None
    expires_in: int = Field(default=86400)
    last_updated: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc),
        sa_type=DateTimeWithZone,
    )


class CheckedJob(SQLModel, table=True):
    __tablename__ = "checked_jobs"

    hashed_id: str = Field(primary_key=True, index=True)

    profile_id: str = Field(
        foreign_key="search_profiles.id", index=True, ondelete="CASCADE"
    )

    # to respect Upwork's TOS, only storing id hash so it is impossible to backtrack
    # keeping around 24 hours will actually create duplication as sometime new job appears way late

    will_expire_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc) + timedelta(days=14),
        sa_type=DateTimeWithZone,
    )


class TelegramMessage(Id, table=True):
    __tablename__ = "telegram_messages"

    telegram_api: str
    telegram_receiver_id: str

    message_id: int = Field(index=True)

    profile_id: str | None = Field(
        default=None, foreign_key="search_profiles.id", index=True, ondelete="SET NULL"
    )

    will_expire_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc) + timedelta(hours=23),
        sa_type=DateTimeWithZone,
    )

    retry: int = Field(default=0)


class SearchProfile(CreatedAt, Id, table=True):
    __tablename__ = "search_profiles"
    model: str
    model_api_key: str
    query: str
    validation_prompt: str | None = None
    cover_letter_prompt: str
    cover_letter_refinement_prompt: str | None = None
    screening_question_prompt: str | None = None
    screening_question_refinement_prompt: str | None = None

    # noinspection ALL
    created_by: str = Field(
        sa_column=Column(
            String,
            ForeignKey("users.username", ondelete="CASCADE", onupdate="CASCADE"),
            nullable=False,
        )
    )

    telegram_api: str
    telegram_receiver_id: str
    generate_draft_even_if_have_attachments: bool = False
    total_spend_usd: float = 1.0
    hire_rate: float = 40.0
    review: float = 4.0
    disabled: bool = False
    disabled_by: DisabledBy | None = None
    system_error_reason: str | None = None
    last_checked: datetime | None = Field(default=None, sa_type=DateTimeWithZone)
    retry: int = Field(default=0)
    active_hours_start: int | None = Field(default=None, ge=0, le=23)
    active_hours_end: int | None = Field(default=None, ge=0, le=23)
