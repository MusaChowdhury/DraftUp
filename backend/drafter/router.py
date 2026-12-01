from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI, HTTPException

from drafter.scanner import scanner_service
from drafter.services import drafter_services
from drafter.utils import metrics, profile, upwork
from shared import (
    InternalServerErrorException,
    OffsetPaginationRequest,
    get_logger,
    get_pg_session_deps,
)
from user.utils import get_current_user

logger = get_logger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    drafter_services()
    scanner_service()
    yield


drafter_router = APIRouter(prefix="/drafter", tags=["Drafter"], lifespan=lifespan)


@drafter_router.post("/profile/create", status_code=204)
def profile_create(
    payload: profile.SearchProfilePayload,
    session: get_pg_session_deps,
    current_user=get_current_user(),
):
    try:
        profile.profile_create(session, payload, current_user)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"profile_create, {e}")
        raise InternalServerErrorException()


@drafter_router.post(
    "/profile/self/list", response_model=profile.SearchProfileListResponse
)
def profile_self_list(
    pagination: OffsetPaginationRequest,
    session: get_pg_session_deps,
    current_user=get_current_user(),
):
    try:
        return profile.profile_list(session, pagination, current_user, internal=False)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"profile_self_list, {e}")
        raise InternalServerErrorException()


@drafter_router.post(
    "/profile/internal/list", response_model=profile.SearchProfileListResponse
)
def profile_internal_list(
    pagination: OffsetPaginationRequest,
    session: get_pg_session_deps,
    current_user=get_current_user(),
):
    try:
        from shared import ForbiddenException
        from user.schema import UserRole

        if current_user.role != UserRole.ADMIN:
            raise ForbiddenException()

        return profile.profile_list(session, pagination, current_user, internal=True)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"profile_internal_list, {e}")
        raise InternalServerErrorException()


@drafter_router.get(
    "/profile/get/{profile_id}", response_model=profile.SearchProfileRepresent
)
def profile_get(
    profile_id: str,
    session: get_pg_session_deps,
    current_user=get_current_user(),
):
    try:
        return profile.profile_get(session, profile_id, current_user)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"profile_get, {e}")
        raise InternalServerErrorException()


@drafter_router.post("/profile/update/{profile_id}", status_code=204)
def profile_update(
    profile_id: str,
    payload: profile.SearchProfilePayload,
    session: get_pg_session_deps,
    current_user=get_current_user(),
):
    try:
        profile.profile_update(session, profile_id, payload, current_user)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"profile_update, {e}")
        raise InternalServerErrorException()


@drafter_router.post("/profile/delete/{profile_id}", status_code=204)
def profile_delete(
    profile_id: str,
    session: get_pg_session_deps,
    current_user=get_current_user(),
):
    try:
        profile.profile_delete(session, profile_id, current_user)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"profile_delete, {e}")
        raise InternalServerErrorException()


@drafter_router.post("/profile/disable/{profile_id}", status_code=204)
def profile_disable(
    profile_id: str,
    session: get_pg_session_deps,
    current_user=get_current_user(),
):
    try:
        profile.profile_disable(session, profile_id, current_user)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"profile_disable, {e}")
        raise InternalServerErrorException()


@drafter_router.post("/profile/enable/{profile_id}", status_code=204)
def profile_enable(
    profile_id: str,
    session: get_pg_session_deps,
    current_user=get_current_user(),
):
    try:
        profile.profile_enable(session, profile_id, current_user)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"profile_enable, {e}")
        raise InternalServerErrorException()


@drafter_router.post("/profile/delete-checked-job-cache/{profile_id}", status_code=204)
def profile_delete_checked_job_cache(
    profile_id: str,
    session: get_pg_session_deps,
    current_user=get_current_user(),
):
    try:
        profile.delete_profile_checked_job_cache(session, profile_id, current_user)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"profile_delete_profile_checked_job_cache, {e}")
        raise InternalServerErrorException()


@drafter_router.get(
    "/upwork-graphql/get/auth-url",
    response_model=upwork.UpworkAuthUrlResponse,
)
def upwork_get_auth_url(
    session: get_pg_session_deps,
    current_user=get_current_user(),
):
    try:
        return upwork.get_auth_url(session, current_user)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"upwork_get_auth_url, {e}")
        raise InternalServerErrorException()


@drafter_router.post(
    "/upwork-graphql/credential/set",
    status_code=204,
)
def upwork_credential_set(
    payload: upwork.UpworkApiCredentialSet,
    session: get_pg_session_deps,
    current_user=get_current_user(),
):
    try:
        upwork.set_credential(session, payload, current_user)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"upwork_credential_set, {e}")
        raise InternalServerErrorException()


@drafter_router.get(
    "/upwork-graphql/credential/get",
    response_model=upwork.UpworkApiCredentialRepresent,
)
def upwork_credential_get(
    session: get_pg_session_deps,
    current_user=get_current_user(),
):
    try:
        return upwork.get_credentials(session, current_user)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"upwork_credential_get, {e}")
        raise InternalServerErrorException()


@drafter_router.post("/upwork-graphql/credential/delete", status_code=204)
def upwork_credential_delete(
    session: get_pg_session_deps,
    current_user=get_current_user(),
):
    try:
        upwork.delete_credential(session, current_user)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"upwork_credential_delete, {e}")
        raise InternalServerErrorException()


@drafter_router.post(
    "/upwork-graphql/validate/authorisation-code",
    status_code=204,
)
def upwork_validate_auth_code(
    payload: upwork.ValidateAuthorizationCodeRequest,
    session: get_pg_session_deps,
    current_user=get_current_user(),
):
    try:
        upwork.validate_authorisation_code(session, payload, current_user)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"upwork_validate_auth_code, {e}")
        raise InternalServerErrorException()


@drafter_router.get(
    "/upwork-graphql/get/auth-status",
    response_model=upwork.UpworkAuthStatusResponse,
)
def upwork_get_status(
    session: get_pg_session_deps,
    current_user=get_current_user(),
):
    try:
        return upwork.upwork_get_status(session, current_user)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"upwork_get_status, {e}")
        raise InternalServerErrorException()


@drafter_router.get(
    "/upwork-graphql/get/authenticated-user",
    response_model=upwork.AuthenticatedUserProfile,
)
def upwork_get_authenticated_user(
    session: get_pg_session_deps,
    current_user=get_current_user(),
):
    try:
        return upwork.get_authenticated_user(session, current_user)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"upwork_get_authenticated_user, {e}")
        raise InternalServerErrorException()


@drafter_router.post(
    "/upwork-graphql/query/by-recency",
    response_model=upwork.JobQueryResponse,
)
def upwork_query_jobs_by_recency(
    payload: upwork.JobQueryRequest,
    session: get_pg_session_deps,
    current_user=get_current_user(source="credential_and_api_key"),
):
    try:
        jobs = upwork.query_jobs(session, payload.query, current_user)
        return upwork.JobQueryResponse(jobs=jobs)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"query_jobs_by_recency, {e}")
        raise InternalServerErrorException()


@drafter_router.get("/metrics", response_model=metrics.DrafterMetrics)
def get_metrics(
    session: get_pg_session_deps,
    current_user=get_current_user(),
):
    try:
        return metrics.get_drafter_metrics(session, current_user)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"get_metrics, {e}")
        raise InternalServerErrorException()
