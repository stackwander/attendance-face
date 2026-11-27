from dataclasses import dataclass, replace
from threading import Event, Lock, Thread
from time import monotonic
from typing import Literal
from uuid import uuid4

import cv2

from .config import CameraConfig, RecognitionConfig
from .vision import AttendanceScanner, FaceError, ModelsUnavailable, resize_width

CameraState = Literal["stopped", "connecting", "live", "retrying"]


@dataclass(frozen=True)
class Preview:
    state: CameraState = "stopped"
    message: str = "Camera is stopped."
    jpeg: bytes | None = None
    sequence: int = 0
    scan: dict | None = None
    recognition_error: str | None = None


class NetworkCamera:
    def __init__(self, scanner: AttendanceScanner, config: RecognitionConfig):
        self.scanner = scanner
        self.interval = config.scan_interval_ms / 1000
        self._control = Lock()
        self._lock = Lock()
        self._preview = Preview()
        self._thread: Thread | None = None
        self._cancel: Event | None = None
        self._active: CameraConfig | None = None

    def preview(self) -> Preview:
        with self._lock:
            return self._preview

    def _update(self, **changes) -> None:
        with self._lock:
            self._preview = replace(self._preview, **changes)

    def start(self, config: CameraConfig) -> None:
        if not config.url:
            raise ValueError("Save a network camera URL first.")
        with self._control:
            if self._thread and self._thread.is_alive() and self._active == config and not self._cancel.is_set():
                return
            self._stop()
            self._cancel = Event()
            self._active = config
            self._update(state="connecting", message="Connecting to the network camera…")
            self._thread = Thread(target=self._run, args=(config, self._cancel), name="network-camera", daemon=True)
            self._thread.start()

    def stop(self) -> None:
        with self._control:
            self._stop()

    def _stop(self) -> None:
        if self._thread and self._thread.is_alive():
            self._cancel.set()
            self._thread.join(timeout=7)
            if self._thread.is_alive():
                raise RuntimeError("The previous connection is closing. Try again in a moment.")
        self._active = None
        self._update(state="stopped", message="Camera is stopped.", jpeg=None, scan=None, recognition_error=None)

    def _run(self, camera: CameraConfig, cancel: Event) -> None:
        while not cancel.is_set():
            session = uuid4().hex
            capture = cv2.VideoCapture()
            try:
                opened = capture.open(camera.url, cv2.CAP_FFMPEG, [
                    cv2.CAP_PROP_OPEN_TIMEOUT_MSEC, 3500,
                    cv2.CAP_PROP_READ_TIMEOUT_MSEC, 3000,
                ])
                if opened:
                    self._read(capture, camera, cancel, session)
            except cv2.error:
                pass
            finally:
                capture.release()
                self.scanner.reset("network", session)
            if cancel.is_set():
                break
            self._update(
                state="retrying", jpeg=None, scan=None, recognition_error=None,
                message="No frames received. Check the camera URL and network. Retrying…",
            )
            cancel.wait(2.5)
        self._update(state="stopped", message="Camera is stopped.", jpeg=None, scan=None, recognition_error=None)

    def _read(self, capture: cv2.VideoCapture, camera: CameraConfig, cancel: Event, session: str) -> None:
        next_scan = next_preview = 0.0
        sequence = self.preview().sequence
        while not cancel.is_set():
            ok, frame = capture.read()
            if not ok or cancel.is_set():
                break
            now = monotonic()
            if now >= next_preview:
                preview = resize_width(frame, 960)
                encoded, data = cv2.imencode(".jpg", preview, [cv2.IMWRITE_JPEG_QUALITY, 78])
                if encoded:
                    sequence += 1
                    self._update(state="live", message="Camera connected.", jpeg=data.tobytes(), sequence=sequence)
                next_preview = now + 1 / camera.preview_fps
            if now >= next_scan and not cancel.is_set():
                try:
                    scan = self.scanner.scan(frame, "network", session, camera.direction)
                    self._update(scan=scan, recognition_error=None)
                except (FaceError, ModelsUnavailable, cv2.error) as exc:
                    message = str(exc) if isinstance(exc, ModelsUnavailable) else "Could not analyze this camera frame."
                    self._update(scan=None, recognition_error=message)
                next_scan = now + self.interval
