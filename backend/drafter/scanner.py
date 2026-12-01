import hashlib
import time
import traceback
import uuid
from concurrent.futures import Future, ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
from threading import Thread
from typing import Any

from pydantic import BaseModel
from sqlalchemy import func
from sqlmodel import Session, select

from drafter.composer import (
    CoverLetterPromptResponse,
    ScreeningQuestionResponse,
    generate_cover_letter,
    generate_job_description_summary,
    generate_screening_question_answers,
    is_job_valid,
)
from drafter.schema import (
    CheckedJob,
    DisabledBy,
    SearchProfile,
    TelegramMessage,
)
from drafter.telegram_api_wrapper import (
    MessageWithHeading,
    TelegramMessageResult,
    send_message,
)
from drafter.upwork_graphql_wrapper import Job, search_jobs_by_recency
from drafter.utils.upwork import internal_db_get_access_tokens
from shared import DEVELOPMENT_MODE, RedisLockError, get_logger, get_redis_lock
from shared.db_clients import get_pg_session

logger = get_logger(__name__)

# this is what keeps the requests under limit, also it slows down scanner loop, change it carefully
# my opinion is if such volume of requests is needed rather ask for quota increase

# SCANNER_PER_ITERATION_BATCH_SIZE and SCANNER_PER_ITERATION_COOLDOWN have the most dramatical impact to how many requests are send

SCANNER_PER_ITERATION_BATCH_SIZE: int = 3
SCANNER_PER_ITERATION_COOLDOWN: int = 100
PROFILE_STALENESS_THRESHOLD_SECONDS: int = 180

MAX_ALLOWED_RETRY: int = 3


def is_profile_in_active_hours(profile: SearchProfile) -> bool:
    if profile.active_hours_start is None or profile.active_hours_end is None:
        return True

    current_hour = datetime.now(timezone.utc).hour
    start = profile.active_hours_start
    end = profile.active_hours_end

    spans_midnight = start >= end

    if spans_midnight:
        in_active = current_hour >= start or current_hour < end
    else:
        in_active = start <= current_hour < end

    if not in_active:
        logger.info(
            f"is_profile_in_active_hours, profile_id: {profile.id}, skipped: not in active hours ({start}-{end}), current_hour: {current_hour}, spans_midnight: {spans_midnight}"
        )

    return in_active


def db_get_profiles() -> list[SearchProfile]:
    threshold = datetime.now(timezone.utc) - timedelta(
        seconds=PROFILE_STALENESS_THRESHOLD_SECONDS
    )

    with get_pg_session() as session:
        # noinspection ALL
        statement = (
            select(SearchProfile)
            .where(
                SearchProfile.disabled.is_(False),
                (SearchProfile.last_checked.is_(None))
                | (SearchProfile.last_checked < threshold),
            )
            .order_by(SearchProfile.last_checked.asc())
            .limit(SCANNER_PER_ITERATION_BATCH_SIZE)
        )
        profiles = list(session.exec(statement).all())
        result = [p for p in profiles if is_profile_in_active_hours(p)]
        return result


def db_update_profile_last_checked(profile: SearchProfile) -> None:
    with get_pg_session() as session:
        statement = select(SearchProfile).where(SearchProfile.id == profile.id)
        profile = session.exec(statement).first()

        if profile:
            profile.last_checked = datetime.now(timezone.utc)
            profile.retry = 0
            session.add(profile)
            session.commit()


def db_disable_profile(profile: SearchProfile, error: str) -> None:
    with get_pg_session() as session:
        statement = select(SearchProfile).where(SearchProfile.id == profile.id)
        profile_db: SearchProfile = session.exec(statement).first()

        if not profile_db:
            return

        profile_db.retry += 1
        profile_db.last_checked = datetime.now(timezone.utc)

        if profile_db.retry <= MAX_ALLOWED_RETRY:
            logger.info(
                f"db_disable_profile, profile_id: {profile.id}, incremented retry count to {profile_db.retry}"
            )
        else:
            profile_db.disabled = True
            profile_db.disabled_by = DisabledBy.SYSTEM_ERROR
            profile_db.system_error_reason = error

        session.add(profile_db)
        session.commit()


