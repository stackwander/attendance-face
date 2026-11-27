from dataclasses import asdict, dataclass
from pathlib import Path
from threading import Lock
from time import monotonic
from typing import Literal

import cv2
import numpy as np

from .config import Direction, LivenessConfig, RecognitionConfig, Source
from .store import Store

DETECTOR = "face_detection_yunet_2023mar.onnx"
RECOGNIZER = "face_recognition_sface_2021dec.onnx"
LIVENESS_MODEL = "minifasnet_v2.onnx"
MAX_FRAME_BYTES = 1_200_000


class FaceError(ValueError):
    pass


class ModelsUnavailable(RuntimeError):
    pass


@dataclass(frozen=True)
class Face:
    box: tuple[float, float, float, float]
    employee_id: str | None = None
    name: str | None = None
    score: float | None = None
    liveness: Literal["passed", "rejected"] | None = None


def decode_jpeg(data: bytes) -> np.ndarray:
    if not 0 < len(data) <= MAX_FRAME_BYTES or not data.startswith(b"\xff\xd8"):
        raise FaceError("Send a JPEG frame under 1.2 MB.")
    try:
        frame = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
    except cv2.error as exc:
        raise FaceError("The JPEG frame could not be read.") from exc
    if frame is None:
        raise FaceError("The JPEG frame could not be read.")
    return frame


def resize_width(frame: np.ndarray, limit: int) -> np.ndarray:
    height, width = frame.shape[:2]
    if width <= limit:
        return frame
    return cv2.resize(frame, (limit, max(1, round(height * limit / width))), interpolation=cv2.INTER_AREA)


class LivenessModel:
    def __init__(self, path: Path, threshold: float):
        self.path = path
        self.threshold = threshold
        self.network: cv2.dnn.Net | None = None

    @property
    def available(self) -> bool:
        return self.network is not None or self.path.is_file()

    @staticmethod
    def _predict(network: cv2.dnn.Net, blob: np.ndarray) -> np.ndarray:
        network.setInput(blob)
        output = network.forward()
        if output.shape != (1, 3) or not np.isfinite(output).all():
            raise ModelsUnavailable("The liveness model returned an invalid result. Verify the model with the setup script.")
        return output[0]

    def prepare(self) -> cv2.dnn.Net:
        if self.network is None:
            if not self.path.is_file():
                raise ModelsUnavailable("The liveness model is missing. Run the setup script to download it.")
            try:
                network = cv2.dnn.readNetFromONNX(str(self.path))
                self._predict(network, np.zeros((1, 3, 80, 80), dtype=np.float32))
            except cv2.error as exc:
                raise ModelsUnavailable("The liveness model could not load. Run the setup script again.") from exc
            self.network = network
        return self.network

    def passes(self, frame: np.ndarray, box: tuple[float, float, float, float]) -> bool:
        x, y, width, height = box
        image_height, image_width = frame.shape[:2]
        if min(width, height) <= 0 or x < 0 or y < 0 or x + width > image_width or y + height > image_height:
            return False

        # Match Minivision's 2.7x face crop, shifted to fit at the frame edges.
        scale = min(2.7, (image_width - 1) / width, (image_height - 1) / height)
        crop_width, crop_height = width * scale, height * scale
        left = max(0, min(x + (width - crop_width) / 2, image_width - 1 - crop_width))
        top = max(0, min(y + (height - crop_height) / 2, image_height - 1 - crop_height))
        patch = frame[int(top):int(top + crop_height) + 1, int(left):int(left + crop_width) + 1]
        # Minivision's NumPy transform keeps BGR values in the 0–255 range.
        blob = cv2.dnn.blobFromImage(patch, size=(80, 80))
        try:
            logits = self._predict(self.prepare(), blob)
        except cv2.error as exc:
            raise ModelsUnavailable("The liveness model could not process the frame.") from exc
        weights = np.exp(logits - logits.max())
        # The upstream checkpoint and validated export use class index 1 for live.
        return float(weights[1] / weights.sum()) >= self.threshold


