from fastapi import HTTPException
from starlette import status


class InvalidJWT(Exception):
    def __init__(self) -> None:
        message = "Invalid JWT provided. The token is malformed, expired, or can not be verified."
        super().__init__(message)


class CredentialException(HTTPException):
    def __init__(self, details: str = "Could not validate credentials"):
        super().__init__(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=details,
            headers={"WWW-Authenticate": "Bearer"},
        )
