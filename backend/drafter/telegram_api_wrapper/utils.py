from pydantic import BaseModel

TELEGRAM_MAX_CHARS = 4096

SPLIT_MARKER = "-" * 10


class MessageWithHeading(BaseModel):
    heading: str
    content: str


def _split_by_newlines(text: str, max_chars: int) -> list[str]:
    if len(text) <= max_chars:
        return [text]

    lines = text.split("\n")
    chunks = []
    current_chunk = ""

    for line in lines:
        if current_chunk and len(current_chunk) + 1 + len(line) > max_chars:
            chunks.append(current_chunk)
            current_chunk = line
        elif current_chunk:
            current_chunk += "\n" + line
        else:
            current_chunk = line

    if current_chunk:
        chunks.append(current_chunk)

    return chunks


def _split_by_chars(text: str, max_chars: int) -> list[str]:
    if len(text) <= max_chars:
        return [text]
    return [text[i : i + max_chars] for i in range(0, len(text), max_chars)]


def _split_block(block_text: str, max_chars: int) -> list[str]:
    line_chunks = _split_by_newlines(block_text, max_chars)

    final_chunks = []
    for chunk in line_chunks:
        if len(chunk) <= max_chars:
            final_chunks.append(chunk)
        else:
            final_chunks.extend(_split_by_chars(chunk, max_chars))

    return final_chunks


def _wrap_with_markers(chunks: list[str]) -> list[str]:
    return [
        ".",
        SPLIT_MARKER,
        *chunks,
        SPLIT_MARKER,
        ".",
    ]


def _batch_blocks_with_headings(
    blocks: list[MessageWithHeading], max_chars: int, chunk_separator: str
) -> tuple[list[str], bool]:
    result_chunks = []
    current_batch = ""
    did_split = False

    for block in blocks:
        heading = block.heading
        content = block.content
        formatted = f"{heading}\n{content}"

        separator_len = len(chunk_separator) if current_batch else 0
        potential_len = len(current_batch) + separator_len + len(formatted)

        if potential_len <= max_chars:
            if current_batch:
                current_batch += chunk_separator + formatted
            else:
                current_batch = formatted
        else:
            if current_batch:
                result_chunks.append(current_batch)
                current_batch = ""

            if len(formatted) <= max_chars:
                current_batch = formatted
            else:
                did_split = True
                content_chunks = _split_block(content, max_chars - len(heading) - 1)
                first_chunk = f"{heading}\n{content_chunks[0]}"

                if len(first_chunk) <= max_chars:
                    result_chunks.append(first_chunk)
                else:
                    content_chunks = _split_block(content, max_chars)
                    result_chunks.append(
                        f"{heading}\n{content_chunks[0][: max_chars - len(heading) - 1]}"
                    )
                    remaining = content_chunks[0][max_chars - len(heading) - 1 :]
                    if remaining:
                        content_chunks = [remaining] + content_chunks[1:]
                    else:
                        content_chunks = content_chunks[1:]

                for i, part in enumerate(
                    content_chunks[1:]
                    if len(first_chunk) <= max_chars
                    else content_chunks
                ):
                    if (
                        i < len(content_chunks) - 2
                        if len(first_chunk) <= max_chars
                        else len(content_chunks) - 1
                    ):
                        result_chunks.append(part)
                    else:
                        current_batch = part

    if current_batch:
        result_chunks.append(current_batch)

    return result_chunks, did_split


def _batch_blocks(
    blocks: list[str], max_chars: int, chunk_separator: str
) -> tuple[list[str], bool]:
    result_chunks = []
    current_batch = ""
    did_split = False

    for block in blocks:
        separator_len = len(chunk_separator) if current_batch else 0
        potential_len = len(current_batch) + separator_len + len(block)

        if potential_len <= max_chars:
            if current_batch:
                current_batch += chunk_separator + block
            else:
                current_batch = block
        else:
            if current_batch:
                result_chunks.append(current_batch)
                current_batch = ""

            if len(block) <= max_chars:
                current_batch = block
            else:
                did_split = True
                split_parts = _split_block(block, max_chars)
                for i, part in enumerate(split_parts):
                    if i < len(split_parts) - 1:
                        result_chunks.append(part)
                    else:
                        current_batch = part

    if current_batch:
        result_chunks.append(current_batch)

    return result_chunks, did_split


def chunk_message(
    message: str | list[MessageWithHeading],
) -> list[str]:
    max_heading_chars = 100
    chunk_separator: str = "\n\n"

    if message and isinstance(message, str):
        if not message.strip():
            raise ValueError("Message can not be empty")

        formatted_blocks = [message]

        combined = chunk_separator.join(formatted_blocks)
        if len(combined) <= TELEGRAM_MAX_CHARS:
            return [combined]

        raw_chunks, did_split = _batch_blocks(
            formatted_blocks, TELEGRAM_MAX_CHARS, chunk_separator
        )

        if did_split or len(raw_chunks) > 1:
            return _wrap_with_markers(raw_chunks)
        return raw_chunks

    elif isinstance(message, list) and not message:
        raise ValueError("Message list can not be empty")

    elif isinstance(message, list) and all(
        isinstance(block, MessageWithHeading) for block in message
    ):
        for block in message:
            if not block.heading.strip() or not block.content.strip():
                raise ValueError("Heading and content can not be empty")
            if len(block.heading) > max_heading_chars:
                raise ValueError(f"Heading exceeds {max_heading_chars} characters")

        combined = chunk_separator.join(
            f"{block.heading}\n{block.content}" for block in message
        )
        if len(combined) <= TELEGRAM_MAX_CHARS:
            return [combined]

        raw_chunks, did_split = _batch_blocks_with_headings(
            message, TELEGRAM_MAX_CHARS, chunk_separator
        )

        if did_split or len(raw_chunks) > 1:
            return _wrap_with_markers(raw_chunks)
        return raw_chunks

    else:
        raise ValueError("Invalid message format")
