"""
ClassroomAI - MediaPipe Face Mesh + solvePnP Head Pose Estimator
Estimates continuous 3D Euler angles (Pitch, Yaw, Roll) and mouth-opening cues
using MediaPipe Face Mesh landmarks and cv2.solvePnP.
Returns direction="UNKNOWN" and is_valid=False when landmarks are unavailable.
IMPORTANT: Head direction and mouth-opening cues alone are NOT definitive proof
of cognitive attention or talking.
"""

import logging
from dataclasses import dataclass
import cv2
import mediapipe as mp
import numpy as np

logger = logging.getLogger("ClassroomAI.HeadPose")

# MediaPipe Face Mesh landmark indices for 6-point 3D PnP head pose
_LM_NOSE_TIP = 1
_LM_CHIN = 152
_LM_LEFT_EYE_OUTER = 263
_LM_RIGHT_EYE_OUTER = 33
_LM_LEFT_MOUTH = 287
_LM_RIGHT_MOUTH = 57

# Inner lip and mouth corner landmarks for mouth-opening cue
_LM_UPPER_LIP = 13
_LM_LOWER_LIP = 14
_LM_MOUTH_LEFT_INNER = 78
_LM_MOUTH_RIGHT_INNER = 308


@dataclass
class HeadOrientation:
    """Euler angles in degrees, categorical orientation, and mouth-opening cue."""
    pitch: float  # Up (-) / Down (+)
    yaw: float    # Right (-) / Left (+)
    roll: float   # Tilt
    direction: str  # "FACING_FORWARD", "LOOKING_DOWN", "LOOKING_LEFT", "LOOKING_RIGHT", "LOOKING_UP", "UNKNOWN"
    confidence: float
    mouth_open_ratio: float = 0.0
    mouth_open: bool = False
    is_valid: bool = False


