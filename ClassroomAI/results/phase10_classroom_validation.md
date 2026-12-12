# Phase 10: Real Classroom Video Validation Report

**Video Tested:** `D:\Behaviour Attendence\ClassroomAI\00010004999000000.mp4`  
**Video Metadata:** `2560x1440` (QHD), `40.00 FPS`, `151,739` total frames, `3793.47 s` (`63.22 min`), `1014.7 MB` (HEVC)  
**Sample Window:** `300` processed frames (`stride=4`, `10 FPS` effective, starting at frame `12000`, covering `30 s` of lecture)  
**Pipeline:** `ClassroomAIPipeline` (Single-pass YOLO11n + ByteTrack via `StudentTracker(track_classroom_objects=True)`, unverified ArcFace weights disabled)

---

## 1. Measured Performance & Telemetry

| Metric | Measured Value |
|---|---:|
| **Processed Frames** | `300` |
| **YOLO Inference Calls** | `300` (`1.00` call/frame — single-pass optimization verified) |
| **Total Wall Time (incl. HEVC decode + MP4 encode)** | `48.78 s` (`6.15 FPS` end-to-end) |
| **Pipeline Frame Latency (CPU)** | Avg `69.58 ms` (~`14.37 FPS` inference) \| P95 `70.30 ms` |
| **RAM (RSS)** | Before init: `327.9 MB` → After init: `362.1 MB` → Peak: `738.1 MB` → End: `524.6 MB` |
| **Detected Active Persons / Frame** | Min `0`, Max `6`, Mean `3.35` (out of ~35–40 visible seated students) |
| **Unique ByteTrack IDs** | `20` |
| **Uncertain Tracks** | `20` (`100%` routed to `uncertain_tracks`; `0` false auto-identifications) |
| **Attendance Records Auto-Created** | `0` (no fake student records generated) |

---

## 2. Visual Inspection of Representative Frames

- **`sample_frame_0.jpg` (Frame 12000):** Seeking directly to frame `12000` in an HEVC stream landed on a non-keyframe (`Could not find ref with POC 24`), causing gray frame corruption on the first frame until the next keyframe.
- **`sample_frame_150.jpg` (Frame 12600) & `sample_frame_299.jpg` (Frame 13196):**
  - **Severe Missed Detections (~85–90% miss rate):** Out of ~35–40 seated students visible from the high-angle corner CCTV camera (`AI06GF16-LH`), `yolo11n.pt` (default `imgsz=640`, `conf=0.25`) only detected **4–5 students** per frame, missing almost all middle- and back-row students.
  - **Merged Bounding Boxes:** `ID:84` groups 3 seated students and 4 empty chairs into a single `person` box; `ID:78` groups 2 students into one box.
  - **Behaviour Misclassification:** `ID:3` and `ID:84` (seated students writing/leaning over desks) are mislabeled as `raising_hand` due to the HSV skin-mask heuristic in `PostureAnalyzer` and untrained `TSMBackbone` weights.
  - **Identity Safety Verified:** All tracks remain marked `UNC` (uncertain), confirming unverified ArcFace weights do not trigger automatic attendance.

---

## 3. Outputs Saved
- Annotated sample video: `ClassroomAI/results/annotated_classroom_sample.mp4`
- Representative frames: `ClassroomAI/results/sample_frame_0.jpg`, `sample_frame_150.jpg`, `sample_frame_299.jpg`

---

## 4. Bottlenecks & Failures Identified
1. **YOLO11n Resolution / Domain Mismatch:** COCO `yolo11n.pt` at `imgsz=640` cannot reliably detect small, seated, desk-occluded students in a `2560x1440` wide-angle classroom CCTV feed (misses ~85–90% of students). Custom fine-tuning on classroom footage and/or higher inference resolution (`imgsz=1280`) is required.
2. **Behaviour Pipeline Accuracy:** `PostureAnalyzer` (HSV heuristic) + untrained `TSMBackbone` produces false `raising_hand` predictions on seated students.
3. **Full-Lecture CPU Runtime:** At `6.15 FPS` end-to-end (including 1440p HEVC decode), processing all `151,739` frames (`63.22 min` at `40 FPS`) would take ~`6.8 hours` unless frame sampling (e.g., 1–2 FPS) or GPU acceleration is used.
4. **HEVC Random Seeking:** Seeking mid-stream in HEVC can decode corrupted P-frames if not aligned to keyframes.
