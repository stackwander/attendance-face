import asyncio
import sqlite3
from base64 import b64decode
from binascii import Error as Base64Error
from contextlib import asynccontextmanager
from datetime import UTC, date, datetime
from threading import Lock
from typing import Annotated
from urllib.parse import urlsplit
from uuid import UUID
from zoneinfo import ZoneInfo

import cv2
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, ConfigDict, Field, StrictBool, ValidationError
from starlette.concurrency import run_in_threadpool
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .camera import NetworkCamera
from .config import CameraConfig, Direction, Settings
from .store import Store
from .vision import AttendanceScanner, FaceEngine, FaceError, MAX_FRAME_BYTES, ModelsUnavailable, decode_jpeg

CAMERA_INTERVAL = 0.08
LOCAL_HOSTS = {"127.0.0.1", "localhost", "::1"}
ENCODED_FRAME_LIMIT = 4 * ((MAX_FRAME_BYTES + 2) // 3)


class Enrollment(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    id: str = Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$")
    name: str = Field(min_length=2, max_length=80)
    department: str = Field("", max_length=48)
    samples: list[Annotated[str, Field(max_length=ENCODED_FRAME_LIMIT)]] = Field(min_length=3, max_length=3)


class CameraUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    url: str = Field("", max_length=2048)
    label: str = Field(min_length=1, max_length=48)
    direction: Direction


class LivenessUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    enabled: StrictBool


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = Settings.load()
    store = Store(settings.data_dir)
    engine = FaceEngine(settings.models_dir, settings.recognition, settings.liveness, store)
    scanner = AttendanceScanner(engine, store, settings.recognition)
    camera = NetworkCamera(scanner, settings.recognition)
    app.state.settings = settings
    app.state.store = store
    app.state.engine = engine
    app.state.scanner = scanner
    app.state.camera = camera
    app.state.camera_changes = Lock()
    app.state.timezone = ZoneInfo(settings.attendance.timezone)
    initial = store.camera_config(settings.camera)
    if initial.url and initial.auto_start:
        camera.start(initial)
    try:
        yield
    finally:
        await run_in_threadpool(camera.stop)


app = FastAPI(title="ShiftLens local API", lifespan=lifespan, docs_url="/api/docs", openapi_url="/api/openapi.json")
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])


@app.middleware("http")
async def local_requests(request: Request, call_next):
    origin = request.headers.get("origin")
    if origin:
        try:
            parsed = urlsplit(origin)
            trusted_origin = parsed.scheme in {"http", "https"} and parsed.hostname in LOCAL_HOSTS
        except ValueError:
            trusted_origin = False
        if not trusted_origin:
            return JSONResponse({"detail": "This API is available on this device only."}, status_code=403)
    if request.headers.get("sec-fetch-site") == "cross-site":
        return JSONResponse({"detail": "This API is available on this device only."}, status_code=403)
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["Cross-Origin-Resource-Policy"] = "same-origin"
    return response


@app.exception_handler(ModelsUnavailable)
async def missing_models(_: Request, exc: ModelsUnavailable):
    return JSONResponse({"detail": str(exc)}, status_code=503)


@app.exception_handler(FaceError)
async def invalid_face(_: Request, exc: FaceError):
    return JSONResponse({"detail": str(exc)}, status_code=422)


@app.exception_handler(RequestValidationError)
async def invalid_request(_: Request, exc: RequestValidationError):
    return JSONResponse({"detail": exc.errors()[0]["msg"]}, status_code=422)


@app.exception_handler(cv2.error)
async def frame_processing_error(_: Request, __: cv2.error):
    return JSONResponse({"detail": "Could not analyze the camera frame."}, status_code=422)


async def read_limited(request: Request, limit: int) -> bytes:
    content = bytearray()
    async for chunk in request.stream():
        if len(content) + len(chunk) > limit:
            raise HTTPException(413, "The capture is too large. Try taking it again.")
        content.extend(chunk)
    return bytes(content)


async def read_jpeg(request: Request) -> bytes:
    if request.headers.get("content-type", "").partition(";")[0].strip().lower() != "image/jpeg":
        raise HTTPException(415, "Send a JPEG image from the camera.")
    return await read_limited(request, MAX_FRAME_BYTES)


def configured_camera() -> CameraConfig:
    return app.state.store.camera_config(app.state.settings.camera)


def camera_info() -> dict:
    config = configured_camera()
    preview = app.state.camera.preview()
    return {
        "configured": bool(config.url),
        "label": config.label,
        "direction": config.direction,
        "state": preview.state,
        "message": preview.message,
        "scan": preview.scan,
        "recognition_error": preview.recognition_error,
    }


