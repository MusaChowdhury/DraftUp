from enum import Enum

from sqlmodel import Field

from shared import CreatedAt


class UserRole(str, Enum):
    ADMIN = "admin"
    USER = "user"


class User(CreatedAt, table=True):
    __tablename__ = "users"

    username: str = Field(primary_key=True, index=True, nullable=False)
    role: UserRole = Field(default=UserRole.USER, nullable=False)
    password: str = Field(nullable=False)
    api_key: str | None = Field(default=None, unique=True, index=True)
