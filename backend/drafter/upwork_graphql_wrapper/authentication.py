import time
from datetime import datetime, timezone
from urllib.parse import urlencode

import requests
from pydantic import BaseModel

from shared import get_logger, get_redis_lock

logger = get_logger(__name__)


def get_authorization_url(client_id: str, callback_url: str) -> str:
    base_url = "https://www.upwork.com/ab/account-security/oauth2/authorize"

    query_parameters = {
        "response_type": "code",
        "client_id": client_id,
        "redirect_uri": callback_url,
    }

    return f"{base_url}?{urlencode(query_parameters)}"


class UpworkAccessToken(BaseModel):
    access_token: str
    refresh_token: str
    expires_in: int


def get_access_token(
    client_id: str, client_secret: str, callback_url: str, code: str
) -> UpworkAccessToken:
    url = "https://www.upwork.com/api/v3/oauth2/token"

    payload = {
        "grant_type": "authorization_code",
        "client_id": client_id,
        "client_secret": client_secret,
        "code": code,
        "redirect_uri": callback_url,
    }

    lock_name: str = "upwork_graphql_wrapper:get_access_token"

    with get_redis_lock(lock_name, blocking=True):
        time.sleep(2)
        return UpworkAccessToken(**requests.post(url, data=payload).json())


def refresh_access_token(
    client_id: str, client_secret: str, current_access_token: UpworkAccessToken
) -> UpworkAccessToken:
    url = "https://www.upwork.com/api/v3/oauth2/token"

    payload = {
        "grant_type": "refresh_token",
        "client_id": client_id,
        "client_secret": client_secret,
        "refresh_token": current_access_token.refresh_token,
    }
    lock_name: str = "upwork_graphql_wrapper:refresh_access_token"

    with get_redis_lock(lock_name, blocking=True):
        logger.info(
            f"refresh_access_token, called at {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M:%S')}"
        )
        time.sleep(2)
        return UpworkAccessToken(**requests.post(url, data=payload).json())
