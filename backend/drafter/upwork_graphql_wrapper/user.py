import time

import requests
from openai import BaseModel

from shared import RedisLockError, get_logger, get_redis_lock

logger = get_logger(__name__)


class AuthenticatedUserProfile(BaseModel):
    profile_url: str


def get_authenticated_user_profile(bearer_token: str) -> AuthenticatedUserProfile:
    url = "https://api.upwork.com/graphql"

    current_authenticated_user_query = """
    query {
      user {
        name
        ciphertext
      }
    }
    """

    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {bearer_token}",
    }

    payload = {"query": current_authenticated_user_query}
    try:
        with get_redis_lock(
            "upwork_graphql_wrapper:get_authenticated_user_profile",
            blocking=True,
        ):
            time.sleep(1)

            response = requests.post(url, headers=headers, json=payload)
            response.raise_for_status()

            data = response.json()["data"]["user"]

            return AuthenticatedUserProfile(
                profile_url=f"https://www.upwork.com/freelancers/{data['ciphertext']}",
            )

    except RedisLockError:
        raise ValueError("Server is busy, try later.")

    except Exception as e:
        logger.debug(f"get_authenticated_user_profile, error: {e}")
        raise