def db_add_checked_job(job: Job, profile_id: str) -> None:
    with get_pg_session() as session:
        hashed_id = hashlib.sha256(f"{job.id}:{profile_id}".encode()).hexdigest()
        checked_job = CheckedJob(hashed_id=hashed_id, profile_id=profile_id)
        session.add(checked_job)
        session.commit()


def db_add_telegram_messages_to_history(
    profile: SearchProfile, message_ids: list[TelegramMessageResult]
):
    with get_pg_session() as session:
        telegram_messages = [
            TelegramMessage(
                telegram_api=profile.telegram_api,
                telegram_receiver_id=str(message.chat_id),
                message_id=message.message_id,
                profile_id=profile.id,
            )
            for message in message_ids
        ]
        session.add_all(telegram_messages)
        session.commit()


def is_job_matched_static_filters(profile: SearchProfile, job: Job) -> bool:
    failures = []

    if job.total_spend_usd < profile.total_spend_usd:
        failures.append(
            f"total_spend_usd ({job.total_spend_usd} < {profile.total_spend_usd})"
        )

    if job.hire_rate < profile.hire_rate:
        failures.append(f"hire_rate ({job.hire_rate} < {profile.hire_rate})")

    if job.review < profile.review:
        failures.append(f"review ({job.review} < {profile.review})")

    if failures:
        reason_str = ", ".join(failures)
        logger.info(
            f"is_job_matched_static_filters, profile_id: {profile.id}, job_id: {job.url}, "
            f"failed on: {reason_str}"
        )
        return False

    return True


def search_jobs_for_profile(profile: SearchProfile) -> list[Job]:
    with get_pg_session() as session:
        tokens = internal_db_get_access_tokens(session, "default")

        if not tokens:
            logger.info(
                f"search_jobs_for_profile, profile_id: {profile.id}, upwork not authenticated, skipping"
            )
            return []

        jobs: list[Job] = search_jobs_by_recency(
            query=profile.query,
            bearer_token=tokens.access_token,
            priority="high",
        )

        job_hash_map = {
            hashlib.sha256(f"{job.id}:{profile.id}".encode()).hexdigest(): job
            for job in jobs
        }

        # noinspection ALL
        statement = select(CheckedJob.hashed_id).where(
            CheckedJob.hashed_id.in_(job_hash_map.keys())
        )
        checked_hashes = set(session.exec(statement).all())

        result = []
        for current_hash, job in job_hash_map.items():
            if current_hash in checked_hashes:
                logger.info(
                    f"search_jobs_for_profile, profile_id: {profile.id}, job_id: {job.url}, skipped: already checked"
                )
                continue

            if not is_job_matched_static_filters(profile, job):
                continue

            result.append(job)

        return result


