export type Direction = "in" | "out";
export type CameraSource = "demo" | "webcam" | "network";

export type Employee = {
  id: string;
  name: string;
  department: string;
};

export type AttendanceRow = Employee & {
  time_in: string | null;
  time_out: string | null;
  worked_seconds: number;
  status: Direction;
};

export type AttendanceEvent = {
  id: string;
  employee_id: string;
  name: string;
  direction: Direction;
  at: string;
  source: CameraSource;
};

export type Attendance = {
  date: string;
  today: string;
  timezone: string;
  rows: AttendanceRow[];
  events: AttendanceEvent[];
};

export type Face = {
  box: [number, number, number, number];
  employee_id: string | null;
  name: string | null;
  score: number | null;
  confirmed: boolean;
  liveness: "passed" | "rejected" | null;
};

export type Scan = {
  width: number;
  height: number;
  faces: Face[];
  recorded: string[];
  liveness_enabled: boolean;
};

export type CameraInfo = {
  configured: boolean;
  label: string;
  direction: Direction;
  state: "stopped" | "connecting" | "live" | "retrying";
  message: string;
  scan: Scan | null;
  recognition_error: string | null;
};

export type Health = { ready: boolean; scan_interval_ms: number; timezone: string };
export type LivenessInfo = { enabled: boolean; available: boolean };

export const DEFAULT_ZONE = "Asia/Karachi";
export const SOURCE_LABEL = { demo: "Demo feed", webcam: "Laptop camera", network: "Network camera" };

export function localDay(now: number, timeZone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "2-digit", day: "2-digit", timeZone,
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function dayLabel(day: string) {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  }).format(new Date(`${day}T12:00:00Z`));
}

export function timeLabel(when: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone,
  }).format(new Date(when));
}

export function duration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0][0]}${parts.at(-1)?.[0]}`.toUpperCase() : parts[0].slice(0, 2).toUpperCase();
}

const demoPeople = [
  { name: "Maya Rahman", department: "Product", timeIn: "09:04" },
  { name: "Omar Siddiqui", department: "Support", timeIn: "08:55" },
  { name: "Lina Chen", department: "Operations", timeIn: "08:47", timeOut: "16:12" },
  { name: "Imani Brooks", department: "People", timeIn: "09:15" },
  { name: "Noah Williams", department: "Engineering", timeIn: "09:02" },
  { name: "Saad Malik", department: "Engineering", timeIn: "09:11", timeOut: "15:42" },
  { name: "Priya Shah", department: "Design", timeIn: "09:08" },
  { name: "Daniel Park", department: "Operations" },
];

function demoStamp(date: string, clock: string, timeZone: string) {
  const base = Date.parse(`${date}T${clock}:00Z`);
  const formatter = new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    hourCycle: "h23", timeZone,
  });
  const offsetAt = (guess: number) => {
    const parts = Object.fromEntries(formatter.formatToParts(guess).map(({ type, value }) => [type, value]));
    return Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:00Z`) - guess;
  };
  return new Date(base - offsetAt(base - offsetAt(base))).toISOString();
}

export function demoAttendance(date: string, today: string, timezone: string): Attendance {
  const demoNow = demoStamp(date, "16:28", timezone);
  const rows: AttendanceRow[] = demoPeople.map((person, index) => {
    const timeIn = person.timeIn ? demoStamp(date, person.timeIn, timezone) : null;
    const timeOut = person.timeOut ? demoStamp(date, person.timeOut, timezone) : null;
    return {
      id: `SL-${1001 + index}`,
      name: person.name,
      department: person.department,
      time_in: timeIn,
      time_out: timeOut,
      worked_seconds: timeIn ? (Date.parse(timeOut || demoNow) - Date.parse(timeIn)) / 1000 : 0,
      status: timeIn && !timeOut ? "in" : "out",
    };
  });
  const events = rows.flatMap((row) => {
    const events: AttendanceEvent[] = [];
    if (row.time_in) events.push({ id: `${row.id}-in`, employee_id: row.id, name: row.name, direction: "in", at: row.time_in, source: "demo" });
    if (row.time_out) events.push({ id: `${row.id}-out`, employee_id: row.id, name: row.name, direction: "out", at: row.time_out, source: "demo" });
    return events;
  }).sort((a, b) => b.at.localeCompare(a.at));
  return { date, today, timezone, rows, events };
}
