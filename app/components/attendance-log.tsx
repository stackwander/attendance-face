"use client";

import { ArrowDownLeft, ArrowUpRight, Clock3, DoorOpen, ListChecks, Search, UserRound, UsersRound } from "lucide-react";
import { useState } from "react";
import { duration, SOURCE_LABEL, timeLabel, type Attendance, type Direction } from "../lib/attendance";
import { Avatar, Status } from "./ui";

export function Metrics({ data }: { data?: Attendance }) {
  const rows = data?.rows ?? [];
  const metrics = [
    { label: "Employees", value: String(rows.length), icon: UsersRound, tone: "neutral" },
    { label: "On premises", value: String(rows.filter((row) => row.status === "in").length), icon: UserRound, tone: "teal" },
    { label: "Checked out", value: String(rows.filter((row) => row.status === "out" && row.time_out).length), icon: DoorOpen, tone: "amber" },
    { label: "Total hours", value: duration(rows.reduce((total, row) => total + row.worked_seconds, 0)), icon: Clock3, tone: "blue" },
  ];
  return (
    <dl className="metrics" aria-label="Attendance summary">
      {metrics.map(({ label, value, icon: Icon, tone }) => (
        <div className="metric" key={label}>
          <dt>{label}</dt>
          <dd>{data ? value : "–"}</dd>
          <span className={`metric-icon ${tone}`} aria-hidden="true"><Icon size={18} strokeWidth={1.8} /></span>
        </div>
      ))}
    </dl>
  );
}

export function AttendanceLog({ data, error, demo, onEnroll }: {
  data?: Attendance;
  error?: string;
  demo: boolean;
  onEnroll: () => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | Direction>("all");
  const rows = data?.rows ?? [];
  const term = query.trim().toLocaleLowerCase();
  const visible = rows.filter((row) =>
    (filter === "all" || row.status === filter)
    && `${row.name} ${row.id} ${row.department}`.toLocaleLowerCase().includes(term),
  );

  return (
    <section className="card log-card" id="attendance" aria-labelledby="log-heading">
      <header className="card-heading log-heading">
        <div className="heading-with-icon"><ListChecks size={19} /><h2 id="log-heading">Attendance log</h2></div>
      </header>
      <div className="log-tools">
        <label className="search">
          <Search size={17} aria-hidden="true" />
          <input type="search" aria-label="Search employees" placeholder="Search name or ID…" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <div className="segmented log-filter" role="group" aria-label="Filter by status">
          {(["all", "in", "out"] as const).map((key) => (
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
              {{ all: "All", in: "In", out: "Out" }[key]}
            </button>
          ))}
        </div>
      </div>
      {error && <p className="inline-message inline-error log-error" role="alert">{error}</p>}
      <div className="table-scroll" tabIndex={0} aria-label="Attendance table">
        <table>
          <thead><tr>
            <th scope="col">Employee</th>
            <th scope="col">Employee ID</th>
            <th scope="col">Time in</th>
            <th scope="col">Time out</th>
            <th scope="col">Total hours</th>
            <th scope="col">Status</th>
          </tr></thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.id}>
                <th scope="row">
                  <div className="employee">
                    <Avatar name={row.name} id={row.id} />
                    <span><strong>{row.name}</strong>{row.department && <small>{row.department}</small>}</span>
                  </div>
                </th>
                <td className="mono employee-id">{row.id}</td>
                <td className={row.time_in ? "mono" : "mono faded"}>{row.time_in ? <time dateTime={row.time_in}>{timeLabel(row.time_in, data!.timezone)}</time> : "—"}</td>
                <td className={row.time_out ? "mono" : "mono faded"}>{row.time_out ? <time dateTime={row.time_out}>{timeLabel(row.time_out, data!.timezone)}</time> : "—"}</td>
                <td className="mono hours">{row.time_in ? duration(row.worked_seconds) : "—"}</td>
                <td><Status direction={row.status} /></td>
              </tr>
            ))}
            {!visible.length && (
              <tr><td className="table-empty" colSpan={6}>
                {rows.length ? (
                  <><Search size={25} /><strong>No employees match</strong><span>Try a different search or status.</span></>
                ) : data ? (
                  <><UsersRound size={28} /><strong>No employees for this date</strong>
                    {data.date === data.today && <button type="button" className="button secondary" onClick={onEnroll}>Enroll an employee</button>}</>
                ) : <><Clock3 size={24} /><strong>{error ? "Attendance is unavailable" : "Loading attendance…"}</strong></>}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
      <footer className="card-footer log-footer">
        <span>Showing {visible.length} of {rows.length} employees</span>
        <span>{demo ? "Sample data" : data?.timezone.replaceAll("_", " ")}</span>
      </footer>
    </section>
  );
}

export function RecentActivity({ data }: { data?: Attendance }) {
  const events = data?.events.slice(0, 4) ?? [];
  return (
    <section className="card activity-card" aria-labelledby="activity-heading">
      <header className="card-heading">
        <div className="heading-with-icon"><Clock3 size={18} /><h2 id="activity-heading">Recent activity</h2></div>
      </header>
      {events.length ? (
        <ol className="activity-list">
          {events.map((event) => (
            <li key={event.id}>
              <span className={`event-icon event-${event.direction}`} aria-hidden="true">
                {event.direction === "in" ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
              </span>
              <span className="event-info"><strong>{event.name}</strong>
                <small>{event.direction === "in" ? "Checked in" : "Checked out"} <span aria-hidden="true">·</span> {SOURCE_LABEL[event.source]}</small></span>
              <time className="mono" dateTime={event.at}>{timeLabel(event.at, data!.timezone)}</time>
            </li>
          ))}
        </ol>
      ) : <p className="activity-empty">No scans recorded for this date.</p>}
    </section>
  );
}