def process_job_and_notify(profile: SearchProfile, job: Job) -> None:
    logger.info(
        f"process_job, profile: {profile.id}, job: {job.url}, processing started"
    )

    if (not job.title) and (not job.description):
        logger.info(
            f"process_job, profile: {profile.id}, job: {job.url}, skipping as no title and description"
        )
        db_add_checked_job(job, profile.id)
        return

    if profile.validation_prompt is not None:
        if not is_job_valid(
            profile.model, profile.model_api_key, profile.validation_prompt, job
        ):
            logger.info(
                f"process_job, profile: {profile.id}, job: {job.url}, validation_prompt marked the job as invalid"
            )
            db_add_checked_job(job, profile.id)
            return

    query: str = profile.query

    title = job.title if job.title else "N/A"

    description_summary: str = (
        generate_job_description_summary(profile.model, profile.model_api_key, job)
        if job.description
        else "N/A"
    )

    attachment_warning: Any = None
    cover_letter: CoverLetterPromptResponse | None = None
    screening_question_answers: ScreeningQuestionResponse | None = None

    link: str = job.url

    if (profile.generate_draft_even_if_have_attachments is True) or (
        not job.attachments
    ):
        if profile.generate_draft_even_if_have_attachments and job.attachments:
            logger.info(
                f"process_job, profile: {profile.id}, job: {job.url}, job had attachment but due to profile preference still generating draft."
            )

            attachment_warning = "This job includes attachments which were not considered when generating this draft."

        if profile.cover_letter_prompt is not None:
            logger.info(
                f"process_job, profile: {profile.id}, job: {job.url}, generating cover letter"
            )
            cover_letter = generate_cover_letter(
                profile.model,
                profile.model_api_key,
                profile.cover_letter_prompt,
                job,
                None,
            )
            if profile.cover_letter_refinement_prompt is not None:
                logger.info(
                    f"process_job, profile: {profile.id}, job: {job.url}, refining cover letter"
                )
                cover_letter = generate_cover_letter(
                    profile.model,
                    profile.model_api_key,
                    profile.cover_letter_refinement_prompt,
                    job,
                    cover_letter,
                )

        if (profile.screening_question_prompt is not None) and job.questions:
            logger.info(
                f"process_job, profile: {profile.id}, job: {job.url}, generating screening question answers"
            )
            screening_question_answers = generate_screening_question_answers(
                profile.model,
                profile.model_api_key,
                profile.screening_question_prompt,
                job,
                None,
            )
            if profile.screening_question_refinement_prompt is not None:
                logger.info(
                    f"process_job, profile: {profile.id}, job: {job.url}, refining screening question answers"
                )
                screening_question_answers = generate_screening_question_answers(
                    profile.model,
                    profile.model_api_key,
                    profile.screening_question_refinement_prompt,
                    job,
                    screening_question_answers,
                )

    else:
        attachment_warning = (
            "This job includes one or more attachments. No draft was generated."
        )

    blocks: list[MessageWithHeading] = [
        MessageWithHeading(
            heading="Date (UTC):",
            content=datetime.now(timezone.utc).strftime("%b %d, %Y, %H:%M"),
        ),
        MessageWithHeading(heading="Query:", content=query),
        MessageWithHeading(heading="Title:", content=title),
        MessageWithHeading(
            heading="Description (Summarized):", content=description_summary
        ),
    ]

    if job.skills:
        blocks.append(
            MessageWithHeading(heading="Skills:", content=", ".join(job.skills))
        )

    if cover_letter:
        blocks.append(
            MessageWithHeading(
                heading="Cover Letter:", content=cover_letter.cover_letter
            )
        )

    if screening_question_answers:
        blocks.append(
            MessageWithHeading(
                heading="Screening Questions:",
                content=screening_question_answers.to_text(),
            )
        )

    if attachment_warning:
        blocks.append(
            MessageWithHeading(heading="Warning:", content=attachment_warning)
        )

    blocks.append(MessageWithHeading(heading="Link:", content=link))

    logger.info(
        f"process_job, profile: {profile.id}, job: {job.url}, sending telegram message"
    )
    results = send_message(profile.telegram_api, profile.telegram_receiver_id, blocks)

    db_add_telegram_messages_to_history(profile, results)

    db_add_checked_job(job, profile.id)


