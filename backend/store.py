import json
import sqlite3
from collections import defaultdict
from contextlib import contextmanager
from datetime import UTC, date, datetime, time, timedelta
from pathlib import Path
from time import time as timestamp
from typing import Literal
from zoneinfo import ZoneInfo

from .config import CameraConfig, Direction, Source

SCHEMA = """
CREATE TABLE IF NOT EXISTS employees (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    department TEXT NOT NULL,
    created_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS face_samples (
    employee_id TEXT NOT NULL REFERENCES employees(id),
    embedding BLOB NOT NULL
);
CREATE TABLE IF NOT EXISTS attendance_sessions (
    id INTEGER PRIMARY KEY,
    employee_id TEXT NOT NULL REFERENCES employees(id),
    time_in REAL NOT NULL,
    in_source TEXT NOT NULL,
    time_out REAL,
    out_source TEXT,
    CHECK (time_out IS NULL OR time_out >= time_in)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_session
    ON attendance_sessions(employee_id) WHERE time_out IS NULL;
CREATE INDEX IF NOT EXISTS sessions_by_employee
    ON attendance_sessions(employee_id, time_in DESC);
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
"""


def iso(value: float | None) -> str | None:
    return datetime.fromtimestamp(value, UTC).isoformat() if value is not None else None


class Store:
    def __init__(self, folder: Path):
        folder.mkdir(parents=True, exist_ok=True)
        self.path = folder / "attendance.sqlite3"
        with self.connection() as db:
            db.execute("PRAGMA journal_mode = WAL")
            db.executescript(SCHEMA)

    @contextmanager
    def connection(self):
        db = sqlite3.connect(self.path, timeout=5)
        db.row_factory = sqlite3.Row
        try:
            db.execute("PRAGMA foreign_keys = ON")
            with db:
                yield db
        finally:
            db.close()

    def add_employee(self, employee: dict, samples: list[bytes]) -> None:
        with self.connection() as db:
            db.execute(
                "INSERT INTO employees (id, name, department, created_at) VALUES (?, ?, ?, ?)",
                (employee["id"], employee["name"], employee["department"], timestamp()),
            )
            db.executemany(
                "INSERT INTO face_samples (employee_id, embedding) VALUES (?, ?)",
                [(employee["id"], sample) for sample in samples],
            )

    def gallery(self) -> list[sqlite3.Row]:
        with self.connection() as db:
            return db.execute(
                """SELECT e.id, e.name, f.embedding
                   FROM face_samples f JOIN employees e ON e.id = f.employee_id
                   ORDER BY e.id"""
            ).fetchall()

    def record(
        self, employee_id: str, direction: Direction, source: Source, cooldown: int
    ) -> Literal["recorded", "already", "cooldown"]:
        with self.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            now = timestamp()
            current = db.execute(
                "SELECT * FROM attendance_sessions WHERE employee_id = ? ORDER BY id DESC LIMIT 1",
                (employee_id,),
            ).fetchone()
            inside = current is not None and current["time_out"] is None
            if inside == (direction == "in"):
                return "already"
            if current is not None:
                last_event = current["time_in"] if inside else current["time_out"]
                if now - last_event < cooldown:
                    return "cooldown"
            if direction == "in":
                db.execute(
                    "INSERT INTO attendance_sessions (employee_id, time_in, in_source) VALUES (?, ?, ?)",
                    (employee_id, now, source),
                )
            else:
                db.execute(
                    "UPDATE attendance_sessions SET time_out = ?, out_source = ? WHERE id = ?",
                    (now, source, current["id"]),
                )
            return "recorded"

    def dashboard(self, day: date, timezone: ZoneInfo, now: datetime) -> dict:
        start = datetime.combine(day, time.min, timezone).timestamp()
        end = datetime.combine(day + timedelta(days=1), time.min, timezone).timestamp()
        until = min(now.timestamp(), end)
        today = now.astimezone(timezone).date()

        with self.connection() as db:
            db.execute("BEGIN")
            employees = db.execute(
                "SELECT id, name, department FROM employees WHERE created_at < ? ORDER BY name, id",
                (end,),
            ).fetchall()
            sessions = db.execute(
                """SELECT * FROM attendance_sessions
                   WHERE time_in < ? AND (time_out IS NULL OR time_out >= ?)
                   ORDER BY time_in""",
                (end, start),
            ).fetchall()

        by_employee = defaultdict(list)
        for session in sessions:
            by_employee[session["employee_id"]].append(session)

        rows, events = [], []
        for employee in employees:
            entries = by_employee[employee["id"]]
            seconds = 0.0
            for entry in entries:
                seconds += max(0, min(entry["time_out"] or until, until) - max(start, entry["time_in"]))
                for direction, column in (("in", "time_in"), ("out", "time_out")):
                    when = entry[column]
                    if when is not None and start <= when < end:
                        events.append({
                            "id": f'{entry["id"]}-{direction}',
                            "employee_id": employee["id"],
                            "name": employee["name"],
                            "direction": direction,
                            "at": iso(when),
                            "source": entry[f"{direction}_source"],
                        })
            latest_out = entries[-1]["time_out"] if entries else None
            inside = bool(entries) and (latest_out is None or latest_out >= end)
            rows.append({
                **dict(employee),
                "time_in": iso(entries[0]["time_in"]) if entries else None,
                "time_out": iso(latest_out) if latest_out is not None and latest_out < end else None,
                "worked_seconds": int(seconds),
                "status": "in" if inside else "out",
            })
        events.sort(key=lambda event: event["at"], reverse=True)
        return {
            "date": day.isoformat(),
            "today": today.isoformat(),
            "timezone": timezone.key,
            "rows": rows,
            "events": events[:12],
        }

    def camera_config(self, default: CameraConfig) -> CameraConfig:
        stored = self._get_setting("camera")
        if stored is None:
            return default
        values = default.model_dump()
        values.update(json.loads(stored))
        return CameraConfig.model_validate(values)

    def save_camera(self, camera: CameraConfig) -> None:
        values = camera.model_dump(include={"url", "label", "direction"})
        self._save_setting("camera", json.dumps(values))

    def liveness_enabled(self, default: bool) -> bool:
        stored = self._get_setting("liveness_enabled")
        if stored is None:
            return default
        enabled = json.loads(stored)
        if not isinstance(enabled, bool):
            raise ValueError("The saved liveness setting must be true or false.")
        return enabled

    def save_liveness(self, enabled: bool) -> None:
        self._save_setting("liveness_enabled", json.dumps(enabled))

    def _get_setting(self, key: str) -> str | None:
        with self.connection() as db:
            row = db.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
        return row["value"] if row else None

    def _save_setting(self, key: str, value: str) -> None:
        with self.connection() as db:
            db.execute(
                """INSERT INTO settings (key, value) VALUES (?, ?)
                   ON CONFLICT(key) DO UPDATE SET value = excluded.value""",
                (key, value),
            )
