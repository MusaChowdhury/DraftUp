from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import APIRouter, Depends, FastAPI, HTTPException
from fastapi.security import OAuth2PasswordRequestForm

from shared import (
    DEVELOPMENT_MODE,
    InternalServerErrorException,
    get_logger,
    get_pg_session_deps,
)
from user import utils
from user.utils import (
    ApiKeyResponse,
    UserListResponse,
    UserRepresent,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    utils.preflight_user()
    yield


user_router = APIRouter(lifespan=lifespan)

logger = get_logger(__name__)

user_router.tags = ["Dev"]

if DEVELOPMENT_MODE:

    @user_router.post(utils.docs_oauth2_scheme_url, include_in_schema=False)
    def docs_oauth2_scheme_get_token(
        form_data: Annotated[OAuth2PasswordRequestForm, Depends()],
        session: get_pg_session_deps,
    ) -> utils.Token:
        try:
            return utils.auth_token_generate(
                session,
                utils.UserLogin(
                    username=form_data.username, password=form_data.password
                ),
            )

        except Exception as e:
            logger.debug(f"docs_oauth2_scheme_get_token, {e}")
            raise InternalServerErrorException()


user_router.prefix = "/user"
user_router.tags = ["Users"]


@user_router.post("/auth/token/generate", response_model=utils.Token)
def auth_token_generate(payload: utils.UserLogin, session: get_pg_session_deps):
    try:
        return utils.auth_token_generate(session, payload)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"auth_token_generate, {e}")
        raise InternalServerErrorException()


@user_router.post("/auth/token/refresh", response_model=utils.Token)
def auth_token_refresh(
    session: get_pg_session_deps,
    current_user=utils.get_current_user(),
):
    try:
        return utils.auth_token_refresh(session, current_user)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"auth_token_refresh, {e}")
        raise InternalServerErrorException()


@user_router.post("/internal/create", response_model=UserRepresent)
def internal_user_create(
    payload: utils.UserCreate,
    session: get_pg_session_deps,
    current_user=utils.get_current_user(),
):
    try:
        return utils.internal_user_create(session, payload, current_user)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"internal_user_create, {e}")
        raise InternalServerErrorException()


@user_router.post("/internal/list", response_model=UserListResponse)
def internal_user_list(
    pagination_request: utils.OffsetPaginationRequest,
    session: get_pg_session_deps,
    current_user=utils.get_current_user(),
):
    try:
        return utils.internal_user_list(session, pagination_request, current_user)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"internal_user_list, {e}")
        raise InternalServerErrorException()


# @user_router.get("/internal/get/{username}", response_model=UserRepresentPublic)
# def internal_user_get(
#     username: str,
#     session: get_pg_session_deps,
#     current_user=utils.get_current_user(),
# ):
#     try:
#         return utils.get_user_by_username(
#             session, username=username, raise_exception=True
#         )
#     except HTTPException:
#         raise
#     except Exception as e:
#         logger.debug(f"internal_user_get, {e}")
#         raise InternalServerErrorException()


@user_router.post(
    "/internal/update/{target_username}",
    response_model=UserRepresent,
)
def internal_user_update(
    target_username: str,
    payload: utils.UserUpdateInternal,
    session: get_pg_session_deps,
    current_user=utils.get_current_user(),
):
    try:
        return utils.internal_user_update(
            session, payload, current_user, target_username
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"internal_user_update, {e}")
        raise InternalServerErrorException()


@user_router.post("/internal/delete/{target_username}", status_code=204)
def internal_user_delete(
    target_username: str,
    session: get_pg_session_deps,
    current_user=utils.get_current_user(),
):
    try:
        utils.internal_delete_user(session, target_username, current_user)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"internal_user_delete, {e}")
        raise InternalServerErrorException()


@user_router.post("/self/update", response_model=UserRepresent)
def self_user_update(
    payload: utils.UserUpdateSelf,
    session: get_pg_session_deps,
    current_user=utils.get_current_user(),
):
    try:
        return utils.self_user_update(session, payload, current_user)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"self_user_update, {e}")
        raise InternalServerErrorException()


@user_router.post("/self/api-key/generate", response_model=ApiKeyResponse)
def self_api_key_generate(
    session: get_pg_session_deps,
    current_user=utils.get_current_user(),
):
    try:
        return utils.self_api_key_generate(session, current_user)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"self_api_key_generate, {e}")
        raise InternalServerErrorException()


@user_router.get("/self/api-key/get", response_model=ApiKeyResponse)
def self_api_key_get(
    session: get_pg_session_deps,
    current_user=utils.get_current_user(),
):
    try:
        return utils.self_api_key_get(session, current_user)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"self_api_key_get, {e}")
        raise InternalServerErrorException()


@user_router.post("/self/api-key/revoke", status_code=204)
def self_api_key_revoke(
    session: get_pg_session_deps,
    current_user=utils.get_current_user(),
):
    try:
        utils.self_api_key_revoke(session, current_user)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"self_api_key_revoke, {e}")
        raise InternalServerErrorException()