class HeadPoseEstimator:
    """
    Estimates 3D head pose using MediaPipe Face Mesh and cv2.solvePnP.
    """

    def __init__(
        self,
        pitch_down_threshold: float = 28.0,
        yaw_turn_threshold: float = 30.0,
        mouth_open_threshold: float = 0.25,
        min_detection_confidence: float = 0.4,
    ):
        self.pitch_down_threshold = pitch_down_threshold
        self.yaw_turn_threshold = yaw_turn_threshold
        self.mouth_open_threshold = mouth_open_threshold

        self._face_mesh = mp.solutions.face_mesh.FaceMesh(
            static_image_mode=True,
            max_num_faces=1,
            refine_landmarks=False,
            min_detection_confidence=min_detection_confidence,
        )

        # Camera-aligned 3D facial landmark model points (+X right in image, +Y down, +Z behind nose)
        self.model_points_3d = np.array([
            (0.0, 0.0, 0.0),          # Nose tip (1)
            (0.0, 330.0, 65.0),       # Chin (152)
            (225.0, -170.0, 135.0),   # Left eye outer corner (263, +X right in image)
            (-225.0, -170.0, 135.0),  # Right eye outer corner (33, -X left in image)
            (150.0, 150.0, 125.0),    # Left mouth corner (287)
            (-150.0, 150.0, 125.0),   # Right mouth corner (57)
        ], dtype=np.float64)

    def estimate_from_crop(self, face_or_student_crop: np.ndarray) -> HeadOrientation:
        """
        Estimate 3D head orientation and mouth-opening cue from a BGR image crop.
        Returns is_valid=False and direction="UNKNOWN" when Face Mesh detects no landmarks.
        """
        if face_or_student_crop is None or face_or_student_crop.size == 0:
            return HeadOrientation(0.0, 0.0, 0.0, "UNKNOWN", 0.0, 0.0, False, False)

        h, w = face_or_student_crop.shape[:2]
        if h < 20 or w < 20:
            return HeadOrientation(0.0, 0.0, 0.0, "UNKNOWN", 0.0, 0.0, False, False)

        rgb = (
            cv2.cvtColor(face_or_student_crop, cv2.COLOR_BGR2RGB)
            if len(face_or_student_crop.shape) == 3
            else cv2.cvtColor(face_or_student_crop, cv2.COLOR_GRAY2RGB)
        )

        results = self._face_mesh.process(rgb)
        if not results.multi_face_landmarks:
            # Retry on upper 55% (head region) upscaled for wide-angle classroom CCTV crops
            uh = max(24, int(h * 0.55))
            upper = rgb[:uh, :]
            if upper.shape[1] < 240:
                scale = 240.0 / max(1, upper.shape[1])
                upper = cv2.resize(
                    upper,
                    (240, max(24, int(upper.shape[0] * scale))),
                    interpolation=cv2.INTER_CUBIC,
                )
            pad = max(12, int(min(upper.shape[0], upper.shape[1]) * 0.15))
            padded_rgb = cv2.copyMakeBorder(
                upper, pad, pad, pad, pad, cv2.BORDER_CONSTANT, value=(0, 0, 0)
            )
            results = self._face_mesh.process(padded_rgb)
            if not results.multi_face_landmarks:
                return HeadOrientation(0.0, 0.0, 0.0, "UNKNOWN", 0.0, 0.0, False, False)
            h, w = padded_rgb.shape[:2]

        lms = results.multi_face_landmarks[0].landmark
        pnp_indices = [
            _LM_NOSE_TIP,
            _LM_CHIN,
            _LM_LEFT_EYE_OUTER,
            _LM_RIGHT_EYE_OUTER,
            _LM_LEFT_MOUTH,
            _LM_RIGHT_MOUTH,
        ]
        image_points_2d = np.array(
            [(lms[idx].x * w, lms[idx].y * h) for idx in pnp_indices],
            dtype=np.float64,
        )

        focal_length = float(w)
        center = (w / 2.0, h / 2.0)
        camera_matrix = np.array(
            [
                [focal_length, 0.0, center[0]],
                [0.0, focal_length, center[1]],
                [0.0, 0.0, 1.0],
            ],
            dtype=np.float64,
        )
        dist_coeffs = np.zeros((4, 1), dtype=np.float64)

        success, rvec, _tvec = cv2.solvePnP(
            self.model_points_3d,
            image_points_2d,
            camera_matrix,
            dist_coeffs,
            flags=cv2.SOLVEPNP_ITERATIVE,
        )
        if not success:
            return HeadOrientation(0.0, 0.0, 0.0, "UNKNOWN", 0.0, 0.0, False, False)

        rmat, _ = cv2.Rodrigues(rvec)
        angles, _, _, _, _, _ = cv2.RQDecomp3x3(rmat)
        # Negate angles[0] so looking down is positive (+pitch) and looking up is negative (-pitch)
        pitch = float(np.clip(-angles[0], -60.0, 60.0))
        yaw = float(np.clip(angles[1], -75.0, 75.0))
        roll = float(np.clip(angles[2], -45.0, 45.0))

        # Mouth-opening measurement as a possible talking cue (not a definitive classification)
        up_lip = np.array([lms[_LM_UPPER_LIP].x * w, lms[_LM_UPPER_LIP].y * h])
        lo_lip = np.array([lms[_LM_LOWER_LIP].x * w, lms[_LM_LOWER_LIP].y * h])
        m_left = np.array([lms[_LM_MOUTH_LEFT_INNER].x * w, lms[_LM_MOUTH_LEFT_INNER].y * h])
        m_right = np.array([lms[_LM_MOUTH_RIGHT_INNER].x * w, lms[_LM_MOUTH_RIGHT_INNER].y * h])
        mouth_width = float(np.linalg.norm(m_right - m_left))
        mouth_height = float(np.linalg.norm(lo_lip - up_lip))
        mouth_open_ratio = round(mouth_height / max(1e-5, mouth_width), 3)
        mouth_open = bool(mouth_open_ratio >= self.mouth_open_threshold)

        if pitch > self.pitch_down_threshold:
            direction = "LOOKING_DOWN"
        elif yaw > self.yaw_turn_threshold:
            direction = "LOOKING_LEFT"
        elif yaw < -self.yaw_turn_threshold:
            direction = "LOOKING_RIGHT"
        elif pitch < -15.0:
            direction = "LOOKING_UP"
        else:
            direction = "FACING_FORWARD"

        return HeadOrientation(
            pitch=round(pitch, 2),
            yaw=round(yaw, 2),
            roll=round(roll, 2),
            direction=direction,
            confidence=0.9,
            mouth_open_ratio=mouth_open_ratio,
            mouth_open=mouth_open,
            is_valid=True,
        )