@app.get("/api/health")
def health():
    return {
        "ready": app.state.engine.available,
        "scan_interval_ms": app.state.settings.recognition.scan_interval_ms,
        "timezone": app.state.timezone.key,
    }


@app.get("/api/liveness")
def liveness_status():
    return app.state.engine.liveness_status()


@app.put("/api/liveness")
def update_liveness(update: LivenessUpdate):
    return app.state.scanner.set_liveness(update.enabled)


@app.get("/api/dashboard")
def dashboard(day: Annotated[date | None, Query(alias="date")] = None):
    now = datetime.now(UTC)
    today = now.astimezone(app.state.timezone).date()
    if day and (day > today or day.year < 2000):
        raise HTTPException(422, "Choose a date from 2000 through today.")
    return app.state.store.dashboard(day or today, app.state.timezone, now)


@app.post("/api/enrollment/sample")
async def enrollment_sample(request: Request):
    data = await read_jpeg(request)
    await run_in_threadpool(app.state.engine.validate_sample, data)
    return {"accepted": True}


@app.post("/api/employees", status_code=201)
async def enroll(request: Request):
    data = await read_limited(request, 3 * ENCODED_FRAME_LIMIT + 4096)
    try:
        enrollment = Enrollment.model_validate_json(data)
    except ValidationError as exc:
        error = exc.errors(include_input=False)[0]
        if error["loc"] and error["loc"][0] == "id":
            raise HTTPException(422, "Use 1–24 letters, digits, hyphens, or underscores for Employee ID.") from exc
        raise HTTPException(422, f"Check the employee details and all three samples. {error['msg']}") from exc
    try:
        samples = [b64decode(sample, validate=True) for sample in enrollment.samples]
    except Base64Error as exc:
        raise HTTPException(422, "A camera sample could not be read. Retake it and try again.") from exc
    employee = enrollment.model_dump(exclude={"samples"})
    employee["id"] = employee["id"].upper()
    try:
        await run_in_threadpool(app.state.engine.enroll, employee, samples)
    except sqlite3.IntegrityError as exc:
        raise HTTPException(409, "This Employee ID already exists.") from exc
    return employee


@app.post("/api/scan")
async def scan(request: Request, session: UUID, direction: Direction):
    data = await read_jpeg(request)

    def analyze():
        return app.state.scanner.scan(decode_jpeg(data), "webcam", session.hex, direction)

    return await run_in_threadpool(analyze)


@app.get("/api/camera")
def camera_status():
    return camera_info()


@app.put("/api/camera")
def update_camera(update: CameraUpdate):
    with app.state.camera_changes:
        current = configured_camera()
        try:
            config = CameraConfig.model_validate({
                **current.model_dump(), **update.model_dump(exclude={"url"}), "url": update.url or current.url,
            })
            if not config.url:
                raise ValueError("Enter a network camera URL.")
        except ValueError as exc:
            raise HTTPException(422, "Enter a valid RTSP, RTSPS, HTTP, or HTTPS stream URL.") from exc
        camera = app.state.camera
        running = camera.preview().state != "stopped"
        if config != current and running:
            try:
                camera.stop()
            except RuntimeError as exc:
                raise HTTPException(409, str(exc)) from exc
        app.state.store.save_camera(config)
        if config != current and running:
            camera.start(config)
        return camera_info()


@app.post("/api/camera/start")
def start_camera():
    with app.state.camera_changes:
        try:
            app.state.camera.start(configured_camera())
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
        except RuntimeError as exc:
            raise HTTPException(409, str(exc)) from exc
        return camera_info()


@app.post("/api/camera/stop")
def stop_camera():
    with app.state.camera_changes:
        try:
            app.state.camera.stop()
        except RuntimeError as exc:
            raise HTTPException(409, str(exc)) from exc
        return camera_info()


@app.get("/api/camera/stream")
async def camera_stream():
    camera = app.state.camera
    if camera.preview().state == "stopped":
        raise HTTPException(409, "Start the network camera first.")

    async def frames():
        sequence = -1
        while True:
            preview = camera.preview()
            if preview.state == "stopped":
                break
            if preview.jpeg is not None and preview.sequence != sequence:
                jpeg = preview.jpeg
                sequence = preview.sequence
                yield b"--frame\r\nContent-Type: image/jpeg\r\nContent-Length: " + str(len(jpeg)).encode() + b"\r\n\r\n" + jpeg + b"\r\n"
            await asyncio.sleep(CAMERA_INTERVAL)

    return StreamingResponse(frames(), media_type="multipart/x-mixed-replace; boundary=frame")
