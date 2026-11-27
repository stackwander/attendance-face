"use client";

import {
  Camera, CheckCircle2, CircleAlert, FlaskConical, LayoutDashboard,
  ListChecks, Radio, ScanFace, Settings, UserRoundPlus, X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_ZONE, dayLabel, demoAttendance, localDay, type Attendance, type CameraInfo, type CameraSource,
  type Direction, type Employee, type Health, type LivenessInfo,
} from "../lib/attendance";
import { errorText, request, usePolling, useWebcam } from "../lib/client";
import { AttendanceLog, Metrics, RecentActivity } from "./attendance-log";
import { CameraMonitor } from "./camera-monitor";
import { CameraDialog, EnrollDialog, SettingsDialog } from "./dialogs";
import { Modal } from "./ui";

const SOURCE_KEY = "shiftlens.camera-source";
const sections = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "attendance", label: "Attendance log", icon: ListChecks },
  { id: "camera", label: "Camera monitor", icon: Camera },
];

export function Dashboard({ initialTime }: { initialTime: number }) {
  const [now, setNow] = useState(initialTime);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [source, setSource] = useState<CameraSource>("demo");
  const [direction, setDirection] = useState<Direction>("in");
  const [panel, setPanel] = useState<"enroll" | "camera" | "settings" | null>(null);
  const [section, setSection] = useState("overview");
  const [networkBusy, setNetworkBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const hadWebcam = useRef(false);
  const webcam = useWebcam();
  const demo = source === "demo";

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15000);
    try {
      const saved = localStorage.getItem(SOURCE_KEY);
      if (saved === "webcam" || saved === "network") setSource(saved);
    } catch { /* The demo can also run without browser storage. */ }
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 5500);
    return () => clearTimeout(timer);
  }, [notice]);

  const health = usePolling<Health>("/api/health", 10000);
  const liveness = usePolling<LivenessInfo>("/api/liveness", 3000);
  const timezone = health.data?.timezone ?? DEFAULT_ZONE;
  const today = localDay(now, timezone);
  const day = selectedDay && selectedDay <= today ? selectedDay : today;
  const live = usePolling<Attendance>(demo ? null : `/api/dashboard?date=${day}`, 2500);
  const network = usePolling<CameraInfo>(source === "network" || panel === "camera" ? "/api/camera" : null, 1000);
  const sample = useMemo(() => demoAttendance(day, today, timezone), [day, today, timezone]);
  const data = demo ? sample : live.data;

  function changeSource(next: CameraSource) {
    if (next !== "webcam") webcam.stop();
    setSource(next);
    try { localStorage.setItem(SOURCE_KEY, next); } catch { /* Browser storage is optional. */ }
  }

  function openEnroll() {
    hadWebcam.current = Boolean(webcam.stream) || webcam.starting;
    setPanel("enroll");
  }

  function closeEnroll() {
    if (!hadWebcam.current) webcam.stop();
    setPanel(null);
  }

  function enrolled(employee: Employee) {
    closeEnroll();
    if (source === "demo") changeSource("webcam");
    setSelectedDay(null);
    live.refresh();
    setNotice({ text: `${employee.name} was enrolled.` });
  }

  function savedCamera(camera: CameraInfo) {
    setPanel(null);
    changeSource("network");
    network.update(camera);
    setNotice({ text: `${camera.label} settings saved.` });
  }

  async function toggleNetwork() {
    setNetworkBusy(true);
    try {
      const action = network.data?.state === "stopped" ? "start" : "stop";
      const camera = await request<CameraInfo>(`/api/camera/${action}`, { method: "POST" });
      network.update(camera);
    } catch (error) {
      setNotice({ text: errorText(error), error: true });
    } finally {
      setNetworkBusy(false);
    }
  }

  const refreshAttendance = live.refresh;
  const onRecord = useCallback(() => { refreshAttendance(); }, [refreshAttendance]);
  const engine = health.error ? "Engine offline" : health.data?.ready ? "Local engine ready" : health.data ? "Face models missing" : "Connecting to engine";
  const engineReady = Boolean(health.data?.ready && !health.error);

  return (
    <div className="workspace">
      <aside className="rail" aria-label="Workspace navigation">
        <a href="#overview" className="brand-mark" aria-label="ShiftLens overview" onClick={() => setSection("overview")}><ScanFace size={24} strokeWidth={1.9} /></a>
        <nav className="rail-nav">
          {sections.map(({ id, label, icon: Icon }) => (
            <a key={id} href={`#${id}`} title={label} aria-label={label} aria-current={section === id ? "location" : undefined}
              className={`rail-link ${section === id ? "rail-active" : ""}`} onClick={() => setSection(id)}>
              <Icon size={20} strokeWidth={1.8} />
            </a>
          ))}
        </nav>
        <button type="button" className="rail-link rail-settings" title="Settings" aria-label="Settings" onClick={() => setPanel("settings")}>
          <Settings size={20} strokeWidth={1.8} />
        </button>
      </aside>

      <div className="workspace-main">
        <header className="topbar">
          <div className="brand">
            <span className="brand-mark mobile-mark" aria-hidden="true"><ScanFace size={20} /></span>
            <span>ShiftLens</span>
            <span className="brand-divider" aria-hidden="true" />
            <span className="brand-area">Attendance</span>
          </div>
          <div className="topbar-actions">
            <span className={`engine-state ${engineReady ? "engine-ready" : ""}`} title={engine}><span className="dot" /><span>{engine}</span></span>
            <button type="button" className="icon-button mobile-settings" aria-label="Settings" onClick={() => setPanel("settings")}><Settings size={20} /></button>
            <button type="button" className="button primary enroll-action" onClick={openEnroll}><UserRoundPlus size={17} /><span>Enroll employee</span></button>
          </div>
        </header>

        <main className="content" id="overview">
          <div className="page-heading">
            <div>
              <h1>Attendance overview</h1>
              <p>{dayLabel(day)}</p>
            </div>
            <div className="page-actions">
              <span className={`mode-badge ${demo ? "mode-demo" : "mode-live"}`}>
                {demo ? <FlaskConical size={15} /> : <Radio size={15} />}
                {demo ? "Demo workspace" : "Live workspace"}
              </span>
              <label className="date-control">
                <input type="date" aria-label="Attendance date" min="2000-01-01" max={today} value={day}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (!value || value === today) setSelectedDay(null);
                    else if (value >= "2000-01-01" && value <= today) setSelectedDay(value);
                  }} />
              </label>
            </div>
          </div>
          <Metrics data={data} />

          <div className="dashboard-grid">
            <AttendanceLog data={data} error={demo ? undefined : live.error} demo={demo} onEnroll={openEnroll} />
            <div className="monitor-column">
              <CameraMonitor
                source={source} webcam={webcam} network={network.data} networkBusy={networkBusy}
                liveness={liveness.data}
                paused={panel === "enroll"} direction={direction} interval={health.data?.scan_interval_ms ?? 650}
                onSource={changeSource} onDirection={setDirection} onConfigure={() => setPanel("camera")}
                onNetworkToggle={() => void toggleNetwork()} onRecord={onRecord}
              />
              <RecentActivity data={data} />
            </div>
          </div>
        </main>
      </div>
      {panel === "enroll" && <EnrollDialog webcam={webcam} livenessEnabled={liveness.data?.enabled ?? false}
        onClose={closeEnroll} onSaved={enrolled} />}
      {panel === "settings" && <SettingsDialog liveness={liveness.data} loadError={liveness.error}
        onChanged={liveness.update} onCamera={() => setPanel("camera")} onClose={() => setPanel(null)} />}
      {panel === "camera" && (network.data
        ? <CameraDialog camera={network.data} onClose={() => setPanel(null)} onSaved={savedCamera} />
        : <Modal title="Network camera settings" description={network.error || "Loading camera settings…"} onClose={() => setPanel(null)}>
            {network.error && <footer className="dialog-footer">
              <button className="button secondary" type="button" onClick={network.refresh}>Retry</button>
            </footer>}
          </Modal>)}
      {notice && <div className={`notice ${notice.error ? "notice-error" : ""}`} role={notice.error ? "alert" : "status"}>
        {notice.error ? <CircleAlert size={19} /> : <CheckCircle2 size={19} />}
        <span>{notice.text}</span>
        <button type="button" className="icon-button" aria-label="Dismiss notification" onClick={() => setNotice(null)}><X size={16} /></button>
      </div>}
    </div>
  );
}
