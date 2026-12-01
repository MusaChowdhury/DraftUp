import asyncio
import collections
import logging
import threading
from datetime import datetime, timezone

from shared.settings import DEVELOPMENT_MODE


class BroadcastLogsOverWS:
    _instance = None
    _lock = threading.Lock()

    def __new__(cls):
        with cls._lock:
            if cls._instance is None:
                cls._instance = super(BroadcastLogsOverWS, cls).__new__(cls)
                cls._instance.subscribers = set()
                cls._instance.log_buffer = collections.deque(maxlen=500)
        return cls._instance

    async def subscribe(self) -> asyncio.Queue:
        queue = asyncio.Queue()

        for log in list(self.log_buffer):
            # noinspection ALL
            try:
                queue.put_nowait(log)
            except Exception:
                pass

        self.subscribers.add(queue)

        return queue

    async def unsubscribe(self, queue: asyncio.Queue):
        if queue in self.subscribers:
            self.subscribers.remove(queue)

    def broadcast(self, message: str):
        self.log_buffer.append(message)

        for queue in list(self.subscribers):
            # noinspection ALL
            try:
                queue.put_nowait(message)
            except Exception:
                pass


class WSLogHandler(logging.Handler):
    def __init__(self):
        super().__init__()
        self.broadcaster = BroadcastLogsOverWS()

    def emit(self, record):
        # noinspection ALL
        try:
            msg = self.format(record)
            self.broadcaster.broadcast(msg)

        except Exception:
            self.handleError(record)


def get_logger(name: str) -> logging.Logger:
    logger = logging.getLogger(name)
    logger.setLevel(logging.DEBUG if DEVELOPMENT_MODE else logging.INFO)

    if not logger.handlers:
        handler = logging.StreamHandler()

        formatter = logging.Formatter(
            "[%(asctime)s] %(levelname)s - %(name)s - %(message)s"
        )

        formatter.converter = lambda *args: datetime.now(timezone.utc).timetuple()

        handler.setFormatter(formatter)
        logger.addHandler(handler)

        ws_handler = WSLogHandler()
        ws_handler.setFormatter(formatter)
        logger.addHandler(ws_handler)

    logger.propagate = False
    return logger
