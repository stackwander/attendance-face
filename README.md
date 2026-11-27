# ShiftLens

ShiftLens is a local employee attendance demo. The Next.js dashboard shows each employee’s ID, time in, time out, total hours, and current In or Out status. The camera monitor displays a laptop webcam or a configured network stream and shows face matches as they happen.

## Run the project

Install Node.js 20.9 or later and Python 3.12 or 3.13. Run the starter for your platform from the project folder. It installs the pinned dependencies, downloads and verifies the required face models, and starts the backend and dashboard.

```text
Windows: starter.bat
macOS/Linux: bash ./starter.sh
```
Open [ShiftLens](http://127.0.0.1:3000) in Edge or Chrome. The app runs on loopback and can run offline after setup, apart from reaching any network camera you configure. Press Ctrl+C in the launcher to stop both servers. On Windows, use `powershell -ExecutionPolicy Bypass -File scripts/start.ps1 -Development`; on macOS/Linux, run `bash ./starter.sh --development` when editing the frontend.

## Enroll and test attendance

1. Select **Enroll employee**, enter their name and employee ID, and start the laptop camera. Allow camera access in the browser.
2. Capture three samples of the same employee and select **Save employee**. Use good lighting and keep the entire face visible while turning slightly for the second and third captures.
3. Select **Laptop camera**, choose **Check in**, and start the camera. Hold the employee’s face in view until their entry appears in **Recent activity**.
4. Choose **Check out** and hold the face in view again. The row updates after the short cooldown. Repeated scans in the same direction leave the existing session intact.

**Demo feed** displays a sample lobby image with fictional records. Choosing either real camera switches the log to the local employee database. Change the date to review a past day, or filter the table by name, ID, department, or status.

## Face liveness check

Open the gear icon and switch **Face liveness check** on or off. The setting takes effect immediately on both cameras and is saved across restarts. It defaults to off.

When enabled, MiniFASNetV2 checks each enrollment sample and each frame used to confirm attendance. The monitor shows **Liveness not confirmed** when a face fails the check. The app blocks enrollment and attendance if the required model is unavailable. Run `python scripts/get-models.py` to install or verify the model after updating an existing checkout.

The model runs on the CPU in OpenCV. To tune the liveness score threshold, edit `[liveness].threshold` in `config.toml` and restart. Test the RGB liveness check on your actual cameras before workplace use. [Original MiniFASNetV2 checkpoint](https://github.com/minivision-ai/Silent-Face-Anti-Spoofing/blob/master/resources/anti_spoof_models/2.7_80x80_MiniFASNetV2.pth) · [Pinned ONNX export and license](https://huggingface.co/garciafido/minifasnet-v2-anti-spoofing-onnx/tree/d29c87568ca9b5662da803b10f217c4db20b142b)

## Connect a network camera

Open the gear icon and select **Configure** under **Network camera**, or select **Network camera** and **Set up stream** in the monitor. Enter an RTSP, RTSPS, HTTP, or HTTPS video stream URL and choose the check-in or check-out direction. Save, then select **Start stream**. An HTTP URL should point directly to a compatible video stream such as MJPEG. The network camera runs in the backend after it starts, including when the dashboard tab closes. Select **Stop stream** to stop it.

`config.toml` sets the office timezone, CPU threads, frame size, recognition threshold, and scan interval. The initial camera URL, label, and direction come from `[camera]`. Saving settings in the dashboard persists those fields in SQLite. Set `auto_start = true` to start the configured network camera with the backend. Restart after changing settings in the file.

## How attendance is counted

- A camera’s selected direction determines which event a confirmed match records. The default requires three consecutive matches and a five-second cooldown between opposite events.
- An employee can check in and out multiple times in one day. Time in shows the first session that overlaps the selected day. Time out shows the last completed checkout if the employee is out. Total hours add the portions of all sessions within that day, including time accrued during an open session.
- Past dates show presence as of the end of that date. The office timezone defaults to `Asia/Karachi`.
- The demo stores employee records, face embeddings, camera settings, and attendance in `data/attendance.sqlite3`. Camera frames and enrollment photos are processed in memory. The SQLite file contains biometric templates and may contain the saved camera credentials. Keep it on the local device.

The backend uses FastAPI, SQLite, and OpenCV’s YuNet detector and SFace recognizer. By default it runs two OpenCV threads, analyzes up to 640-pixel-wide frames about every 650 ms, and caps network preview at 10 fps.

[OpenCV YuNet model](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) · [OpenCV SFace model](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface)
