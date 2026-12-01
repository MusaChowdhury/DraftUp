import re
from typing import Literal

from fastapi import Depends, HTTPException
from fastapi.security import OAuth2PasswordBearer
from pydantic import BaseModel, ConfigDict, field_validator
from sqlalchemy import func
from sqlmodel import Session, SQLModel, select
from starlette.requests import Request

from shared import (
    FASTAPI_INITIAL_USER_NAME,
    FASTAPI_INITIAL_USER_PASSWORD,
    FASTAPI_JWT_EXPIRE_IN_MIN,
    FASTAPI_JWT_SIGNING_KEY,
    BadRequestException,
    ForbiddenException,
    OffsetPaginationRequest,
    get_pg_session_deps,
    get_redis_lock,
)
from shared.db_clients import get_pg_session
from shared.exceptions import CredentialException
from user.authentication import (
    generate_jwt,
    logger,
    password_to_hash,
    verify_jwt,
    verify_password,
)
from user.schema import User, UserRole

username_min_char: int = 6
username_max_char: int = 20

password_min_char: int = 8
password_max_char: int = 20


class UserNameValidator(BaseModel):
    username: str

    @field_validator("username", mode="after")
    @classmethod
    def validate_name(cls, value: str):
        if value is None:
            return None

        pattern = r"^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[_])[a-zA-Z0-9_]+$"
        if not re.match(pattern, value):
            raise BadRequestException(
                "Username must contain at least one lowercase letter, one uppercase letter, one digit, and one underscore (_)."
            )

        if not (username_min_char <= len(value) <= username_max_char):
            raise BadRequestException(
                f"Username length must be {username_min_char}-{username_max_char}."
            )
        return value


class PasswordValidator(BaseModel):
    password: str

    @field_validator("password", mode="after")
    @classmethod
    def validate_password(cls, value: str):
        if value is None:
            return None

        if not (password_min_char <= len(value) <= password_max_char):
            raise BadRequestException(
                f"Password length must be {password_min_char}-{password_max_char}."
            )

        password_pattern = r"^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&]).+$"

        if not re.match(password_pattern, value):
            raise BadRequestException(
                "Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character (@ $ ! % * ? &)."
            )

        return value


class UserRepresent(SQLModel):
    username: str
    role: UserRole
    source: Literal["credential", "api_key"] = "credential"


def get_user_by_username(
    session: Session,
    username: str,
    raise_exception: bool = True,
    safe_cast: bool = True,
) -> User | UserRepresent | None:
    statement = select(User).where(User.username == username)

    user: User = session.exec(statement).first()

    if raise_exception and user is None:
        raise BadRequestException("User not found.")

    return (
        UserRepresent.model_validate(user) if (safe_cast and user is not None) else user
    ) or None


class UserCreate(UserNameValidator, PasswordValidator):
    role: UserRole = UserRole.USER


def internal_user_create(
    session: Session, payload: UserCreate, requesting_user: UserRepresent
) -> UserRepresent:
    if get_user_by_username(session, username=payload.username, raise_exception=False):
        raise BadRequestException("Username already exists.")

    if requesting_user.role != UserRole.ADMIN:
        raise ForbiddenException()

    user = User.model_validate(payload)
    user.password = password_to_hash(payload.password)
    session.add(user)
    session.commit()
    session.refresh(user)

    return UserRepresent.model_validate(user)


class UserLogin(UserNameValidator, PasswordValidator):
    pass


class Token(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"


docs_oauth2_scheme_url = "/docs/user/authentication/request_form"
__docs_oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl=docs_oauth2_scheme_url, auto_error=False
)


def __generate_access_token(user: UserRepresent) -> Token:
    return Token(
        access_token=generate_jwt(
            user.model_dump(),
            FASTAPI_JWT_SIGNING_KEY,
            FASTAPI_JWT_EXPIRE_IN_MIN,
        )
    )


def auth_token_generate(session: Session, payload: UserLogin) -> Token:
    user: User = get_user_by_username(
        session, username=payload.username, raise_exception=False, safe_cast=False
    )

    if (not user) or (not verify_password(payload.password, user.password)):
        raise CredentialException()

    return __generate_access_token(UserRepresent.model_validate(user))


def auth_token_refresh(session: Session, user: UserRepresent):
    try:
        if user.source == "api_key":
            raise BadRequestException(
                "Cannot refresh token with API key authentication"
            )

        user: UserRepresent | None = get_user_by_username(
            session, user.username, raise_exception=False
        )
        if not user:
            raise RuntimeError("either user is deleted or username is changed")
        return __generate_access_token(user)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"refresh_access_token, error: {e}")
        raise CredentialException()


def get_current_user(
    source: Literal["credential", "api_key", "credential_and_api_key"] = "credential",
) -> UserRepresent:
    def __resolve_user(
        request: Request,
        session: get_pg_session_deps,
        token: str | None = Depends(__docs_oauth2_scheme),
    ):
        try:
            api_key = request.headers.get("API-KEY")

            if source in ["api_key", "credential_and_api_key"] and api_key:
                statement = select(User).where(User.api_key == api_key)
                user = session.exec(statement).first()
                if user:
                    user_rep = UserRepresent.model_validate(user)
                    user_rep.source = "api_key"
                    return user_rep

                if source == "api_key":
                    raise CredentialException("Invalid API-KEY.")

            if source in ["credential", "credential_and_api_key"] and token:
                payload = verify_jwt(token, FASTAPI_JWT_SIGNING_KEY)
                user = get_user_by_username(session, payload["username"])

                if user:
                    return user

            if source == "api_key" and not api_key:
                raise CredentialException("API-KEY header is required.")

            if source == "credential" and not token:
                raise CredentialException()

            raise CredentialException()

        except CredentialException:
            raise
        except Exception as e:
            logger.debug(f"get_current_user error: {e}")
            raise CredentialException()

    return Depends(__resolve_user)


