import os
import tomllib
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from pydantic import BaseModel, ConfigDict, Field, field_validator

ROOT = Path(__file__).resolve().parents[1]
Direction = Literal["in", "out"]
Source = Literal["webcam", "network"]


def validate_stream_url(value: str) -> str:
    if not value:
        return value
    try:
        parsed = urlsplit(value)
        valid = (
            parsed.scheme in {"rtsp", "rtsps", "http", "https"}
            and parsed.hostname
            and (parsed.port is None or 0 < parsed.port < 65536)
            and not any(char.isspace() or ord(char) < 32 for char in value)
        )
    except ValueError:
        valid = False
    if not valid:
        raise ValueError("Enter a valid RTSP, RTSPS, HTTP, or HTTPS camera URL.")
    return value


class AttendanceConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")
    timezone: str = "Asia/Karachi"

    @field_validator("timezone")
    @classmethod
    def validate_timezone(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except KeyError as exc:
            raise ValueError("Use an IANA timezone such as Asia/Karachi.") from exc
        return value


class RecognitionConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")
    threads: int = Field(2, ge=1, le=8)
    frame_width: int = Field(640, ge=320, le=1280)
    scan_interval_ms: int = Field(650, ge=250, le=2000)
    confirm_frames: int = Field(3, ge=2, le=6)
    match_threshold: float = Field(0.47, gt=0, le=1)
    match_margin: float = Field(0.05, ge=0, le=1)
    opposite_event_cooldown_seconds: int = Field(5, ge=0, le=300)


class LivenessConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")
    enabled: bool = False
    threshold: float = Field(0.75, ge=0.5, lt=1)


class CameraConfig(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    url: str = Field("", max_length=2048, repr=False)
    label: str = Field("Entrance camera", min_length=1, max_length=48)
    direction: Direction = "in"
    preview_fps: int = Field(10, ge=1, le=24)
    auto_start: bool = False

    _validate_url = field_validator("url")(validate_stream_url)


class Settings(BaseModel):
    model_config = ConfigDict(extra="forbid")
    attendance: AttendanceConfig = Field(default_factory=AttendanceConfig)
    recognition: RecognitionConfig = Field(default_factory=RecognitionConfig)
    liveness: LivenessConfig = Field(default_factory=LivenessConfig)
    camera: CameraConfig = Field(default_factory=CameraConfig)
    data_dir: Path = ROOT / "data"
    models_dir: Path = ROOT / "models"

    @classmethod
    def load(cls) -> "Settings":
        config = Path(os.environ.get("ATTENDANCE_CONFIG", ROOT / "config.toml"))
        with config.open("rb") as file:
            values = tomllib.load(file)
        for field in ("data_dir", "models_dir"):
            key = f"ATTENDANCE_{field.upper()}"
            if key in os.environ:
                values[field] = Path(os.environ[key]).resolve()
        return cls.model_validate(values)
