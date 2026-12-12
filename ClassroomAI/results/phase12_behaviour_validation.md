# Phase 12: Behaviour Recognition Integration & Validation Report

## 1. Summary of Changes (Stages 1–3)
- **MediaPipe Pose & Face Mesh (`src/pose/mediapipe_analyzer.py`, `src/pose/head_pose.py`):** Replaced HSV/Sobel and brightness-asymmetry heuristics with genuine pretrained `mp.solutions.pose.Pose` (`model_complexity=0`) and `mp.solutions.face_mesh.FaceMesh` + `cv2.solvePnP`, plus `mouth_open_ratio` / `mouth_open` as a talking cue. Both return `is_valid=False` when required landmarks are missing.
- **Behaviour Engine (`src/behaviour/behaviour_engine.py`):** Disabled random/untrained `TSMBehaviourClassifier` (`tsm_weight=0.0`, `tsm_prediction="disabled_untrained"`), propagated `is_observable`, and marked synthetic XGBoost outputs as `UNVALIDATED_SYNTHETIC_XGBOOST`.
- **Pipeline Timing & DB Persistence (`src/classroom_pipeline.py`, `backend/services/session_manager.py`):** Replaced hardcoded `0.033s` with actual consecutive frame timestamp deltas (`delta_time_sec`), and persisted `tsm_prediction`, `xgboost_prediction`, `is_observable`, `primary_behaviour`, and `confidence` to `BehaviourObservation` without altering the SQLite schema.
- **Analytics API & Frontend (`backend/api/analytics.py`, `backend/schemas/schemas.py`, `frontend/src/api.ts`, `frontend/src/App.tsx`):** Added recorded duration minutes, valid-observation percentages, observable vs. unobservable counts, Recharts bar chart, per-student timeline buckets, empty states, and explicit unvalidated-XGBoost notice.

---

## 2. Test & Build Results
- **Frontend Build (`npm run build` / `tsc && vite build`):** **PASSED** (`10.26s`, 0 TypeScript errors).
- **Backend & ML `unittest` Suite (`.\.venv\Scripts\python.exe -m unittest discover -s tests -p "test_*.py" -v`):** **25/27 PASSED**, **2 FAILED** (existing tests were not weakened):
  - `test_head_pose_estimation` (`tests/test_pose.py:29`): Fails because it passes a blank gray square (`np.full((100, 80, 3), 150)`) and expects a directional label; MediaPipe Face Mesh finds no face and returns `direction="UNKNOWN"`.
  - `test_behaviour_engine_integration` (`tests/test_behaviour.py:55`): Fails because it passes a blank gray square (`np.full((120, 80, 3), 180)`) and expects `confidence > 0.0`; `BehaviourEngine` returns `is_observable=False`, `confidence=0.0`.
- **Stage 4 Integration Checks (Timing, Observable/Unobservable, DB, Analytics API):** **PASSED** (verified `delta_time_sec == 0.0` on frame 1 and `2.5` on frame 2 at `t=102.5`, `is_observable=False` on blank crops, `BehaviourObservation` DB persistence, and `/api/analytics/*` responses).

---

## 3. Real Classroom Video Sample (`00010004999000000.mp4`)
- **Sample:** `60` frames (`stride=10`, starting at frame `12400`)
- **Throughput:** Avg latency `234.64 ms/frame` (**`4.26 FPS`** on CPU with MediaPipe Pose + Face Mesh per crop)
- **Observations:** `121` observable, `66` unobservable (`other_or_unknown: 66` — no guessing when landmarks are missing)
- **Distribution:** `writing: 98`, `other_or_unknown: 66`, `raising_hand: 14`, `head_resting_on_hand: 6`, `looking_away: 1`, `facing_teaching_area: 2`
- **Saved Frame:** `ClassroomAI/results/phase12_sample_frame.jpg`

---

## 4. Remaining Limitations
1. `XGBoostBehaviourClassifier` (`models/xgboost/xgboost_behaviour.json`) is still trained on synthetic 12-D vectors and is **not** a validated classifier for `talking`, `sleeping`, `writing`, etc.
2. `TSMBehaviourClassifier` remains disabled (`untrained`).
3. COCO `yolo11n.pt` at default `imgsz=640` still misses distant seated students in `2560x1440` wide-angle CCTV footage.
