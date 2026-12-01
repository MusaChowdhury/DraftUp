from fastapi import APIRouter, HTTPException

from playground.utils import (
    CoverLetterPreviewRequest,
    MessagePreviewResponse,
    PlaygroundRequest,
    PlaygroundResponse,
    ScreeningQuestionPreviewRequest,
    generate_playground,
    preview_cover_letter_message,
    preview_screening_question_message,
)
from shared import InternalServerErrorException, get_logger
from user.utils import get_current_user

logger = get_logger(__name__)

playground_router = APIRouter(prefix="/playground", tags=["Playground"])


@playground_router.post("/generate", response_model=PlaygroundResponse)
def playground_generate(
    payload: PlaygroundRequest,
    current_user=get_current_user(),
):
    try:
        return generate_playground(payload)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"playground_generate, {e}")
        raise InternalServerErrorException()


@playground_router.post("/preview/cover-letter", response_model=MessagePreviewResponse)
def preview_cover_letter(
    payload: CoverLetterPreviewRequest,
    current_user=get_current_user(),
):
    try:
        return preview_cover_letter_message(payload)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"preview_cover_letter, {e}")
        raise InternalServerErrorException()


@playground_router.post(
    "/preview/screening-question", response_model=MessagePreviewResponse
)
def preview_screening_question(
    payload: ScreeningQuestionPreviewRequest,
    current_user=get_current_user(),
):
    try:
        return preview_screening_question_message(payload)
    except HTTPException:
        raise
    except Exception as e:
        logger.debug(f"preview_screening_question, {e}")
        raise InternalServerErrorException()
