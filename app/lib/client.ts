"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Direction, Scan } from "./attendance";

export async function request<T>(url: string, options?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { cache: "no-store", ...options });
  } catch (error) {
    if (options?.signal?.aborted) throw error;
    throw new Error("Could not reach the local service. Check that the Python backend is running.");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(
      typeof body?.detail === "string" ? body.detail
        : response.status >= 500 ? "Could not reach the local service. Check that the Python backend is running."
        : `The request failed (${response.status}).`,
    );
  }
  return response.json();
}

export function errorText(error: unknown, fallback = "Something went wrong. Try again.") {
  return error instanceof Error ? error.message : fallback;
}

export function usePolling<T>(url: string | null, interval: number) {
  const [last, setLast] = useState<{ url: string; data?: T; error?: string }>();
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((value) => value + 1), []);
  const update = useCallback((data: T) => {
    if (url) setLast({ url, data });
    refresh();
  }, [url, refresh]);
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load(endpoint: string) {
      try {
        const data = await request<T>(endpoint, { signal: controller.signal });
        if (!controller.signal.aborted) setLast({ url: endpoint, data });
      } catch (error) {
        if (!controller.signal.aborted) {
          setLast((prior) => ({
            url: endpoint, data: prior?.url === endpoint ? prior.data : undefined, error: errorText(error),
          }));
        }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(() => void load(endpoint), interval);
      }
    }
    void load(url);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [url, interval, version]);

  return { data: last?.url === url ? last?.data : undefined, error: last?.url === url ? last?.error : undefined, refresh, update };
}

export function useWebcam() {
  const current = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");

  const release = useCallback(() => {
    generation.current += 1;
    current.current?.getTracks().forEach((track) => track.stop());
    current.current = null;
  }, []);

  const stop = useCallback(() => {
    release();
    setStream(null);
    setStarting(false);
    setError("");
  }, [release]);

  useEffect(() => release, [release]);

  const start = useCallback(async () => {
    if (current.current?.getVideoTracks().some((track) => track.readyState === "live")) return;
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Open ShiftLens at http://127.0.0.1:3000 to use the laptop camera.");
      return;
    }
    const ticket = ++generation.current;
    setStarting(true);
    try {
      const camera = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: "user", width: { ideal: 960 }, height: { ideal: 540 }, frameRate: { ideal: 20, max: 30 } },
      });
      if (ticket !== generation.current) {
        camera.getTracks().forEach((track) => track.stop());
        return;
      }
      current.current = camera;
      for (const track of camera.getVideoTracks()) {
        track.addEventListener("ended", () => {
          if (current.current === camera) {
            stop();
            setError("The laptop camera disconnected. Start it again to continue.");
          }
        }, { once: true });
      }
      setStream(camera);
    } catch (error) {
      if (ticket !== generation.current) return;
      const name = error instanceof DOMException ? error.name : "";
      if (name === "NotAllowedError") setError("Camera permission was declined. Allow camera access in your browser and try again.");
      else if (name === "NotFoundError") setError("No laptop camera was found.");
      else if (name === "NotReadableError") setError("The camera is busy or unavailable. Close other camera apps and try again.");
      else setError("Could not start the laptop camera.");
    } finally {
      if (ticket === generation.current) setStarting(false);
    }
  }, [stop]);

  return { stream, starting, error, start, stop };
}

export type Webcam = ReturnType<typeof useWebcam>;

export function useVideo(stream: MediaStream | null) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    video.srcObject = stream;
    if (stream) void video.play().catch(() => undefined);
    return () => { video.srcObject = null; };
  }, [stream]);
  return ref;
}

export async function captureFrame(video: HTMLVideoElement | null): Promise<Blob | null> {
  if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return null;
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 960 / video.videoWidth, 960 / video.videoHeight);
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.86));
}

export function jpegDataUrl(image: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Could not read the captured sample."));
    reader.onerror = () => reject(new Error("Could not read the captured sample."));
    reader.readAsDataURL(image);
  });
}

export function useWebcamScan(
  active: boolean, video: React.RefObject<HTMLVideoElement | null>, direction: Direction,
  interval: number, onRecord: () => void,
) {
  const [scan, setScan] = useState<Scan | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setScan(null);
    setError("");
    if (!active) return;
    const session = crypto.randomUUID();
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function tick() {
      try {
        const frame = await captureFrame(video.current);
        if (frame && !controller.signal.aborted) {
          const result = await request<Scan>(`/api/scan?session=${session}&direction=${direction}`, {
            method: "POST", headers: { "Content-Type": "image/jpeg" }, body: frame, signal: controller.signal,
          });
          if (!controller.signal.aborted) {
            setScan(result);
            setError("");
            if (result.recorded.length) onRecord();
          }
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setScan(null);
          setError(errorText(error));
        }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(() => void tick(), interval);
      }
    }
    void tick();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [active, direction, interval, onRecord, video]);
  return { scan, error };
}