class FaceEngine:
    def __init__(self, folder: Path, config: RecognitionConfig, liveness: LivenessConfig, store: Store):
        self.folder = folder
        self.config = config
        self.store = store
        self.lock = Lock()
        self.liveness = LivenessModel(folder / LIVENESS_MODEL, liveness.threshold)
        self.liveness_enabled = store.liveness_enabled(liveness.enabled)
        self.detector = None
        self.recognizer = None
        self.people: list[tuple[str, str]] = []
        self.vectors: np.ndarray | None = None
        cv2.setNumThreads(config.threads)

    @property
    def available(self) -> bool:
        return all((self.folder / model).is_file() for model in (DETECTOR, RECOGNIZER))

    def liveness_status(self) -> dict[str, bool]:
        with self.lock:
            return {"enabled": self.liveness_enabled, "available": self.liveness.available}

    def set_liveness(self, enabled: bool) -> bool:
        with self.lock:
            if enabled:
                self.liveness.prepare()
            self.store.save_liveness(enabled)
            changed = self.liveness_enabled != enabled
            self.liveness_enabled = enabled
            return changed

    def _load(self) -> None:
        if self.liveness_enabled:
            self.liveness.prepare()
        if self.detector is None:
            if not self.available:
                raise ModelsUnavailable("Face models are missing. Run the setup script to download them.")
            try:
                detector = cv2.FaceDetectorYN.create(
                    str(self.folder / DETECTOR), "", (320, 320), 0.78, 0.3, 300
                )
                recognizer = cv2.FaceRecognizerSF.create(str(self.folder / RECOGNIZER), "")
            except cv2.error as exc:
                raise ModelsUnavailable("The face models could not load. Run the setup script again.") from exc
            self.detector, self.recognizer = detector, recognizer

        if self.vectors is None:
            known = self.store.gallery()
            self.people = [(row["id"], row["name"]) for row in known]
            self.vectors = np.vstack([np.frombuffer(row["embedding"], dtype="<f4") for row in known]) if known else np.empty((0, 128), dtype=np.float32)

    def _detect(self, frame: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        image = resize_width(frame, self.config.frame_width)
        height, width = image.shape[:2]
        if min(height, width) < 64:
            raise FaceError("The frame is too small for face detection.")
        self.detector.setInputSize((width, height))
        _, faces = self.detector.detect(image)
        return image, faces if faces is not None else np.empty((0, 15), dtype=np.float32)

    def _passes_liveness(self, frame: np.ndarray, image: np.ndarray, face: np.ndarray) -> bool:
        image_height, image_width = image.shape[:2]
        height, width = frame.shape[:2]
        x, y, face_width, face_height = map(float, face[:4])
        return self.liveness.passes(frame, (
            x * width / image_width, y * height / image_height,
            face_width * width / image_width, face_height * height / image_height,
        ))

    def _feature(self, image: np.ndarray, face: np.ndarray, *, check_quality: bool = False) -> np.ndarray:
        aligned = self.recognizer.alignCrop(image, face)
        if check_quality:
            grey = cv2.cvtColor(aligned, cv2.COLOR_BGR2GRAY)
            if float(cv2.Laplacian(grey, cv2.CV_64F).var()) < 30:
                raise FaceError("This sample looks blurry. Hold still and try again.")
        vector = self.recognizer.feature(aligned).reshape(-1)
        norm = float(np.linalg.norm(vector))
        if not np.isfinite(norm) or norm <= 0:
            raise FaceError("A face template could not be created from this frame.")
        return (vector / norm).astype("<f4")

    def _sample(self, frame: np.ndarray) -> np.ndarray:
        image, faces = self._detect(frame)
        if len(faces) != 1:
            raise FaceError("Position exactly one face in the frame.")
        x, y, width, height = faces[0][:4]
        if min(width, height) < 70:
            raise FaceError("Move closer so your whole face is clearly visible.")
        image_height, image_width = image.shape[:2]
        if x < 0 or y < 0 or x + width > image_width or y + height > image_height:
            raise FaceError("Center your face so it fits fully in the frame.")
        if self.liveness_enabled and not self._passes_liveness(frame, image, faces[0]):
            raise FaceError("Liveness not confirmed. Face the camera in even lighting and retake the sample.")
        return self._feature(image, faces[0], check_quality=True)

    def validate_sample(self, data: bytes) -> None:
        frame = decode_jpeg(data)
        with self.lock:
            self._load()
            self._sample(frame)

    def enroll(self, employee: dict, samples: list[bytes]) -> None:
        frames = [decode_jpeg(sample) for sample in samples]
        with self.lock:
            self._load()
            vectors = [self._sample(frame) for frame in frames]
            for index, vector in enumerate(vectors):
                if any(float(prior @ vector) < 0.42 for prior in vectors[:index]):
                    raise FaceError("The samples look like different people. Retake all three samples.")
                if len(self.people) and float((self.vectors @ vector).max()) >= 0.58:
                    raise FaceError("This face appears to be enrolled already.")
            self.store.add_employee(employee, [vector.tobytes() for vector in vectors])
            self.vectors = None

    def scan(self, frame: np.ndarray) -> list[Face]:
        with self.lock:
            self._load()
            image, faces = self._detect(frame)
            height, width = image.shape[:2]
            observations = []
            for detected in faces[:8]:
                x, y, face_width, face_height = detected[:4]
                left, top = max(0, x / width), max(0, y / height)
                right, bottom = min(1, (x + face_width) / width), min(1, (y + face_height) / height)
                box = tuple(round(float(value), 4) for value in (left, top, right - left, bottom - top))
                if min(face_width, face_height) < 58:
                    observations.append(Face(box))
                    continue
                liveness = None
                if self.liveness_enabled:
                    if not self._passes_liveness(frame, image, detected):
                        observations.append(Face(box, liveness="rejected"))
                        continue
                    liveness = "passed"
                if not self.people:
                    observations.append(Face(box, liveness=liveness))
                    continue
                vector = self._feature(image, detected)
                scores = self.vectors @ vector
                best = int(scores.argmax())
                employee_id, name = self.people[best]
                score = float(scores[best])
                competitor = max(
                    (float(scores[index]) for index, person in enumerate(self.people) if person[0] != employee_id),
                    default=-1.0,
                )
                if score >= self.config.match_threshold and score - competitor >= self.config.match_margin:
                    observations.append(Face(box, employee_id, name, round(score, 3), liveness))
                else:
                    observations.append(Face(box, liveness=liveness))
            return observations


@dataclass
class Track:
    count: int
    complete: bool = False


class AttendanceScanner:
    def __init__(self, engine: FaceEngine, store: Store, config: RecognitionConfig):
        self.engine = engine
        self.store = store
        self.config = config
        self.lock = Lock()
        self.tracks: dict[tuple[Source, str], tuple[float, Direction, dict[str, Track]]] = {}

    def reset(self, source: Source, session: str) -> None:
        with self.lock:
            self.tracks.pop((source, session), None)

    def set_liveness(self, enabled: bool) -> dict[str, bool]:
        with self.lock:
            if self.engine.set_liveness(enabled):
                self.tracks.clear()
            return self.engine.liveness_status()

    def scan(self, frame: np.ndarray, source: Source, session: str, direction: Direction) -> dict:
        key = (source, session)
        with self.lock:
            try:
                faces = self.engine.scan(frame)
            except (FaceError, ModelsUnavailable, cv2.error):
                self.tracks.pop(key, None)
                raise
            liveness_enabled = self.engine.liveness_enabled
            eligible = [
                face.employee_id if not liveness_enabled or face.liveness == "passed" else None
                for face in faces
            ]
            matched = {employee_id for employee_id in eligible if employee_id is not None}
            recorded = []
            now = monotonic()
            self.tracks = {key: track for key, track in self.tracks.items() if now - track[0] < 30}
            if len(self.tracks) >= 128 and key not in self.tracks:
                self.tracks.pop(next(iter(self.tracks)))
            updated_at, last_direction, previous = self.tracks.get(key, (0.0, direction, {}))
            max_gap = max(2.5, self.config.scan_interval_ms / 1000 * 3)
            if direction != last_direction or now - updated_at > max_gap:
                previous = {}
            current = {}
            for employee_id in matched:
                track = previous.get(employee_id, Track(0))
                track.count = min(track.count + 1, self.config.confirm_frames)
                if track.count == self.config.confirm_frames and not track.complete:
                    result = self.store.record(employee_id, direction, source, self.config.opposite_event_cooldown_seconds)
                    track.complete = result != "cooldown"
                    if result == "recorded":
                        recorded.append(employee_id)
                current[employee_id] = track
            self.tracks[key] = (now, direction, current)
            observations = []
            for face, employee_id in zip(faces, eligible):
                observation = asdict(face)
                track = current.get(employee_id)
                observation["confirmed"] = bool(track and track.count == self.config.confirm_frames)
                observations.append(observation)
        height, width = frame.shape[:2]
        return {
            "width": width, "height": height, "faces": observations, "recorded": recorded,
            "liveness_enabled": liveness_enabled,
        }
