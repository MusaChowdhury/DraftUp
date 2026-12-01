import os

from dotenv import load_dotenv

# FastAPI Configuration
DEVELOPMENT_MODE = os.environ.get("DEVELOPMENT_MODE", "True").lower().strip() == "true"

if DEVELOPMENT_MODE:
    load_dotenv()

FASTAPI_BACKEND_PORT = int(os.environ["FASTAPI_BACKEND_PORT"])

FASTAPI_INITIAL_USER_NAME = os.environ["FASTAPI_INITIAL_USER_NAME"]
FASTAPI_INITIAL_USER_PASSWORD = os.environ["FASTAPI_INITIAL_USER_PASSWORD"]

FASTAPI_JWT_SIGNING_KEY = os.environ["FASTAPI_JWT_SIGNING_KEY"]
FASTAPI_JWT_EXPIRE_IN_MIN = int(os.environ["FASTAPI_JWT_EXPIRE_IN_MIN"])
# FastAPI Configuration

# Database Configuration
PGVECTOR_CONFIG = {
    "host": os.environ["PGVECTOR_HOST_DEV"]
    if DEVELOPMENT_MODE
    else os.environ["PGVECTOR_HOST_PROD"],
    "port": int(os.environ["PGVECTOR_PORT"]),
    "user": os.environ["PGVECTOR_USER"],
    "password": os.environ["PGVECTOR_PASSWORD"],
    "database": os.environ["PGVECTOR_DB"],
}

# Redis Configuration
REDIS_CONFIG = {
    "host": os.environ["REDIS_HOST_DEV"]
    if DEVELOPMENT_MODE
    else os.environ["REDIS_HOST_PROD"],
    "port": int(os.environ["REDIS_PORT"]),
    "db": int(os.environ["REDIS_DB"]),
}
