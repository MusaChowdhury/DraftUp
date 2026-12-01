import copy
from datetime import datetime, timedelta, timezone

import jwt
from fastapi.encoders import jsonable_encoder
from pwdlib import PasswordHash

from shared import get_logger
from user.exceptions import InvalidJWT

logger = get_logger(__name__)

password_hasher = PasswordHash.recommended()


def password_to_hash(password: str) -> str:
    return password_hasher.hash(password)


def verify_password(password: str, hashed_password: str) -> bool:
    return password_hasher.verify(password, hashed_password)


def generate_jwt(
    payload: dict, signing_key: str, expires_in_minutes: int | None = None
) -> str:
    payload = jsonable_encoder(copy.deepcopy(payload))

    if payload.get("exp"):
        logger.warning(
            "generate_jwt, existing 'exp' claim will be overridden (managed internally)"
        )

    if expires_in_minutes is not None:
        payload["exp"] = datetime.now(timezone.utc) + timedelta(
            minutes=expires_in_minutes
        )
    else:
        payload.pop("exp", None)

    return jwt.encode(payload, signing_key, algorithm="HS256")


def verify_jwt(token: str, signing_key: str, consider_expiration: bool = True) -> dict:
    options: dict = {"verify_signature": True}

    if consider_expiration:
        options["verify_exp"] = True
        options["require"] = ["exp"]
    try:
        return jwt.decode(token, signing_key, options=options, algorithms=["HS256"])
    except Exception as e:
        logger.warning(f"verify_jwt, error: {e}")
        raise InvalidJWT
