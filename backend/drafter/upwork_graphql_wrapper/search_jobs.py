import json
import time
from datetime import datetime, timedelta, timezone
from typing import Literal

import requests
from fastapi.encoders import jsonable_encoder
from pydantic import BaseModel

from shared import RedisLockError, get_logger, get_redis_lock, redis_client

logger = get_logger(__name__)


def validate_query(query: str) -> str:
    _min_len = 3
    _max_length = 20

    query = query.strip()

    if not (_min_len <= len(query) <= _max_length):
        raise ValueError("Query length must be between 3 and 20 characters.")

    return query


class Job(BaseModel):
    id: str
    url: str
    title: str | None
    description: str | None
    questions: list[str]
    skills: list[str]
    attachments: bool
    total_spend_usd: float
    hire_rate: float
    review: float


def cast_to_job(job_data: dict) -> Job:
    logger.debug(f"cast_to_job, job_data: {job_data}")

    client_info = job_data.get("client") or {}
    total_spent_info = client_info.get("totalSpent") or {}

    job_details = job_data.get("job") or {}
    selection_criteria = job_details.get("contractorSelection") or {}
    requirements = selection_criteria.get("proposalRequirement") or {}
    screening_questions = requirements.get("screeningQuestions") or []

    # assume `USD` for now, can be hooked to convertion API later
    total_spend_usd = round(float(total_spent_info.get("rawValue") or 0), 2)

    total_hires = client_info.get("totalHires") or 0
    total_posts = client_info.get("totalPostedJobs") or 0

    hire_rate = round((total_hires / total_posts) * 100, 2) if total_posts > 0 else 0.0

    review = round(float(client_info.get("totalFeedback") or 0.0), 2)

    attachments = job_details.get("attachments") or []

    return Job(
        id=job_data["id"],
        url=f"https://www.upwork.com/jobs/{job_data['ciphertext']}",
        title=job_data.get("title"),
        description=job_data.get("description"),
        questions=[
            question_item.get("question")
            for question_item in screening_questions
            if isinstance(question_item, dict)
            and question_item.get("question") is not None
        ],
        skills=[
            skill_item.get("prettyName")
            for skill_item in job_data.get("skills") or []
            if isinstance(skill_item, dict) and skill_item.get("prettyName") is not None
        ],
        attachments=bool(attachments),
        total_spend_usd=total_spend_usd,
        hire_rate=hire_rate,
        review=review,
    )


UPWORK_API_SEARCH_LIMIT_INDEX: dict = {
    "high": {
        "delay": 0.4,
        "request_per_day": 10_000,
    },
    "low": {
        "delay": 0.8,
        "request_per_day": 10_000,
    },
}


