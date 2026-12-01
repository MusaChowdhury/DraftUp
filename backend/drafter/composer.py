from enum import Enum
from typing import Any, List

from langchain.chat_models import init_chat_model
from pydantic import BaseModel, Field

from drafter.upwork_graphql_wrapper import Job


class MessageType(str, Enum):
    COVER_LETTER = "cover_letter"
    COVER_LETTER_REFINEMENT = "cover_letter_refinement"
    SCREENING_QUESTION = "screening_question"
    SCREENING_QUESTION_REFINEMENT = "screening_question_refinement"


JOB_SUMMARY_PROMPT: str = """
You are an AI assistant that summarizes job description.

Rules you must follow exactly:

- Respond in plain text only.
- Do not use Markdown, bullet points, headings, or any formatting.
- Do not include explanations, notes, or meta commentary.
- Output only the summary content required by the schema.

Task:
Generate a concise, professional summary that explains the role, main responsibilities, and required skills.
"""


class JobDescriptionSummaryResponse(BaseModel):
    description_summary: str = Field(
        description="A concise summary of the job description."
    )


class ValidationPromptResponse(BaseModel):
    valid: bool = Field(
        description="True if the user's message is relevant to the job, False otherwise."
    )


class ScreeningAnswer(BaseModel):
    question: str = Field(
        description="The original screening question from the job posting."
    )
    answer: str = Field(
        description="The tailored answer based on the user's experience."
    )


class ScreeningQuestionResponse(BaseModel):
    screening_question_answers: List[ScreeningAnswer] = Field(
        description="List of screening questions and their generated answers."
    )

    def to_text(self) -> str:
        return "\n\n".join(
            f"Question: {item.question}\nAnswer: {item.answer}"
            for item in self.screening_question_answers
        )


class CoverLetterPromptResponse(BaseModel):
    cover_letter: str = Field(description="Cover letter for the job application.")


def build_message_for_job(
    job: Job,
    message_type: MessageType,
    existing_cover_letter: CoverLetterPromptResponse | None = None,
    existing_screening_answers: ScreeningQuestionResponse | None = None,
) -> str:
    parts: list[str] = []

    title = f"Job Title: \n{job.title}" if job.title else ""
    description = f"Job Description: \n{job.description}" if job.description else ""
    parts.extend([title, description])

    include_screening_questions = message_type == MessageType.SCREENING_QUESTION

    if include_screening_questions:
        screening_questions = "\n".join(f"- {q}" for q in job.questions)
        if screening_questions:
            parts.append(f"Job Screening Questions: \n{screening_questions}")

    if message_type == MessageType.COVER_LETTER_REFINEMENT and existing_cover_letter:
        parts.append(f"Existing Cover Letter: \n{existing_cover_letter.cover_letter}")

    if (
        message_type == MessageType.SCREENING_QUESTION_REFINEMENT
        and existing_screening_answers
    ):
        existing_answers = []
        for item in existing_screening_answers.screening_question_answers:
            existing_answers.append(f"Question: {item.question}\nAnswer: {item.answer}")
        existing_formatted = "\n\n".join(existing_answers)
        if existing_formatted:
            parts.append(
                f"Existing Screening Questions and Responses: \n{existing_formatted}"
            )

    return "\n\n\n".join(part for part in parts if part)


def generate_cover_letter(
    model: str,
    model_api_key: str,
    prompt: str,
    job: Job,
    existing: CoverLetterPromptResponse | None = None,
) -> CoverLetterPromptResponse:
    llm = init_chat_model(model=model, api_key=model_api_key)
    llm = llm.with_structured_output(CoverLetterPromptResponse)

    message_type = (
        MessageType.COVER_LETTER
        if existing is None
        else MessageType.COVER_LETTER_REFINEMENT
    )

    messages = [
        {"role": "system", "content": prompt},
        {
            "role": "user",
            "content": build_message_for_job(
                job=job,
                message_type=message_type,
                existing_cover_letter=existing,
            ),
        },
    ]
    response: Any = llm.invoke(messages)
    return response


def generate_screening_question_answers(
    model: str,
    model_api_key: str,
    prompt: str,
    job: Job,
    existing: ScreeningQuestionResponse | None = None,
) -> ScreeningQuestionResponse:
    llm = init_chat_model(model=model, api_key=model_api_key)
    llm = llm.with_structured_output(ScreeningQuestionResponse)

    message_type = (
        MessageType.SCREENING_QUESTION
        if existing is None
        else MessageType.SCREENING_QUESTION_REFINEMENT
    )

    messages = [
        {"role": "system", "content": prompt},
        {
            "role": "user",
            "content": build_message_for_job(
                job=job,
                message_type=message_type,
                existing_screening_answers=existing,
            ),
        },
    ]
    response: Any = llm.invoke(messages)
    return response


def is_job_valid(
    model: str,
    model_api_key: str,
    prompt: str,
    job: Job,
) -> bool:
    llm = init_chat_model(model=model, api_key=model_api_key)
    llm = llm.with_structured_output(ValidationPromptResponse)

    messages = [
        {"role": "system", "content": prompt},
        {
            "role": "user",
            "content": build_message_for_job(
                job=job, message_type=MessageType.COVER_LETTER
            ),
        },
    ]
    response: Any = llm.invoke(messages)
    return response.valid


def generate_job_description_summary(
    model: str,
    model_api_key: str,
    job: Job,
) -> str:
    llm = init_chat_model(model=model, api_key=model_api_key)
    llm = llm.with_structured_output(JobDescriptionSummaryResponse)

    messages = [
        {"role": "system", "content": JOB_SUMMARY_PROMPT},
        {
            "role": "user",
            "content": build_message_for_job(
                job=job, message_type=MessageType.COVER_LETTER
            ),
        },
    ]

    response: Any = llm.invoke(messages)
    return response.description_summary
