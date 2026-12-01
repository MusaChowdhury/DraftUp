from pydantic import BaseModel
from sqlmodel import Session

from drafter.scanner import ScannerMetrics, get_scanner_metrics
from drafter.upwork_graphql_wrapper import (
    UpworkJobSearchMetrics,
    get_upwork_job_search_metrics,
)
from drafter.utils.profile import (
    PER_USER_MAXIMUM_ACTIVE_PROFILE_LIMIT,
    PER_USER_MAXIMUM_TOTAL_PROFILE_LIMIT,
)
from drafter.utils.upwork import PER_USER_UPWORK_JOB_QUERY_LIMIT_PER_DAY
from shared import ForbiddenException
from user.schema import UserRole
from user.utils import UserRepresent


class ProfileMetrics(BaseModel):
    max_active_profiles_per_user: int
    max_total_profiles_per_user: int
    max_job_queries_per_day_per_user: int


class DrafterMetrics(BaseModel):
    scanner: ScannerMetrics
    job_search: UpworkJobSearchMetrics
    profiles: ProfileMetrics


def get_drafter_metrics(
    session: Session, current_user: UserRepresent
) -> DrafterMetrics:
    if current_user.role != UserRole.ADMIN:
        raise ForbiddenException()

    return DrafterMetrics(
        scanner=get_scanner_metrics(session),
        job_search=get_upwork_job_search_metrics(),
        profiles=ProfileMetrics(
            max_active_profiles_per_user=PER_USER_MAXIMUM_ACTIVE_PROFILE_LIMIT,
            max_total_profiles_per_user=PER_USER_MAXIMUM_TOTAL_PROFILE_LIMIT,
            max_job_queries_per_day_per_user=PER_USER_UPWORK_JOB_QUERY_LIMIT_PER_DAY,
        ),
    )
