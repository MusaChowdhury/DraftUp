import uuid
from datetime import datetime, timezone

from sqlalchemy import DateTime
from sqlmodel import Field, SQLModel


class Id(SQLModel):
    id: str = Field(
        default_factory=lambda: str(uuid.uuid4()),
        primary_key=True,
        index=True,
        nullable=False,
    )


class DateTimeWithZone(DateTime):
    def __init__(self):
        super().__init__(timezone=True)


class CreatedAt(SQLModel):
    created_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc), sa_type=DateTimeWithZone
    )


class OffsetPaginationRequest(SQLModel):
    offset: int = Field(default=0, ge=0)
    limit: int = Field(default=10, le=100, ge=1)


class OffsetPaginationResponse(OffsetPaginationRequest):
    count: int
    data: list
