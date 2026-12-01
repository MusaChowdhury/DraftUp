from contextlib import contextmanager
from typing import Annotated, Generator, TypeAlias

import redis
from fastapi import Depends
from redis.lock import Lock
from sqlalchemy import create_engine, text
from sqlmodel import Session, SQLModel

from shared.logger import get_logger
from shared.settings import PGVECTOR_CONFIG as PGV
from shared.settings import REDIS_CONFIG as REDIS

logger = get_logger(__name__)

redis_client = redis.Redis(host=REDIS["host"], port=REDIS["port"], db=REDIS["db"])


class RedisLockError(Exception):
    def __init__(self, lock_name: str) -> None:
        super().__init__(f"Failed to acquire Redis lock: {lock_name}")


@contextmanager
def get_redis_lock(
    name: str, expire_seconds: int = 10, blocking: bool = False
) -> Generator[Lock, None, None]:
    lock = redis_client.lock(name, timeout=expire_seconds)
    acquired = lock.acquire(blocking=blocking)
    if not acquired:
        raise RedisLockError(name)
    try:
        yield lock
    finally:
        try:
            lock.release()
        except Exception as e:
            logger.debug(f"get_redis_lock, while releasing lock: {name}, error: {e}")


pg_vector_engine = create_engine(
    f"postgresql://{PGV['user']}:{PGV['password']}@{PGV['host']}:{PGV['port']}/{PGV['database']}"
)


@contextmanager
def get_pg_session() -> Generator[Session, None, None]:
    session = Session(pg_vector_engine)
    try:
        yield session
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def __get_pg_session_wrapper() -> Generator[Session, None, None]:
    with get_pg_session() as session:
        yield session


get_pg_session_deps: TypeAlias = Annotated[Session, Depends(__get_pg_session_wrapper)]


def __preflight_pg():
    try:
        with get_redis_lock(name="preflight_pg_vector_extension", blocking=False):
            with get_pg_session() as session:
                # noinspection ALL
                session.exec(text("CREATE EXTENSION IF NOT EXISTS vector;"))
    except RedisLockError:
        logger.debug("preflight_pg, can not able to acquire lock")
    except Exception as e:
        logger.debug(f"preflight_pg, error: {e}")


def db_services():
    SQLModel.metadata.create_all(pg_vector_engine)
    __preflight_pg()