class UserUpdateSelf(UserNameValidator, PasswordValidator):
    model_config = ConfigDict(extra="forbid")

    username: str | None = None
    password: str | None = None


class UserUpdateInternal(UserNameValidator, PasswordValidator):
    model_config = ConfigDict(extra="forbid")

    username: str | None = None
    password: str | None = None
    role: UserRole | None = None


def internal_user_update(
    session: Session,
    payload: UserUpdateInternal,
    requesting_user: UserRepresent,
    target_username: str,
) -> UserRepresent:
    if requesting_user.role != UserRole.ADMIN:
        raise ForbiddenException()

    if requesting_user.username == target_username:
        raise ForbiddenException("Can not use internal update on yourself.")

    user: User = get_user_by_username(
        session, username=target_username, raise_exception=True, safe_cast=False
    )

    if payload.username:
        existing_user = get_user_by_username(
            session, username=payload.username, raise_exception=False
        )
        if existing_user and existing_user.username != target_username:
            raise BadRequestException("Username already exists.")

        user.username = payload.username

    if payload.password:
        user.password = password_to_hash(payload.password)

    if payload.role:
        user.role = payload.role

    session.add(user)
    session.commit()
    session.refresh(user)

    return UserRepresent.model_validate(user)


def self_user_update(
    session: Session,
    payload: UserUpdateSelf,
    requesting_user: UserRepresent,
) -> UserRepresent:
    user: User = get_user_by_username(
        session,
        username=requesting_user.username,
        raise_exception=True,
        safe_cast=False,
    )

    if user.username != requesting_user.username:
        raise ForbiddenException("User mismatch.")

    if payload.username:
        existing_user = get_user_by_username(
            session, username=payload.username, raise_exception=False
        )
        if existing_user and existing_user.username != requesting_user.username:
            raise BadRequestException("Username already exists.")

        user.username = payload.username

    if payload.password:
        user.password = password_to_hash(payload.password)

    session.add(user)
    session.commit()
    session.refresh(user)

    return UserRepresent.model_validate(user)


def internal_delete_user(
    session: Session, target_username: str, requesting_user: UserRepresent
):
    if requesting_user.username == target_username:
        raise ForbiddenException("Can not use internal delete on yourself.")

    if requesting_user.role != UserRole.ADMIN:
        raise ForbiddenException()

    user = get_user_by_username(
        session, username=target_username, raise_exception=True, safe_cast=False
    )
    session.delete(user)
    session.commit()


class UserRepresentList(SQLModel):
    username: str
    role: UserRole
    api_key: str | None


class UserListResponse(OffsetPaginationRequest):
    count: int
    data: list[UserRepresentList]


def internal_user_list(
    session: Session,
    pagination_request: OffsetPaginationRequest,
    requesting_user: UserRepresent,
) -> UserListResponse:
    if requesting_user.role != UserRole.ADMIN:
        raise ForbiddenException()

    statement = select(func.count(User.username))
    count = session.exec(statement).one()

    statement = (
        select(User).offset(pagination_request.offset).limit(pagination_request.limit)
    )
    users = session.exec(statement).all()

    return UserListResponse(
        offset=pagination_request.offset,
        limit=pagination_request.limit,
        count=count,
        data=[UserRepresentList.model_validate(user) for user in users],
    )


class ApiKeyResponse(BaseModel):
    api_key: str | None


def self_api_key_generate(session: Session, user: UserRepresent) -> ApiKeyResponse:
    import secrets

    statement = select(User).where(User.username == user.username)
    user_record = session.exec(statement).first()

    if user_record.api_key:
        raise BadRequestException(
            "API key already exists. Please revoke the existing key before creating a new one."
        )

    api_key_token = f"m_{secrets.token_urlsafe(32)}"

    user_record.api_key = api_key_token
    session.add(user_record)
    session.commit()

    return ApiKeyResponse(api_key=api_key_token)


def self_api_key_get(session: Session, user: UserRepresent) -> ApiKeyResponse:
    statement = select(User).where(User.username == user.username)
    user_record = session.exec(statement).first()
    return ApiKeyResponse(api_key=user_record.api_key)


def self_api_key_revoke(session: Session, user: UserRepresent):
    statement = select(User).where(User.username == user.username)
    user_record = session.exec(statement).first()

    user_record.api_key = None
    session.add(user_record)
    session.commit()


def preflight_user():
    try:
        with get_redis_lock(
            name="preflight_user_initial_admin_creation", blocking=False
        ):
            with get_pg_session() as session:
                statement = select(func.count(User.username)).where(
                    User.role == UserRole.ADMIN
                )
                admin_count = session.exec(statement).one()
                if admin_count >= 1:
                    logger.info("preflight_user, at lest one admin already exists")
                    return
                else:
                    internal_user_create(
                        session,
                        UserCreate(
                            username=FASTAPI_INITIAL_USER_NAME,
                            password=FASTAPI_INITIAL_USER_PASSWORD,
                            role=UserRole.ADMIN,
                        ),
                        UserRepresent(
                            username=FASTAPI_INITIAL_USER_NAME, role=UserRole.ADMIN
                        ),
                    )
                    logger.info("preflight_user, initial admin created")
    except Exception as e:
        logger.debug(f"preflight_user, error: {e}")


def get_global_user_count(session: Session) -> int:
    return session.exec(select(func.count()).select_from(User)).one()