def process_profile(executor: ThreadPoolExecutor, profile: SearchProfile):
    try:
        with get_redis_lock(
            name=f"process_profile:{profile.id}",
            expire_seconds=600,
            blocking=False,
        ) as lock:
            jobs = search_jobs_for_profile(profile)

            if jobs:
                futures_map: dict[Future, Job] = {
                    executor.submit(process_job_and_notify, profile, job): job
                    for job in jobs
                }

                for future in as_completed(futures_map):
                    future.result()
                    lock.extend(30)

            else:
                logger.info(
                    f"process_profile, profile_id: {profile.id}, no recent jobs found, skipping"
                )

            db_update_profile_last_checked(profile)

    except RedisLockError:
        logger.error(
            f"process_profile, profile_id: {profile.id}, lock already acquired by another worker, skipping"
        )
    except Exception as e:
        if DEVELOPMENT_MODE:
            traceback.print_exc()

        logger.info(
            f"process_profile, profile_id: {profile.id}, disabling profile, error: {e}"
        )

        db_disable_profile(profile, error=traceback.format_exc())


def scanner_service_loop() -> None:
    lock_name = "scanner_service_loop_lock"

    trace_id: str = str(uuid.uuid4().hex[:8])

    with ThreadPoolExecutor(max_workers=8) as executor:
        while True:
            try:
                profiles = db_get_profiles()

                if not profiles:
                    logger.info(
                        f"scanner_service_loop, trace_id: {trace_id}, no profiles found or no profiles old enough to scan"
                    )
                else:
                    with get_redis_lock(
                        lock_name,
                        expire_seconds=1200,
                        blocking=False,
                    ) as lock:
                        logger.info(
                            f"scanner_service_loop, trace_id: {trace_id}, acquired lock"
                        )

                        for profile in profiles:
                            process_profile(executor, profile)
                            lock.extend(600)

            except RedisLockError:
                logger.info(
                    f"scanner_service_loop, trace_id: {trace_id}, lock already acquired by another worker, skipping"
                )

            except Exception as e:
                logger.error(f"scanner_service_loop, error: {e}")

            logger.info(
                f"scanner_service_loop, trace_id: {trace_id}, sleeping for {SCANNER_PER_ITERATION_COOLDOWN} seconds"
            )
            time.sleep(SCANNER_PER_ITERATION_COOLDOWN)


def scanner_service() -> None:
    thread = Thread(
        target=scanner_service_loop,
        daemon=True,
        name="scanner_service_loop_thread",
    )
    thread.start()

    logger.info("scanner_services, started scanner service")


class ScannerSettings(BaseModel):
    batch_size: int
    cooldown_seconds: int
    staleness_threshold_seconds: int


class ScannerMetrics(BaseModel):
    settings: ScannerSettings
    active_profile_count: int
    system_limit_api_calls_per_day: int
    profile_refresh_interval_seconds: int


def get_scanner_metrics(session: Session) -> ScannerMetrics:
    statement = (
        select(func.count())
        .select_from(SearchProfile)
        .where(SearchProfile.disabled == False)  # noqa
    )
    active_profile_count = session.exec(statement).one()

    system_limit = (
        86400 // SCANNER_PER_ITERATION_COOLDOWN
    ) * SCANNER_PER_ITERATION_BATCH_SIZE

    if active_profile_count > 0:
        iterations_needed = active_profile_count // SCANNER_PER_ITERATION_BATCH_SIZE
        cycle_time = iterations_needed * SCANNER_PER_ITERATION_COOLDOWN
        refresh_interval = max(PROFILE_STALENESS_THRESHOLD_SECONDS, cycle_time)
    else:
        refresh_interval = max(
            SCANNER_PER_ITERATION_COOLDOWN, PROFILE_STALENESS_THRESHOLD_SECONDS
        )

    return ScannerMetrics(
        settings=ScannerSettings(
            batch_size=SCANNER_PER_ITERATION_BATCH_SIZE,
            cooldown_seconds=SCANNER_PER_ITERATION_COOLDOWN,
            staleness_threshold_seconds=PROFILE_STALENESS_THRESHOLD_SECONDS,
        ),
        active_profile_count=active_profile_count,
        system_limit_api_calls_per_day=system_limit,
        profile_refresh_interval_seconds=refresh_interval,
    )
