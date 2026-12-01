from typing import Self

from langchain.chat_models import init_chat_model
from pydantic import BaseModel, Field, ValidationInfo, field_validator, model_validator

from drafter.composer import (
    CoverLetterPromptResponse,
    MessageType,
    ScreeningAnswer,
    ScreeningQuestionResponse,
    build_message_for_job,
    generate_cover_letter,
    generate_screening_question_answers,
    is_job_valid,
)
from drafter.upwork_graphql_wrapper import Job
from drafter.utils.profile import SEARCH_PROFILE_FIELD_LIMITS
from shared import BadRequestException, get_logger

logger = get_logger(__name__)


PLAYGROUND_FIELD_LIMITS = {
    "job_title": {"min": 3, "max": 200, "label": "Job title"},
    "job_description": {"min": 5, "max": 6000, "label": "Job description"},
    "screening_questions": {"max_count": 5},
    "screening_question": {"min": 3, "max": 200, "label": "Screening question"},
}


class PlaygroundRequest(BaseModel):
    model: str
    model_api_key: str

    job_title: str
    job_description: str
    screening_questions: list[str] = Field(default_factory=list)

    validation_prompt: str | None = None

    cover_letter_prompt: str
    cover_letter_refinement_prompt: str | None = None

    screening_question_prompt: str | None = None
    screening_question_refinement_prompt: str | None = None

    @field_validator(
        "job_title",
        "job_description",
    )
    @classmethod
    def trim_and_validate_job_title_and_description(
        cls, v: str | None, info: ValidationInfo
    ) -> str | None:
        field_name = info.field_name
        if v is None:
            return None
        trimmed = v.strip()
        if not trimmed:
            raise BadRequestException(
                f"Field '{field_name}' cannot be empty or contain only whitespace."
            )

        if field_name in PLAYGROUND_FIELD_LIMITS:
            limits = PLAYGROUND_FIELD_LIMITS[field_name]
            min_len = limits["min"]
            max_len = limits["max"]
            label = limits["label"]

            if len(trimmed) < min_len or len(trimmed) > max_len:
                raise BadRequestException(
                    f"{label} must be between {min_len} and {max_len} characters."
                )

        return trimmed

    @field_validator("screening_questions")
    @classmethod
    def trim_and_validate_questions(cls, v: list[str]) -> list[str]:
        max_count = PLAYGROUND_FIELD_LIMITS["screening_questions"]["max_count"]
        if len(v) > max_count:
            raise BadRequestException(
                f"You can provide at most {max_count} screening questions."
            )

        min_len = PLAYGROUND_FIELD_LIMITS["screening_question"]["min"]
        max_len = PLAYGROUND_FIELD_LIMITS["screening_question"]["max"]
        label = PLAYGROUND_FIELD_LIMITS["screening_question"]["label"]

        result = []
        for q in v:
            trimmed = q.strip()
            if not trimmed:
                raise BadRequestException(
                    "Screening question cannot be empty or contain only whitespace."
                )
            if len(trimmed) < min_len or len(trimmed) > max_len:
                raise BadRequestException(
                    f"{label} must be between {min_len} and {max_len} characters."
                )
            result.append(trimmed)
        return result

    @field_validator(
        "validation_prompt",
        "cover_letter_prompt",
        "cover_letter_refinement_prompt",
        "screening_question_prompt",
        "screening_question_refinement_prompt",
    )
    @classmethod
    def trim_and_validate_prompts(
        cls, v: str | None, info: ValidationInfo
    ) -> str | None:
        field_name = info.field_name

        if v is None:
            return None

        trimmed = v.strip()
        if not trimmed:
            raise BadRequestException(
                f"Field '{field_name}' cannot be empty or contain only whitespace."
            )

        if field_name in SEARCH_PROFILE_FIELD_LIMITS:
            limits = SEARCH_PROFILE_FIELD_LIMITS[field_name]
            min_len = limits["min"]
            max_len = limits["max"]
            label = limits["label"]

            if len(trimmed) < min_len or len(trimmed) > max_len:
                raise BadRequestException(
                    f"{label} must be between {min_len} and {max_len} characters."
                )

        return trimmed

    @model_validator(mode="after")
    def validate_prompts_and_model(self) -> Self:
        if (
            self.screening_question_refinement_prompt
            and not self.screening_question_prompt
        ):
            raise BadRequestException(
                "'Screening question refinement prompt' requires 'Screening question prompt' to be set."
            )

        try:
            init_chat_model(self.model, api_key=self.model_api_key)
        except Exception as e:
            logger.debug(f"PlaygroundRequest, validate model configuration, error: {e}")
            raise BadRequestException("Invalid Model configuration.")
        return self


class PlaygroundResponse(BaseModel):
    is_valid: bool | None
    cover_letter: str
    screening_question_answers: list[ScreeningAnswer] | None
    refined_cover_letter: str | None
    refined_screening_question_answers: list[ScreeningAnswer] | None


