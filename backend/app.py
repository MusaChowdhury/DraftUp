from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel
from starlette.middleware.cors import CORSMiddleware

from drafter import drafter_router
from playground import playground_router
from shared import DEVELOPMENT_MODE, db_services, get_logger
from shared.exceptions import (
    CredentialException,
    ForbiddenException,
    InternalServerErrorException,
)
from shared.logger import BroadcastLogsOverWS
from shared.settings import FASTAPI_JWT_SIGNING_KEY
from user import get_current_user, user_router
from user.authentication import generate_jwt, verify_jwt
from user.exceptions import InvalidJWT
from user.schema import UserRole

logger = get_logger(__name__)


# noinspection ALL
@asynccontextmanager
async def lifespan(app: FastAPI):
    db_services()
    yield


app = FastAPI(
    title="DraftUp API",
    contact={
        "name": "Musa Chowdhury",
        "url": "https://github.com/MusaChowdhury/DraftUp",
    },
    docs_url="/" if DEVELOPMENT_MODE else None,
    redoc_url=None,
    lifespan=lifespan,
    openapi_url="/openapi.json" if DEVELOPMENT_MODE else None,
    root_path="" if DEVELOPMENT_MODE else "/api",
)

origins = [
    "*",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


@app.get("/alive", status_code=204, tags=["Alive"])
async def alive():
    return None


class LogTokenResponse(BaseModel):
    token: str


@app.get("/logs/get/token", response_model=LogTokenResponse, tags=["Logs"])
def logs_get_token(current_user=get_current_user()):
    try:
        if current_user.role != UserRole.ADMIN:
            raise ForbiddenException()

        return LogTokenResponse(
            token=generate_jwt(
                {"username": current_user.username},
                FASTAPI_JWT_SIGNING_KEY,
                expires_in_minutes=5,
            )
        )

    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"logs_get_token, {e}")
        raise InternalServerErrorException()


@app.websocket("/logs/realtime")
async def logs_realtime(token: str, websocket: WebSocket):
    try:
        verify_jwt(token, FASTAPI_JWT_SIGNING_KEY, consider_expiration=True)
    except InvalidJWT:
        await websocket.close(code=1008)
        raise CredentialException()

    try:
        verify_jwt(token, FASTAPI_JWT_SIGNING_KEY)
    except InvalidJWT:
        await websocket.close(code=1008)
        return

    await websocket.accept()
    broadcaster = BroadcastLogsOverWS()
    queue = await broadcaster.subscribe()

    # noinspection ALL
    try:
        while True:
            data = await queue.get()
            await websocket.send_text(data)

    except WebSocketDisconnect:
        await broadcaster.unsubscribe(queue)

    except Exception:
        await broadcaster.unsubscribe(queue)

        # noinspection all
        try:
            await websocket.close()
        except Exception:
            pass


app.include_router(user_router)
app.include_router(drafter_router)
app.include_router(playground_router)
