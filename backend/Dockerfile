FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim

WORKDIR /backend

COPY pyproject.toml uv.lock ./

RUN uv sync --frozen --no-install-project

COPY . .

CMD ["uv", "run", "main.py"]