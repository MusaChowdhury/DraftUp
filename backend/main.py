import uvicorn

from shared import DEVELOPMENT_MODE, FASTAPI_BACKEND_PORT

if __name__ == "__main__":
    if DEVELOPMENT_MODE:
        uvicorn.run("app:app", host="127.0.0.1", port=FASTAPI_BACKEND_PORT, reload=True)
    else:
        uvicorn.run("app:app", host="0.0.0.0", port=FASTAPI_BACKEND_PORT, workers=1)
