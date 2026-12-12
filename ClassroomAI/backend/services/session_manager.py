"""
ClassroomAI - Active Lecture Session & ML Pipeline Coordinator
Connects ClassroomAIPipeline (YOLO11, ByteTrack, ArcFace, AttendanceEngine)
with the FastAPI backend and SQLAlchemy database.
"""

import json
import logging
import threading
import time
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Dict, List, Optional

import cv2
import numpy as np
from sqlalchemy.orm import Session

from ..database.models import (
    AttendanceRecord,
    BehaviourObservation,
    Classroom,
    ClassroomStudent,
    ConsentRecord,
    LectureSession,
    PresenceObservation,
    Student,
    StudentFaceEmbedding,
)
from src.classroom_pipeline import ClassroomAIPipeline

logger = logging.getLogger("ClassroomAI.SessionManager")


@dataclass
class ActiveSessionContext:
    """Runtime state for an active lecture session."""
    session_id: str
    classroom_id: str
    pipeline: ClassroomAIPipeline
    lock: threading.Lock = field(default_factory=threading.Lock)
    stop_event: threading.Event = field(default_factory=threading.Event)
    worker_thread: Optional[threading.Thread] = None
    frame_idx: int = 0
    video_error: Optional[str] = None
    is_processing_video: bool = False