def search_jobs_by_recency(
    query: str, bearer_token: str, priority: Literal["high", "low"] = "low"
) -> list[Job]:
    query = validate_query(query)

    if priority not in ("high", "low"):
        raise ValueError("priority must be either 'high' or 'low'")

    # IMPORTANT
    # Delay should be a value which enforces so that combined reqeust per second <= 10 and request per minute <= 300
    # Limits: 10 requests / second, 300 requests / minute, 40,000 requests / day
    # Date: Jan 21, 2026 (UTC 6), Time: 3.06 AM
    # Source: https://www.upwork.com/developer/documentation/graphql/api/docs/index.html#getting-started-application-permissions
    # Source: https://support.upwork.com/hc/en-us/articles/115015933428-What-are-the-API-requests-limits#what-are-the-api-request-limits
    # Source: https://support.upwork.com/hc/en-us/articles/115015857647-How-to-request-an-API-key-from-Upwork#who-can-request-an-api-key-from-upwork

    lock_name: str = f"upwork_graphql_wrapper:search_jobs_by_recency:{priority}"

    current_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    request_per_day_key_name: str = f"upwork_graphql_wrapper:request_per_day:search_jobs_by_recency:{priority}:{current_date}"
    redis_client.set(request_per_day_key_name, 0, nx=True, ex=86400 * 10)

    job_cache_key = f"upwork_graphql_wrapper:search_jobs_by_recency:query:{query}"

    cached_job = redis_client.get(job_cache_key)

    if cached_job:
        logger.info(f"search_jobs_by_recency, cache hit for query: {job_cache_key}")
        return [Job(**job_dict) for job_dict in json.loads(cached_job)]
    else:
        logger.info(
            f"search_jobs_by_recency, cache miss for query: {job_cache_key}, generating new data"
        )

    url = "https://api.upwork.com/graphql"

    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {bearer_token}",
    }

    job_search_query = """
    query SearchJobs($query: String!) {
      marketplaceJobPostingsSearch(
        marketPlaceJobFilter: {searchExpression_eq: $query, verifiedPaymentOnly_eq: true, pagination_eq: {after: "0", first: 20}}
        searchType: USER_JOBS_SEARCH
        sortAttributes: {field: RECENCY}
      ) {
        edges {
          node {
            id
            ciphertext
            title
            description
            job {
              contractorSelection {
                proposalRequirement {
                  screeningQuestions {
                    question
                  }
                }
              }
              attachments {
                id
                sequenceNumber
                fileName
                fileSize
              }
            }
            skills {
              prettyName
            }
            client {
              totalFeedback
              totalSpent {
                rawValue
                currency
              }
              totalHires
              totalPostedJobs
            }
          }
        }
      }
    }
    """
    try:
        with get_redis_lock(lock_name, expire_seconds=60, blocking=True):
            # static sleep
            time.sleep(UPWORK_API_SEARCH_LIMIT_INDEX[priority]["delay"])

            # requests / day
            daily_limit = redis_client.incr(request_per_day_key_name)

            if daily_limit > UPWORK_API_SEARCH_LIMIT_INDEX[priority]["request_per_day"]:
                raise ValueError("Upwork API daily limit reached.")

            payload = {"query": job_search_query, "variables": {"query": query}}

            response = requests.post(url, headers=headers, json=payload)
            response.raise_for_status()

            result: list[Job] = [
                cast_to_job(node["node"])
                for node in response.json()["data"]["marketplaceJobPostingsSearch"][
                    "edges"
                ]
            ]

            redis_client.setex(job_cache_key, 30, json.dumps(jsonable_encoder(result)))

    except RedisLockError:
        raise ValueError("Server is busy, try later.")

    except Exception as e:
        logger.info(f"search_jobs_by_recency, error: {e}")
        raise

    return result


class DailyUsage(BaseModel):
    high: int
    low: int


class JobSearchPrioritySettings(BaseModel):
    delay_seconds: float
    request_per_day: int


class JobSearchSettings(BaseModel):
    high_priority: JobSearchPrioritySettings
    low_priority: JobSearchPrioritySettings


class UpworkJobSearchMetrics(BaseModel):
    settings: JobSearchSettings
    high_priority_usage_today: int
    low_priority_usage_today: int
    last_seven_days_usage: dict[str, DailyUsage]


def get_upwork_job_search_metrics() -> UpworkJobSearchMetrics:
    current_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    high_priority_key = f"upwork_graphql_wrapper:request_per_day:search_jobs_by_recency:high:{current_date}"
    low_priority_key = f"upwork_graphql_wrapper:request_per_day:search_jobs_by_recency:low:{current_date}"

    high_usage = redis_client.get(high_priority_key)
    low_usage = redis_client.get(low_priority_key)

    last_seven_days: dict[str, DailyUsage] = {}
    for i in range(7):
        date = datetime.now(timezone.utc) - timedelta(days=i)
        date_str = date.strftime("%Y-%m-%d")
        display_date = date.strftime("%B %d, %Y")

        high_key = f"upwork_graphql_wrapper:request_per_day:search_jobs_by_recency:high:{date_str}"
        low_key = f"upwork_graphql_wrapper:request_per_day:search_jobs_by_recency:low:{date_str}"

        high_val = redis_client.get(high_key)
        low_val = redis_client.get(low_key)

        last_seven_days[display_date] = DailyUsage(
            high=int(high_val) if high_val else 0,
            low=int(low_val) if low_val else 0,
        )

    return UpworkJobSearchMetrics(
        settings=JobSearchSettings(
            high_priority=JobSearchPrioritySettings(
                delay_seconds=UPWORK_API_SEARCH_LIMIT_INDEX["high"]["delay"],
                request_per_day=UPWORK_API_SEARCH_LIMIT_INDEX["high"][
                    "request_per_day"
                ],
            ),
            low_priority=JobSearchPrioritySettings(
                delay_seconds=UPWORK_API_SEARCH_LIMIT_INDEX["low"]["delay"],
                request_per_day=UPWORK_API_SEARCH_LIMIT_INDEX["low"]["request_per_day"],
            ),
        ),
        high_priority_usage_today=int(high_usage) if high_usage else 0,
        low_priority_usage_today=int(low_usage) if low_usage else 0,
        last_seven_days_usage=last_seven_days,
    )
