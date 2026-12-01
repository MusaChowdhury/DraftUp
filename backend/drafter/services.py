import logging
import time
import uuid
from datetime import datetime, timedelta, timezone
from threading import Thread
from typing import Callable

from redis.lock import Lock
from sqlmodel import select

from drafter.schema import (
    CheckedJob,
    TelegramMessage,
)
from drafter.telegram_api_wrapper import delete_message
from drafter.upwork_graphql_wrapper import (
    UpworkAccessToken,
    refresh_access_token,
)
from drafter.utils import upwork
from drafter.utils.upwork import (
    internal_db_safe_remove_access_tokens_with_manual_commit,
)
from shared import get_logger, get_redis_lock
from shared.db_clients import RedisLockError, get_pg_session

logger = get_logger(__name__)


class ServiceLoggerAdapter(logging.LoggerAdapter):
    pass


def create_service_loop(
    task: Callable[[ServiceLoggerAdapter, Lock], None],
) -> Callable[[], None]:
    class TaskServiceLoggerAdapter(ServiceLoggerAdapter):
        def process(self, msg, kwargs):
            return (
                f"{task.__name__}, trace_id: {self.extra['trace_id']}, {msg}",
                kwargs,
            )

    def loop():
        lock_name = f"drafter_service_loop_lock_{task.__name__}"
        trace_id: str = str(uuid.uuid4().hex[:8])

        while True:
            try:
                with get_redis_lock(name=lock_name, blocking=False) as redis_lock:
                    logger.info(f"{task.__name__}, trace_id: {trace_id}, acquired lock")

                    task_logger = TaskServiceLoggerAdapter(
                        logger, {"trace_id": trace_id}
                    )
                    try:
                        task(task_logger, redis_lock)
                    except Exception as e:
                        task_logger.error(f"task failed: {e}")

            except RedisLockError:
                logger.info(
                    f"{task.__name__}, trace_id: {trace_id}, lock already acquired by another worker, skipping"
                )
            except Exception as e:
                logger.exception(
                    f"{task.__name__}, trace_id: {trace_id}, critical error: {e}"
                )

            sleep_time = 60
            logger.info(
                f"{task.__name__}, trace_id: {trace_id}, sleeping for {sleep_time} seconds"
            )
            time.sleep(sleep_time)

    return loop


def delete_old_telegram_messages(
    logger_adapter: ServiceLoggerAdapter, redis_lock: Lock
):
    max_retry = 3

    with get_pg_session() as session:
        statement = (
            select(TelegramMessage)
            .where(TelegramMessage.will_expire_at < datetime.now(timezone.utc))
            .limit(50)
        )
        expired_messages = session.exec(statement).all()

        for message in expired_messages:
            redis_lock.extend(10)

            if message.retry >= max_retry:
                session.delete(message)
                continue

            try:
                delete_message(
                    bot_token=message.telegram_api,
                    chat_id=message.telegram_receiver_id,
                    message_id=message.message_id,
                )
                session.delete(message)
            except Exception as e:
                logger_adapter.debug(
                    f"failed to delete message {message.message_id}: {e}"
                )
                message.retry += 1
                session.add(message)

        session.commit()
        logger_adapter.info(f"processed {len(expired_messages)} messages")


def delete_old_checked_jobs(logger_adapter: ServiceLoggerAdapter, redis_lock: Lock):
    with get_pg_session() as session:
        statement = (
            select(CheckedJob)
            .where(CheckedJob.will_expire_at < datetime.now(timezone.utc))
            .limit(500)
        )
        expired_jobs = session.exec(statement).all()

        for job in expired_jobs:
            redis_lock.extend(10)
            session.delete(job)

        session.commit()
        logger_adapter.info(f"deleted {len(expired_jobs)} jobs")


def refresh_upwork_token(logger_adapter: ServiceLoggerAdapter, redis_lock: Lock):
    refresh_threshold_hours = 6

    with get_pg_session() as session:
        credential = upwork.internal_db_get_credentials(session)

        tokens = upwork.internal_db_get_access_tokens(
            session, presence_policy="default"
        )

        if not credential:
            logger_adapter.info("no credentials configured")

        elif not tokens:
            logger_adapter.info("not authenticated")

        else:
            threshold = datetime.now(timezone.utc) - timedelta(
                hours=refresh_threshold_hours
            )
            if tokens.last_updated > threshold:
                logger_adapter.info("tokens are still fresh, skipping refresh")
            else:
                logger_adapter.info("refreshing tokens")

                try:
                    new_tokens = refresh_access_token(
                        client_id=credential.client_id,
                        client_secret=credential.client_secret,
                        current_access_token=UpworkAccessToken(
                            access_token=tokens.access_token,
                            refresh_token=tokens.refresh_token,
                            expires_in=tokens.expires_in,
                        ),
                    )

                    tokens.access_token = new_tokens.access_token
                    tokens.refresh_token = new_tokens.refresh_token
                    tokens.last_updated = datetime.now(timezone.utc)

                    session.add(tokens)

                    session.commit()

                    logger_adapter.info("tokens refreshed successfully")
                except Exception as e:
                    with get_pg_session() as remove_access_tokens_session:
                        internal_db_safe_remove_access_tokens_with_manual_commit(
                            remove_access_tokens_session
                        )
                        remove_access_tokens_session.commit()

                    logger_adapter.debug(f"refresh failed: {e}")


def drafter_services() -> None:
    tasks = [
        delete_old_telegram_messages,
        delete_old_checked_jobs,
        refresh_upwork_token,
    ]

    for task in tasks:
        loop = create_service_loop(task)
        thread = Thread(
            target=loop,
            daemon=True,
            name=f"drafter_service_loop_thread_{task.__name__}",
        )
        thread.start()

    logger.info("drafter_services, started background service loops")
