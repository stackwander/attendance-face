"use client";

import { Camera, ChevronDown, ScanFace, Settings2, ShieldCheck, ShieldOff, Video, VideoOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { SOURCE_LABEL, type CameraInfo, type CameraSource, type Direction, type LivenessInfo, type Scan } from "../lib/attendance";
import { useVideo, useWebcamScan, type Webcam } from "../lib/client";
import { DirectionControl } from "./ui";

const DEMO_SCAN: Scan = {
  width: 1672,
  height: 941,
  faces: [{ box: [0.4, 0.129, 0.16, 0.338], employee_id: "SL-1001", name: "Maya Rahman", score: null, confirmed: true, liveness: null }],
  recorded: [],
  liveness_enabled: false,
};

function DetectionLayer({ scan }: { scan: Scan }) {
  const layer = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!layer.current) return;
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(layer.current);
    return () => observer.disconnect();
  }, []);
  const scale = Math.max(size.width / scan.width, size.height / scan.height);
  const width = scan.width * scale;
  const height = scan.height * scale;

  return (
    <div ref={layer} className="detection-layer" aria-hidden="true">
      {scale > 0 && scan.faces.map((face, index) => {
        const [x, y, w, h] = face.box;
        return (
          <div
            key={`${face.employee_id ?? "unknown"}-${index}`}
            className={`detection ${face.confirmed ? "detection-confirmed" : ""} ${face.liveness === "rejected" ? "detection-rejected" : ""}`}
            style={{
              left: (size.width - width) / 2 + x * width, top: (size.height - height) / 2 + y * height,
              width: w * width, height: h * height,
            }}
          >
            <span className="detection-corners" />
            <span className="detection-label">{face.liveness === "rejected" ? "Liveness not confirmed" : face.name ?? "Unrecognized face"}</span>
          </div>
        );
      })}
    </div>
  );
}

export function CameraMonitor({
  source, webcam, network, networkBusy, liveness, paused, direction, interval, onSource, onDirection, onConfigure, onNetworkToggle, onRecord,
}: {
  source: CameraSource;
  webcam: Webcam;
  network?: CameraInfo;
  networkBusy: boolean;
  liveness?: LivenessInfo;
  paused: boolean;
  direction: Direction;
  interval: number;
  onSource: (source: CameraSource) => void;
  onDirection: (direction: Direction) => void;
  onConfigure: () => void;
  onNetworkToggle: () => void;
  onRecord: () => void;
}) {
  const laptop = source === "webcam";
  const demo = source === "demo";
  const localLive = laptop && Boolean(webcam.stream);
  const remoteLive = source === "network" && network?.state === "live";
  const networkRunning = network != null && network.state !== "stopped";
  const video = useVideo(laptop ? webcam.stream : null);
  const recognition = useWebcamScan(localLive && !paused, video, direction, interval, onRecord);
  const cameraScan = laptop ? recognition.scan : network?.scan;
  const scan = demo ? DEMO_SCAN : liveness && cameraScan?.liveness_enabled !== liveness.enabled ? null : cameraScan;
  const ready = localLive || remoteLive;
  const error = laptop ? webcam.error || recognition.error : network?.recognition_error;
  const confirmed = scan?.faces.filter((face) => face.confirmed).map((face) => face.name);
  const cameraLabel = demo ? "Lobby sample" : laptop ? "Laptop camera" : network?.label || "Network camera";
  const observation = confirmed?.length ? `Recognized ${confirmed.join(", ")}`
    : scan?.faces.some((face) => face.name) ? "Confirming match…"
      : scan?.faces.some((face) => face.liveness === "rejected") ? "Liveness not confirmed"
        : scan?.faces.some((face) => face.liveness === "passed") ? "Live face detected · no match"
          : scan?.faces.length ? "Face detected · no match" : "Waiting for a face";

  return (
    <section className="card camera-card" id="camera" aria-labelledby="camera-heading">
      <header className="card-heading camera-heading">
        <div className="heading-with-icon"><Video size={19} /><h2 id="camera-heading">Camera monitor</h2></div>
        <label className="select-wrap">
          <select aria-label="Camera source" value={source} onChange={(event) => onSource(event.target.value as CameraSource)}>
            {Object.entries(SOURCE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <ChevronDown size={14} aria-hidden="true" />
        </label>
      </header>
      <div className="media-stage">
        {demo && <img className="camera-image" src="/lobby-preview.png" alt="Sample camera view of a fictional employee in an office lobby" />}
        {laptop && <video ref={video} className="camera-image" aria-label="Laptop camera video" autoPlay muted playsInline hidden={!localLive} />}
        {remoteLive && <img className="camera-image" src="/api/camera/stream" alt="Live network camera" />}
        {(demo || ready) ? (
          <>
            <div className="media-shade" />
            {scan && !paused && <DetectionLayer scan={scan} />}
            <div className="media-caption"><Camera size={13} />{cameraLabel}</div>
            <span className={`media-badge ${ready ? "media-live" : ""}`}><span className="dot" />{ready ? "LIVE" : "SAMPLE"}</span>
            <span className="media-corner bottom-left" aria-hidden="true" />
            <span className="media-corner bottom-right" aria-hidden="true" />
          </>
        ) : (
          <div className="camera-empty">
            <span className="empty-camera-icon"><VideoOff size={24} /></span>
            <strong>{laptop ? "Laptop camera off" : networkRunning ? "Connecting to camera" : "Network camera off"}</strong>
            <span>{laptop ? "Start the camera to scan for attendance." : network?.configured ? network.message : "Add a stream URL in camera settings."}</span>
          </div>
        )}
      </div>
      {demo ? (
        <footer className="card-footer camera-footer">
          <span className="camera-indicator"><span className="dot" />Preview</span>
          <button type="button" className="button secondary compact" onClick={() => onSource("webcam")}><Camera size={15} />Try laptop camera</button>
        </footer>
      ) : (
        <div className="camera-controls">
          <div className="camera-control-row">
            {laptop ? <DirectionControl direction={direction} onChange={onDirection} /> : (
              <button className="button secondary compact" type="button" onClick={onConfigure}>
                <Settings2 size={16} />{network?.direction === "out" ? "Check-out mode" : "Check-in mode"}
              </button>
            )}
            {laptop ? (
              <button className={`button compact ${localLive ? "secondary" : "primary"}`} type="button" disabled={webcam.starting}
                onClick={() => localLive ? webcam.stop() : void webcam.start()}>
                {localLive ? "Stop camera" : webcam.starting ? "Starting…" : "Start camera"}
              </button>
            ) : (
              <button className={`button compact ${networkRunning ? "secondary" : "primary"}`} type="button" disabled={networkBusy}
                onClick={network?.configured ? onNetworkToggle : onConfigure}>
                {networkBusy ? "Working…" : networkRunning ? "Stop stream" : network?.configured ? "Start stream" : "Set up stream"}
              </button>
            )}
          </div>
          {(liveness || ready && !error) && <div className="camera-readout">
            {ready && !error && <p className="scan-status"><ScanFace size={16} />{paused && laptop ? "Scan paused for enrollment" : observation}</p>}
            {liveness && <span className={`liveness-label ${liveness.enabled ? "liveness-on" : ""}`}>
              {liveness.enabled ? <ShieldCheck size={15} /> : <ShieldOff size={15} />}{liveness.enabled ? "Liveness on" : "Liveness off"}
            </span>}
          </div>}
          {error && <p className="inline-message inline-error" role="alert">{error}</p>}
        </div>
      )}
    </section>
  );
}
