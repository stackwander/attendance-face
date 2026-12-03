# ShiftLens — Local Face Recognition Attendance

[![Next.js 16.4.6](https://img.shields.io/badge/Next.js-16.4.6-000000?logo=nextdotjs&logoColor=white)](package.json)
[![React 19.3.1](https://img.shields.io/badge/React-19.3.1-61DAFB?logo=react&logoColor=black)](package.json)
[![TypeScript 7.0.2](https://img.shields.io/badge/TypeScript-7.0.2-3178C6?logo=typescript&logoColor=white)](tsconfig.json)
[![FastAPI 0.165.0](https://img.shields.io/badge/FastAPI-0.165.0-009688?logo=fastapi&logoColor=white)](backend/requirements.txt)
[![OpenCV 5.1.0](https://img.shields.io/badge/OpenCV-5.1.0-5C3EE8?logo=opencv&logoColor=white)](backend/requirements.txt)
[![SQLite](https://img.shields.io/badge/SQLite-local-003B57?logo=sqlite&logoColor=white)](backend/store.py)

ShiftLens is a local employee attendance demo. The dashboard shows each employee’s ID, time in, time out, total hours, and current In or Out status. A laptop webcam supports enrollment and attendance testing. A configurable network camera can monitor an entrance.

## ⚙️ Technical Description

ShiftLens is a local face-recognition attendance system with two parts: a Next.js 16 / React 19 TypeScript dashboard, and a FastAPI backend that the dashboard reaches through an `/api` proxy that only accepts requests from localhost. The backend runs OpenCV inference on the CPU, using YuNet to detect faces and SFace to turn them into embeddings, and it counts a face as a match only when the similarity score is at least 0.47 and beats the next-closest employee by at least 0.05. Frames come from the browser webcam or from an RTSP or HTTP(S) network camera, which a background Python worker decodes and also serves as an MJPEG preview; an event is recorded only after three matching frames in a row, and an optional MiniFASNetV2 liveness check guards against spoofing. Employees, face embeddings, attendance sessions and settings are stored in a local SQLite database, and each day's time in, time out and total hours are worked out in the office timezone, even when an employee checks in and out several times a day.

---

## 🎬 Demo

The **Demo feed** displays a sample lobby preview and fictional attendance records. You can explore the dashboard without camera access, then enroll a volunteer and try live check-in and check-out with the laptop webcam.

[Start both servers](#start-both-servers) · [Run the demo after startup](#run-the-demo-after-startup)

---

## 📐 Architecture & Flow

The browser captures laptop webcam video directly. Next.js serves the dashboard and forwards `/api` requests to FastAPI. The Python camera worker decodes the network stream and supplies frames for recognition and the MJPEG preview. The backend runs OpenCV inference on the CPU and uses SQLite for employees, face embeddings, attendance sessions, and saved settings.

![ShiftLens component architecture showing camera sources, the browser and web server, the Python backend, the OpenCV face engine, and SQLite](docs/shiftlens-component-architecture.png)

[View the scalable component diagram](docs/shiftlens-component-architecture.svg)

### How attendance is counted

- The selected **Check in** or **Check out** direction determines which event a confirmed match records. The default requires three consecutive matches and a five-second cooldown between opposite events. With liveness enabled, each confirming frame must also pass the liveness check.
- An employee can check in and out multiple times in one day. **Time in** shows the first session that overlaps the selected day. **Time out** shows the last completed checkout if the employee is out. **Total hours** add the portions of all sessions within that day, including time accrued during an open session.
- Past dates show presence as of the end of that date. The office timezone defaults to `Asia/Karachi`.

---

## ✨ Key Features

- **Attendance dashboard.** Review the daily log and recent activity. Filter by date, search by name, ID, or department, and show all employees, only In, or only Out.
- **Webcam enrollment.** Add an employee by capturing three face samples. The backend creates face embeddings and saves them with the employee record.
- **Two live camera sources.** Use the laptop webcam for testing or an RTSP, RTSPS, HTTP, or HTTPS stream for a network camera.
- **Optional face liveness.** Enable MiniFASNetV2 for both enrollment and attendance from the dashboard settings. The setting takes effect immediately and persists across restarts.
- **Local recognition and storage.** YuNet detects faces, SFace matches identities, and SQLite stores records on the machine running ShiftLens.

---

## 📂 Repository Structure

```text
attendance-face/
├── app/                             # Next.js dashboard, dialogs, and camera controls
├── backend/
│   ├── main.py                      # FastAPI routes
│   ├── camera.py                    # Network stream and MJPEG preview
│   ├── vision.py                    # Face models, liveness, and attendance confirmation
│   ├── store.py                     # SQLite schema and queries
│   ├── config.py                    # Configuration loading
│   ├── test_liveness.py             # Liveness and confirmation regression tests
│   └── requirements.txt             # Pinned Python dependencies
├── docs/                            # Component diagram in PNG and SVG
├── public/                          # Sample lobby preview
├── scripts/                         # Windows setup, startup, and model downloads
├── models/                          # Downloaded ONNX files, created during setup
├── data/                            # Local SQLite database, created on startup
├── config.toml                      # Camera, recognition, liveness, and office settings
├── starter.bat                      # Windows setup and launcher
└── starter.sh                       # macOS and Linux setup and launcher
```

---

## 🚀 Getting Started

### Prerequisites

- Node.js 20.9 or later with npm on your PATH.
- Python 3.12 or 3.13, available as `python` on Windows or `python3` on macOS and Linux.
- Internet access for the initial dependency and model downloads.
- Chrome or Edge for testing the laptop webcam.

### Start both servers

Run the launcher for your platform from the project folder.

**Windows**

```powershell
.\starter.bat
```

**macOS and Linux**

```bash
bash ./starter.sh
```

The launcher installs the pinned dependencies, downloads and verifies the face models, and starts FastAPI and Next.js. Wait for Next.js to report **Ready**, then open the dashboard. Keep the launcher terminal open during the demo and press **Ctrl+C** there to stop both servers. [Open ShiftLens locally](http://127.0.0.1:3000/)

### Start in development mode

On Windows, run the setup first with `starter.bat` or [`scripts/setup.ps1`](scripts/setup.ps1), then stop any running ShiftLens instance before starting development mode.

```powershell
powershell -ExecutionPolicy Bypass -File scripts/start.ps1 -Development
```

On macOS or Linux, run the launcher with the development flag.

```bash
bash ./starter.sh --development
```

---

## 🎤 Demo Walkthrough

### Run the demo after startup

#### Explore the sample dashboard

1. Open the local dashboard and select **Demo feed** in the **Camera source** menu.
2. Review the sample employee rows, lobby preview, and **Recent activity**.
3. Search for an employee or switch between **All**, **In**, and **Out**. Change the date to see how the daily view works.

The sample records are fictional. Selecting either live camera shows the local employee database. [Local dashboard](http://127.0.0.1:3000/)

#### Enroll an employee and record attendance

1. Select **Enroll employee**, enter the volunteer’s name and employee ID, and select **Start camera**. Allow camera access when the browser prompts you.
2. Select **Capture sample** three times with the same person. Keep their face fully visible in even lighting, with a slight turn for the second and third captures. Select **Save employee**.
3. In **Camera monitor**, select **Laptop camera** and **Check in**, then select **Start camera**. Hold the enrolled face in view until **Recent activity** shows the check-in and the row shows **In**.
4. After the default five-second cooldown, select **Check out** and keep the face in view again. Confirm that the row shows **Out** and **Time out** is populated.
5. Select **Stop camera** when finished.

Use the gear icon to enable the optional liveness check or configure a network camera for the demo. [Face liveness check](#face-liveness-check) · [Network camera](#network-camera)

---

## 🧩 The Building Blocks

| Component | Job | Code |
| --- | --- | --- |
| Browser UI | Attendance dashboard, enrollment, camera selection, and settings | [`app/`](app/) |
| Next.js server | Hosts the UI on port 3000 and forwards local API requests | [`next.config.ts`](next.config.ts) |
| FastAPI backend | Serves attendance, enrollment, camera, and settings endpoints on port 8000 by default | [`backend/main.py`](backend/main.py) |
| Network camera worker | Reads the configured stream with OpenCV and FFmpeg and prepares the MJPEG preview | [`backend/camera.py`](backend/camera.py) |
| Face engine and attendance scanner | Run the face models and confirm check-in or check-out events | [`backend/vision.py`](backend/vision.py) |
| SQLite store | Persists employee records, face embeddings, attendance, and settings | [`backend/store.py`](backend/store.py) |

---

## 🔑 Configuration

Edit [`config.toml`](config.toml) to set the office timezone, CPU thread count, frame size, scan interval, and recognition thresholds. By default, OpenCV uses two CPU threads, analyzes frames up to 640 pixels wide about every 650 ms, and caps the network preview at 10 fps. Restart ShiftLens after changing the file.

### Face liveness check

Open the gear icon and switch **Face liveness check** on or off. It defaults to **Off**. The dashboard’s saved setting overrides the initial `[liveness].enabled` value in `config.toml`.

When enabled, MiniFASNetV2 checks each enrollment sample and each frame used to confirm attendance. The monitor shows **Liveness not confirmed** when a face fails the check. If the required model is unavailable, the backend blocks enrollment and attendance until the model is available or the check is switched off. Set the score threshold with `[liveness].threshold`. [Model downloader](scripts/get-models.py)

### Network camera

Open the gear icon and select **Configure** under **Network camera**, or select **Network camera** and **Set up stream** in the monitor. Enter the camera’s direct stream URL, choose **Check in** or **Check out**, save, and select **Start stream**. An HTTP or HTTPS URL should point directly to a compatible video stream such as MJPEG.

The worker keeps running in the backend when the dashboard tab closes. Use **Stop stream** to stop it. The `[camera]` section supplies initial defaults. The dashboard saves the camera URL, name, and direction in SQLite. Set `[camera].auto_start = true` to start the configured stream with the backend.

### Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `ATTENDANCE_API_PORT` | `8000` | FastAPI port and Next.js API proxy target |
| `ATTENDANCE_CONFIG` | `config.toml` | Configuration file path |
| `ATTENDANCE_DATA_DIR` | `data/` | SQLite database directory |
| `ATTENDANCE_MODELS_DIR` | `models/` | Directory used by the model downloader and backend |

---

## 🧪 Tests

From the project folder after setup, check the frontend types.

```bash
npm run typecheck
```

Run the backend liveness regression tests with the project’s virtual environment.

```powershell
.\.venv\Scripts\python.exe -m unittest backend.test_liveness
```

On macOS or Linux, use `.venv/bin/python -m unittest backend.test_liveness`. The tests cover the model’s expected input and resetting attendance confirmation after a liveness rejection or a change to the toggle.

---

## 🚢 Local Data and Pilot Testing

- After startup, recognition and storage run locally. A network camera requires connectivity to its configured device.
- SQLite stores employee records, face embeddings, camera settings, and attendance in `data/attendance.sqlite3`. Camera frames and enrollment photos are processed in memory. Keep the SQLite file private because it contains biometric templates and may contain camera credentials.
- The camera flows were tested with simulated webcam footage and a local MJPEG stream. Before workplace use, test the cameras and liveness setting with volunteers under the lighting and conditions at the site.

## 📄 Model Sources

Setup verifies the SHA-256 digest of each model file. See the upstream model pages for the weights and their terms. [YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) · [SFace](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface) · [MiniFASNetV2 checkpoint](https://github.com/minivision-ai/Silent-Face-Anti-Spoofing/blob/master/resources/anti_spoof_models/2.7_80x80_MiniFASNetV2.pth) · [Pinned ONNX export](https://huggingface.co/garciafido/minifasnet-v2-anti-spoofing-onnx/tree/d29c87568ca9b5662da803b10f217c4db20b142b)
