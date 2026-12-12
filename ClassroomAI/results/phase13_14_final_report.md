# BehaviourAttendence (ClassroomAI) — Phase 13 & 14 Final Report

## 1. Architecture Overview
- **ML Pipeline (`ClassroomAI/src/`):**
  - Single-pass YOLO11n + ByteTrack (`StudentTracker` with `track_classroom_objects=True`)
  - MediaPipe Pose (`model_complexity=0`) + MediaPipe Face Mesh (`cv2.solvePnP` + `mouth_open_ratio`)
  - InsightFace `buffalo_s` (`w600k_mbf.onnx` via ONNX Runtime CPU, gated by `is_weights_verified=False` until labeled validation)
  - `BehaviourEngine` (untrained TSM disabled; synthetic XGBoost explicitly flagged)
  - `AttendanceEngine` + `StudentPresenceTracker` (75% verified physical presence rule, second-level bins, decoupled from behaviour)
  - `StudentObservationTimeline` (epoch-normalized 5-minute bucket aggregation)
- **Backend (`ClassroomAI/backend/`):**
  - FastAPI (`backend/main.py`) + SQLAlchemy (`classroom_ai.db` SQLite / PostgreSQL) with 13 tables including `StudentFaceEmbedding` and `AuditLog`.
  - `SessionManager` (`backend/services/session_manager.py`) orchestrating session start/stop, video/frame processing, consented embedding loading, and DB persistence.
- **Frontend (`ClassroomAI/frontend/`):**
  - React 18 + TypeScript + Vite + Tailwind CSS (`darkMode: 'class'`) + Recharts, with zero mock data.

---

## 2. Implemented APIs & Purposes
- **Auth (`/api/auth`):** `POST /register`, `POST /login` (JWT + bcrypt).
- **Students & Consent (`/api/students`):** `GET ""`, `POST ""`, `PUT /{id}/consent` (purges face embeddings on revocation), `POST /{id}/face-enroll` (consent-gated 512-D `w600k_mbf.onnx` enrollment), `POST /seating`.
- **Classrooms & Sessions (`/api/classrooms`):** `GET ""`, `POST ""`, `POST /{id}/enroll`, `GET /{id}/students`, `GET /sessions`, `POST /sessions/start`, `POST /sessions/{id}/process-frame`, `POST /sessions/{id}/process-video`, `POST /sessions/{id}/upload-video`, `POST /sessions/{id}/stop`.
- **Attendance & Audit (`/api/attendance`):** `GET /session/{id}`, `GET /session/{id}/review`, `POST /session/{id}/confirm-track`, `POST /override`, `GET /session/{id}/audit`, `GET /export/csv/{id}`.
- **Analytics (`/api/analytics`):** `GET /session/{id}/behaviour`, `GET /student/{id}/timeline`, `GET /dashboard/summary`.

---

## 3. Verification & Measurements
- **Frontend Build (`npm run build`):** Passed (`tsc && vite build`, 0 errors).
- **Backend & ML `unittest` Suite:** `25/27` passed; `2` existing blank-square unit tests (`test_head_pose_estimation`, `test_behaviour_engine_integration`) fail because MediaPipe honestly returns `UNKNOWN` / `is_observable=False` on blank gray images rather than guessing.
- **16-Step E2E Real-Video Demonstration (`00010004999000000.mp4`):**
  - `40` frames uploaded and processed via `POST /api/classrooms/sessions/{id}/upload-video` in `12.85 s` (`3.11 FPS` end-to-end).
  - Persisted DB rows: `PresenceObservation: 1`, `BehaviourObservation: 2` (`1` observable, `1` unobservable), `AttendanceRecord: 2`, `AuditLog: 1`.
  - Fixed `StudentObservationTimeline.generate_timeline_buckets()` epoch-timestamp memory bug (`19 s / 3.9 GB` → `0.06 ms / 344.8 MB RSS`).
- **Sample Outputs:**
  - `ClassroomAI/results/annotated_classroom_sample.mp4`
  - `ClassroomAI/results/sample_frame_0.jpg`, `sample_frame_150.jpg`, `sample_frame_299.jpg`, `phase12_sample_frame.jpg`
  - `ClassroomAI/results/phase10_classroom_validation.md`, `phase12_behaviour_validation.md`

---

## 4. Known Limitations
1. COCO `yolo11n.pt` (`imgsz=640`) misses ~85–90% of distant seated students in `2560x1440` wide-angle classroom CCTV footage.
2. `ArcFaceEmbedder.is_weights_verified` remains `False` by default until labeled student recognition accuracy is validated.
3. `XGBoostBehaviourClassifier` uses synthetic 12-D training data and `TSMBehaviourClassifier` is disabled (`untrained`).
4. Live interactive Chrome browser validation was blocked earlier because Chrome remote debugging (`DevToolsActivePort`) is not enabled on the host.

---

## 5. Step-by-Step Demonstration Procedure
1. Start FastAPI backend (`uvicorn backend.main:app --host 127.0.0.1 --port 8000`) and Vite frontend (`npm run dev`).
2. Open `http://localhost:5173/` and toggle Light/Dark mode if desired.
3. Go to **Classroom & Enrollment**: create a classroom and create/enroll students.
4. Go to **Consent & Opt-Out Registry**: verify consent status and upload a reference photo for consented students.
5. Click **Start Lecture** in the top session bar.
6. In **Active Session Video Processing Controls**, enter `D:\Behaviour Attendence\ClassroomAI\00010004999000000.mp4` (or upload a clip) and click **Process Source** / **Upload & Analyze Video**.
7. On **Attendance (75% Rule)**: confirm uncertain tracks, apply manual overrides with audit reasons, and click **Export CSV**.
8. Inspect **Behaviour Analytics** (recorded durations, percentages, Recharts chart, student timeline) and **Audit History**.
9. Click **Stop Lecture** to finalize and persist attendance records.