class CoverLetterPreviewRequest(BaseModel):
    job_title: str = Field(min_length=3, max_length=200)
    job_description: str = Field(min_length=5, max_length=6000)
    existing_cover_letter: str | None = Field(default=None, max_length=16000)


class ScreeningQuestionPreviewRequest(BaseModel):
    job_title: str = Field(min_length=3, max_length=200)
    job_description: str = Field(min_length=5, max_length=6000)
    screening_questions: list[str] = Field(default_factory=list, max_length=5)
    existing_screening_answers: list[ScreeningAnswer] | None = None


class MessagePreviewResponse(BaseModel):
    message_type: str
    message: str


def create_job(
    job_title: str,
    job_description: str,
    screening_questions: list[str] | None = None,
) -> Job:
    return Job(
        id="playground-dummy-job",
        url="https://example.com/",
        title=job_title,
        description=job_description,
        questions=screening_questions or [],
        skills=[],
        attachments=False,
        total_spend_usd=0.0,
        hire_rate=0.0,
        review=0.0,
    )


def preview_cover_letter_message(
    request: CoverLetterPreviewRequest,
) -> MessagePreviewResponse:
    job = create_job(
        job_title=request.job_title,
        job_description=request.job_description,
    )

    is_refinement = request.existing_cover_letter is not None

    existing_cover_letter = None
    if request.existing_cover_letter:
        existing_cover_letter = CoverLetterPromptResponse(
            cover_letter=request.existing_cover_letter
        )

    message_type = (
        MessageType.COVER_LETTER_REFINEMENT
        if is_refinement
        else MessageType.COVER_LETTER
    )

    message = build_message_for_job(
        job=job,
        message_type=message_type,
        existing_cover_letter=existing_cover_letter,
    )

    return MessagePreviewResponse(
        message_type=str(message_type.value),
        message=message,
    )


def preview_screening_question_message(
    request: ScreeningQuestionPreviewRequest,
) -> MessagePreviewResponse:
    job = create_job(
        job_title=request.job_title,
        job_description=request.job_description,
        screening_questions=request.screening_questions,
    )

    is_refinement = request.existing_screening_answers is not None

    existing_screening_answers = None
    if request.existing_screening_answers:
        existing_screening_answers = ScreeningQuestionResponse(
            screening_question_answers=request.existing_screening_answers
        )

    message_type = (
        MessageType.SCREENING_QUESTION_REFINEMENT
        if is_refinement
        else MessageType.SCREENING_QUESTION
    )

    message = build_message_for_job(
        job=job,
        message_type=message_type,
        existing_screening_answers=existing_screening_answers,
    )

    return MessagePreviewResponse(
        message_type=str(message_type.value),
        message=message,
    )


def generate_playground(request: PlaygroundRequest) -> PlaygroundResponse:
    job = create_job(
        job_title=request.job_title,
        job_description=request.job_description,
        screening_questions=request.screening_questions,
    )

    is_valid: bool | None = None
    if request.validation_prompt:
        is_valid = is_job_valid(
            model=request.model,
            model_api_key=request.model_api_key,
            prompt=request.validation_prompt,
            job=job,
        )

    cover_letter_result = generate_cover_letter(
        model=request.model,
        model_api_key=request.model_api_key,
        prompt=request.cover_letter_prompt,
        job=job,
    )

    refined_cover_letter: str | None = None
    if request.cover_letter_refinement_prompt:
        refined_result = generate_cover_letter(
            model=request.model,
            model_api_key=request.model_api_key,
            prompt=request.cover_letter_refinement_prompt,
            job=job,
            existing=cover_letter_result,
        )
        refined_cover_letter = refined_result.cover_letter

    screening_question_answers: list[ScreeningAnswer] | None = None
    refined_screening_question_answers: list[ScreeningAnswer] | None = None

    if request.screening_question_prompt and request.screening_questions:
        screening_result = generate_screening_question_answers(
            model=request.model,
            model_api_key=request.model_api_key,
            prompt=request.screening_question_prompt,
            job=job,
        )
        screening_question_answers = screening_result.screening_question_answers

        if request.screening_question_refinement_prompt:
            refined_screening_result = generate_screening_question_answers(
                model=request.model,
                model_api_key=request.model_api_key,
                prompt=request.screening_question_refinement_prompt,
                job=job,
                existing=screening_result,
            )
            refined_screening_question_answers = (
                refined_screening_result.screening_question_answers
            )

    return PlaygroundResponse(
        is_valid=is_valid,
        cover_letter=cover_letter_result.cover_letter,
        screening_question_answers=screening_question_answers,
        refined_cover_letter=refined_cover_letter,
        refined_screening_question_answers=refined_screening_question_answers,
    )
