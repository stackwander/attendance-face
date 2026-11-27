"use client";

import { Camera, Check, Eye, EyeOff, ScanFace, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { captureFrame, errorText, jpegDataUrl, request, useVideo, type Webcam } from "../lib/client";
import type { CameraInfo, Direction, Employee, LivenessInfo } from "../lib/attendance";
import { DirectionControl, Modal } from "./ui";

const poses = ["Face forward", "Turn slightly left", "Turn slightly right"];

export function EnrollDialog({ webcam, livenessEnabled, onClose, onSaved }: {
  webcam: Webcam; livenessEnabled: boolean; onClose: () => void; onSaved: (employee: Employee) => void;
}) {
  const [samples, setSamples] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [capturing, setCapturing] = useState(false);
  const [saving, setSaving] = useState(false);
  const video = useVideo(webcam.stream);
  const busy = capturing || saving;

  async function capture() {
    setError("");
    setCapturing(true);
    try {
      const frame = await captureFrame(video.current);
      if (!frame) throw new Error("Wait for the camera preview, then capture again.");
      await request("/api/enrollment/sample", { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: frame });
      const sample = await jpegDataUrl(frame);
      setSamples((previous) => [...previous, sample]);
    } catch (error) {
      setError(errorText(error));
    } finally {
      setCapturing(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (samples.length !== poses.length || busy) return;
    setSaving(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      const employee = await request<Employee>("/api/employees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: form.get("id"), name: form.get("name"), department: form.get("department"),
          samples: samples.map((sample) => sample.slice(sample.indexOf(",") + 1)),
        }),
      });
      onSaved(employee);
    } catch (error) {
      setError(errorText(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title="Enroll employee" description="Add employee details and capture three face samples with the laptop camera."
      onClose={onClose} busy={busy} wide>
      <form onSubmit={submit}>
        <div className="enroll-grid">
          <section className="form-fields" aria-labelledby="employee-details">
            <h3 id="employee-details">Employee details</h3>
            <label>Full name <input name="name" autoFocus required minLength={2} maxLength={80} autoComplete="off" placeholder="e.g. Maya Rahman" /></label>
            <label>Employee ID <input name="id" required maxLength={24} pattern="[A-Za-z0-9][A-Za-z0-9_\-]{0,23}" autoComplete="off" placeholder="e.g. EMP-104" /></label>
            <label>Department <span className="optional">(optional)</span><input name="department" maxLength={48} autoComplete="off" placeholder="e.g. Operations" /></label>
            <p className="form-note">The face templates are stored on this device. Capture samples with the employee’s permission.</p>
            {livenessEnabled && <p className="liveness-label liveness-on"><ShieldCheck size={15} />Liveness required for each sample</p>}
          </section>
          <section className="enroll-camera" aria-labelledby="face-samples">
            <div className="section-title"><h3 id="face-samples">Face samples</h3><span className="mono">{samples.length} / {poses.length}</span></div>
            <div className="enroll-preview">
              <video ref={video} autoPlay muted playsInline aria-label="Enrollment camera preview" hidden={!webcam.stream} />
              {webcam.stream ? <div className="portrait-guide" aria-hidden="true" /> : (
                <div className="camera-empty"><ScanFace size={28} /><span>Laptop camera is off</span></div>
              )}
            </div>
            <div className="capture-row">
              <span>{samples.length < poses.length ? poses[samples.length] : "Samples captured"}</span>
              {webcam.stream ? (
                <button type="button" className="button secondary compact" onClick={() => void capture()} disabled={busy || samples.length === poses.length}>
                  <Camera size={16} />{capturing ? "Checking…" : "Capture sample"}
                </button>
              ) : (
                <button type="button" className="button secondary compact" onClick={() => void webcam.start()} disabled={webcam.starting || busy}>
                  <Camera size={16} />{webcam.starting ? "Starting…" : "Start camera"}
                </button>
              )}
            </div>
            <ol className="sample-strip" aria-label="Captured face samples">
              {poses.map((pose, index) => (
                <li key={pose}>
                  {samples[index] ? <><img src={samples[index]} alt={`Sample ${index + 1} · ${pose}`} /><span className="sample-check"><Check size={13} /></span></>
                    : <ScanFace size={19} aria-hidden="true" />}
                </li>
              ))}
            </ol>
            {samples.length > 0 && <button type="button" className="text-button" disabled={busy} onClick={() => { setSamples([]); setError(""); }}>Retake samples</button>}
          </section>
        </div>
        {(error || webcam.error) && <p className="inline-message inline-error dialog-message" role="alert">{error || webcam.error}</p>}
        <footer className="dialog-footer">
          <button type="button" className="button secondary" disabled={busy} onClick={onClose}>Cancel</button>
          <button type="submit" className="button primary" disabled={busy || samples.length !== poses.length}>{saving ? "Enrolling…" : "Save employee"}</button>
        </footer>
      </form>
    </Modal>
  );
}

export function SettingsDialog({ liveness, loadError, onChanged, onCamera, onClose }: {
  liveness?: LivenessInfo;
  loadError?: string;
  onChanged: (info: LivenessInfo) => void;
  onCamera: () => void;
  onClose: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const enabled = liveness?.enabled ?? false;

  async function toggle() {
    setSaving(true);
    setError("");
    try {
      const updated = await request<LivenessInfo>("/api/liveness", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !enabled }),
      });
      onChanged(updated);
    } catch (error) {
      setError(errorText(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title="Settings" description="Manage recognition and camera setup." onClose={onClose} busy={saving}>
      <div className="settings-list">
        <div className="setting-row">
          <span className="setting-icon" aria-hidden="true"><ShieldCheck size={19} /></span>
          <div className="setting-copy">
            <h3 id="liveness-setting">Face liveness check</h3>
            <p id="liveness-description">Require a live face for enrollment and attendance on both cameras.</p>
          </div>
          <div className="setting-control">
            <button type="button" role="switch" className="setting-switch" aria-checked={enabled}
              aria-labelledby="liveness-setting" aria-describedby="liveness-description"
              disabled={saving || !liveness || Boolean(loadError) || (!enabled && !liveness.available)}
              onClick={() => void toggle()}>
              <span />
            </button>
            <span aria-hidden="true">{saving ? "Saving…" : liveness ? enabled ? "On" : "Off" : "…"}</span>
          </div>
        </div>
        {liveness && !liveness.available && <p className="inline-message inline-error" role="alert">
          Run the setup script to install the MiniFASNetV2 liveness model.
        </p>}
        {(error || loadError) && <p className="inline-message inline-error" role="alert">{error || loadError}</p>}
        <div className="setting-row">
          <span className="setting-icon" aria-hidden="true"><Camera size={19} /></span>
          <div className="setting-copy"><h3>Network camera</h3><p>Stream URL and attendance direction.</p></div>
          <button type="button" className="button secondary compact" disabled={saving} onClick={onCamera}>Configure</button>
        </div>
      </div>
      <footer className="dialog-footer">
        <button type="button" className="button secondary" disabled={saving} onClick={onClose}>Done</button>
      </footer>
    </Modal>
  );
}

export function CameraDialog({ camera, onClose, onSaved }: {
  camera: CameraInfo; onClose: () => void; onSaved: (camera: CameraInfo) => void;
}) {
  const [direction, setDirection] = useState<Direction>(camera.direction);
  const [reveal, setReveal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      const updated = await request<CameraInfo>("/api/camera", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: form.get("label"), url: form.get("url"), direction }),
      });
      onSaved(updated);
    } catch (error) {
      setError(errorText(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title="Network camera settings" description="Connect an RTSP or HTTP video stream and choose how it records attendance."
      onClose={onClose} busy={saving}>
      <form onSubmit={submit}>
        <div className="form-fields camera-form">
          <label>Camera name <input name="label" defaultValue={camera.label} required maxLength={48} /></label>
          <label htmlFor="stream-url">Stream URL</label>
          <div className="password-field">
            <input id="stream-url" name="url" type={reveal ? "text" : "password"} autoComplete="off" spellCheck={false} maxLength={2048}
              required={!camera.configured} placeholder={camera.configured ? "Keep saved stream URL" : "rtsp://192.168.1.20:554/stream"} />
            <button className="icon-button" type="button" aria-label={reveal ? "Hide stream URL" : "Show stream URL"} onClick={() => setReveal(!reveal)}>
              {reveal ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          <fieldset>
            <legend>Scan direction</legend>
            <DirectionControl direction={direction} onChange={setDirection} />
          </fieldset>
        </div>
        {error && <p className="inline-message inline-error dialog-message" role="alert">{error}</p>}
        <footer className="dialog-footer">
          <button type="button" className="button secondary" disabled={saving} onClick={onClose}>Cancel</button>
          <button type="submit" className="button primary" disabled={saving}>{saving ? "Saving…" : "Save camera"}</button>
        </footer>
      </form>
    </Modal>
  );
}