class SessionManager:
    """Thread-safe registry managing active lecture sessions and ML pipelines."""

    def __init__(self):
        self._lock = threading.Lock()
        self._sessions: Dict[str, ActiveSessionContext] = {}

    def get_context(self, session_id: str) -> Optional[ActiveSessionContext]:
        with self._lock:
            return self._sessions.get(session_id)

    def start_session(
        self,
        session: LectureSession,
        classroom: Classroom,
        db: Session,
    ) -> Dict[str, Any]:
        """Initialize ML pipeline and register enrolled classroom students."""
        with self._lock:
            if session.id in self._sessions:
                return {
                    "session_id": session.id,
                    "registered_students": len(self._sessions[session.id].pipeline.attendance_engine.trackers),
                    "already_active": True,
                }

        try:
            pipeline = ClassroomAIPipeline(
                session_id=session.id,
                lecture_duration_minutes=session.duration_minutes,
            )
        except Exception as exc:
            logger.exception("Failed to initialize ClassroomAIPipeline for session %s", session.id)
            raise RuntimeError(f"Model initialization failed: {exc}") from exc

        # Load enrolled students for this classroom
        enrollments = (
            db.query(ClassroomStudent)
            .filter(ClassroomStudent.classroom_id == classroom.id)
            .all()
        )

        registered_count = 0
        consented_count = 0
        for enrollment in enrollments:
            student = db.query(Student).filter(Student.id == enrollment.student_id).first()
            if not student:
                continue
            consent = db.query(ConsentRecord).filter(ConsentRecord.student_id == student.id).first()
            consent_given = bool(consent.consent_given) if consent else False
            alt_mode = consent.alternative_attendance_mode if consent else "MANUAL_REVIEW"

            pipeline.enroll_consented_student(
                student_id=student.id,
                roll_number=student.roll_number,
                name=student.full_name,
                reference_face_rgb=None,
                consent_given=consent_given,
                alternative_mode=alt_mode,
            )
            if consent_given:
                stored_embs = (
                    db.query(StudentFaceEmbedding)
                    .filter(StudentFaceEmbedding.student_id == student.id)
                    .all()
                )
                profile = pipeline.face_matcher.registry.get(student.id)
                if profile:
                    for emb_row in stored_embs:
                        vec = np.array(json.loads(emb_row.embedding_json), dtype=np.float32)
                        profile.add_reference_embedding(vec)
            registered_count += 1
            if consent_given:
                consented_count += 1

        ctx = ActiveSessionContext(
            session_id=session.id,
            classroom_id=classroom.id,
            pipeline=pipeline,
        )
        with self._lock:
            self._sessions[session.id] = ctx

        logger.info(
            "Session %s initialized: %d enrolled students (%d consented).",
            session.id,
            registered_count,
            consented_count,
        )
        return {
            "session_id": session.id,
            "registered_students": registered_count,
            "consented_students": consented_count,
            "face_model_verified": pipeline.embedder.is_weights_verified,
        }

    def process_frame(
        self,
        session_id: str,
        frame: np.ndarray,
        timestamp: float,
        db: Session,
    ) -> Dict[str, Any]:
        """Process one frame for an active session and persist verified observations."""
        session = db.query(LectureSession).filter(LectureSession.id == session_id).first()
        if not session:
            raise ValueError(f"Session not found: {session_id}")
        if session.status != "ACTIVE":
            raise RuntimeError(f"Cannot record observations: session {session_id} is {session.status}.")

        ctx = self.get_context(session_id)
        if not ctx:
            raise RuntimeError(f"Pipeline is not active for session {session_id}.")

        with ctx.lock:
            if ctx.stop_event.is_set():
                raise RuntimeError(f"Session {session_id} is stopping or completed.")
            ctx.frame_idx += 1
            result = ctx.pipeline.process_frame(frame, timestamp=timestamp, frame_idx=ctx.frame_idx)

        sec_bin = int(timestamp)
        for obs in result["observations"]:
            student_id = obs.get("student_id")
            if not student_id or not obs.get("is_verified"):
                continue

            # Avoid duplicate PresenceObservation for same (session, student, time_bin_second)
            existing_presence = (
                db.query(PresenceObservation)
                .filter(
                    PresenceObservation.session_id == session_id,
                    PresenceObservation.student_id == student_id,
                    PresenceObservation.time_bin_second == sec_bin,
                )
                .first()
            )
            if not existing_presence:
                db.add(
                    PresenceObservation(
                        session_id=session_id,
                        student_id=student_id,
                        timestamp=timestamp,
                        time_bin_second=sec_bin,
                        is_verified=True,
                        confidence=float(obs.get("identity_confidence", 0.0)),
                    )
                )

            is_obs = bool(obs.get("is_observable", False))
            db.add(
                BehaviourObservation(
                    session_id=session_id,
                    student_id=student_id,
                    timestamp=timestamp,
                    primary_behaviour=obs.get("behaviour", "other_or_unknown") if is_obs else "other_or_unknown",
                    confidence=float(obs.get("confidence", 0.0)) if is_obs else 0.0,
                    tsm_prediction=obs.get("tsm_prediction"),
                    xgboost_prediction=obs.get("xgboost_prediction"),
                    is_observable=is_obs,
                )
            )

        db.commit()
        return result

    def process_video_source(
        self,
        session_id: str,
        source: str,
        db_factory,
        max_frames: Optional[int] = None,
    ) -> Dict[str, Any]:
        """Process frames synchronously from a camera index, RTSP URL, or video file."""
        ctx = self.get_context(session_id)
        if not ctx:
            raise RuntimeError(f"Pipeline is not active for session {session_id}.")

        cap_source: Any = int(source) if source.isdigit() else source
        cap = cv2.VideoCapture(cap_source)
        if not cap.isOpened():
            ctx.video_error = f"Unable to open video source: {source}"
            raise RuntimeError(ctx.video_error)

        ctx.is_processing_video = True
        frames_processed = 0
        start_wall = time.time()

        try:
            while not ctx.stop_event.is_set():
                if max_frames is not None and frames_processed >= max_frames:
                    break
                ret, frame = cap.read()
                if not ret or frame is None:
                    break

                pos_msec = cap.get(cv2.CAP_PROP_POS_MSEC)
                timestamp = start_wall + (pos_msec / 1000.0) if pos_msec and pos_msec > 0 else time.time()

                db = db_factory()
                try:
                    self.process_frame(session_id, frame, timestamp=timestamp, db=db)
                finally:
                    db.close()

                frames_processed += 1
        finally:
            cap.release()
            ctx.is_processing_video = False

        return {"session_id": session_id, "frames_processed": frames_processed}

    def stop_session(self, session_id: str, db: Session) -> Dict[str, Any]:
        """Stop video processing, finalize attendance, persist records, and release resources."""
        session = db.query(LectureSession).filter(LectureSession.id == session_id).first()
        if not session:
            raise ValueError(f"Session not found: {session_id}")

        if session.status == "COMPLETED":
            return {"session_id": session_id, "status": "COMPLETED", "already_completed": True, "persisted_records": 0}

        ctx = self.get_context(session_id)
        persisted_count = 0

        if ctx:
            ctx.stop_event.set()
            if ctx.worker_thread and ctx.worker_thread.is_alive():
                ctx.worker_thread.join(timeout=5.0)

            with ctx.lock:
                engine = ctx.pipeline.attendance_engine
                summary = engine.generate_session_summary()

                for student_id, rec in engine.finalized_records.items():
                    existing = (
                        db.query(AttendanceRecord)
                        .filter(
                            AttendanceRecord.session_id == session_id,
                            AttendanceRecord.student_id == student_id,
                        )
                        .first()
                    )
                    if existing:
                        existing.total_lecture_minutes = rec.total_lecture_minutes
                        existing.verified_presence_minutes = rec.verified_presence_minutes
                        existing.uncertain_minutes = rec.uncertain_minutes
                        existing.presence_percentage = rec.presence_percentage
                        existing.arrival_time = rec.arrival_time
                        existing.departure_time = rec.departure_time
                        # Preserve any teacher manual override made during the session
                        if not existing.manual_override:
                            existing.status = rec.status.value
                            existing.manual_review_required = rec.manual_review_required
                            existing.audit_notes = rec.audit_notes
                    else:
                        db.add(
                            AttendanceRecord(
                                session_id=session_id,
                                student_id=student_id,
                                total_lecture_minutes=rec.total_lecture_minutes,
                                verified_presence_minutes=rec.verified_presence_minutes,
                                uncertain_minutes=rec.uncertain_minutes,
                                presence_percentage=rec.presence_percentage,
                                status=rec.status.value,
                                arrival_time=rec.arrival_time,
                                departure_time=rec.departure_time,
                                manual_override=rec.manual_override,
                                manual_review_required=rec.manual_review_required,
                                audit_notes=rec.audit_notes,
                            )
                        )
                    persisted_count += 1

                ctx.pipeline.close()

            with self._lock:
                self._sessions.pop(session_id, None)
        else:
            summary = {"session_id": session_id}

        session.status = "COMPLETED"
        session.end_time = datetime.utcnow()
        db.commit()

        return {
            "session_id": session_id,
            "status": "COMPLETED",
            "persisted_records": persisted_count,
            "summary": summary,
        }


# Shared singleton instance used by FastAPI routers
session_manager = SessionManager()
