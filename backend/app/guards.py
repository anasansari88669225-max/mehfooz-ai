from collections import OrderedDict, deque
from threading import Lock
from time import monotonic

from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from .media import MAX_REQUEST


class RequestGuard:
    def __init__(self, app: ASGIApp, report_limit: int):
        self.app = app
        self.report_limit = report_limit
        self.visits: OrderedDict[tuple, deque] = OrderedDict()
        self.lock = Lock()

    def allow(self, bucket: tuple, maximum: int) -> bool:
        now = monotonic()
        with self.lock:
            visits = self.visits.setdefault(bucket, deque())
            self.visits.move_to_end(bucket)
            if len(self.visits) > 4096:
                self.visits.popitem(last=False)
            while visits and visits[0] <= now - 60:
                visits.popleft()
            if len(visits) >= maximum:
                return False
            visits.append(now)
            return True

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not scope["path"].startswith("/api/"):
            await self.app(scope, receive, send)
            return

        path = scope["path"]
        method = scope["method"]
        limit = None
        bucket = ""
        report = method == "POST" and path.rstrip("/") == "/api/reports"
        if method == "POST" and path.rstrip("/") == "/api/live-voice":
            limit, bucket = 3, "live-voice"
        elif method == "POST" and path.rstrip("/") == "/api/live-voice/roman-urdu":
            limit, bucket = 20, "roman-urdu"
        elif method == "GET" and path.startswith("/api/confirmation-voice/"):
            limit, bucket = 24, "confirmation-voice"
        elif method == "POST" and path.rstrip("/") == "/api/report-uploads":
            limit, bucket = 5, "upload"
        elif report:
            limit, bucket = self.report_limit, "report"
        elif method == "GET" and path.startswith("/api/track/"):
            limit, bucket = 60, "track"
        elif method == "GET" and path.rstrip("/") == "/api/intelligence":
            limit, bucket = 45, "intelligence"
        if limit is not None:
            peer = (scope.get("client") or ("unknown", 0))[0]
            if not self.allow((bucket, peer), limit):
                await JSONResponse(
                    {"detail": "Too many requests. Wait a minute and try again."},
                    status_code=429,
                    headers={"Retry-After": "60"},
                )(scope, receive, send)
                return

        if method not in ("POST", "PATCH"):
            await self.app(scope, receive, send)
            return

        content_type = next((value for key, value in scope["headers"] if key == b"content-type"), b"")
        multipart = content_type.split(b";", 1)[0].strip().lower() == b"multipart/form-data"
        max_bytes = MAX_REQUEST if report and multipart else 32768
        too_large = JSONResponse({"detail": "Request body is too large."}, status_code=413)
        lengths = [value for key, value in scope["headers"] if key == b"content-length"]
        if lengths:
            try:
                if len(lengths) != 1:
                    raise ValueError
                length = int(lengths[0])
                if length < 0:
                    raise ValueError
                if length > max_bytes:
                    await too_large(scope, receive, send)
                    return
            except ValueError:
                await JSONResponse({"detail": "Invalid Content-Length."}, status_code=400)(scope, receive, send)
                return

        # Bound chunked uploads before handing them to the multipart parser.
        messages = deque()
        consumed = 0
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            consumed += len(message.get("body", b""))
            if consumed > max_bytes:
                await too_large(scope, receive, send)
                return
            messages.append(message)
            if not message.get("more_body", False):
                break

        async def buffered_receive():
            if messages:
                return messages.popleft()
            return await receive()

        await self.app(scope, buffered_receive, send)
