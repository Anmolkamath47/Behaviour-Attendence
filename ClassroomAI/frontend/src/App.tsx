import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Users,
  CheckCircle,
  AlertTriangle,
  Clock,
  ShieldCheck,
  FileSpreadsheet,
  LayoutGrid,
  BarChart3,
  Play,
  Square,
  History,
  RefreshCw,
  UserCheck,
  Plus,
  Sun,
  Moon,
  Video,
  Upload,
  Camera,
  CameraOff,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import {
  api,
  API_BASE,
  AttendanceRecordItem,
  AuditLogEntry,
  Classroom,
  EnrolledStudent,
  LectureSession,
  ManualReviewQueue,
  RecordedVideoItem,
  SessionBehaviourSummary,
  Student,
  StudentTimeline,
} from './api';

type TabKey = 'attendance' | 'behaviour' | 'videos' | 'seating' | 'consent' | 'audit';

const BEHAVIOUR_LABELS: Record<string, { label: string; color: string }> = {
  facing_teaching_area: { label: 'Facing Teaching Area', color: 'bg-blue-500' },
  writing: { label: 'Writing / Notes', color: 'bg-emerald-500' },
  raising_hand: { label: 'Raising Hand', color: 'bg-amber-500' },
  using_mobile_phone: { label: 'Using Mobile Phone', color: 'bg-rose-500' },
  head_down_posture: { label: 'Head-Down Posture', color: 'bg-indigo-500' },
  looking_away: { label: 'Looking Away', color: 'bg-purple-500' },
  head_resting_on_hand: { label: 'Head Resting on Hand', color: 'bg-cyan-500' },
  other_or_unknown: { label: 'Other / Unobservable', color: 'bg-slate-400' },
};

const CARD_CLS =
  'bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm';
const INPUT_CLS =
  'w-full text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500';

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('attendance');
  const [darkMode, setDarkMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [selectedClassroomId, setSelectedClassroomId] = useState<string>('');
  const [allStudents, setAllStudents] = useState<Student[]>([]);
  const [enrolledStudents, setEnrolledStudents] = useState<EnrolledStudent[]>([]);
  const [sessions, setSessions] = useState<LectureSession[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [recordedVideos, setRecordedVideos] = useState<RecordedVideoItem[]>([]);

  const [attendance, setAttendance] = useState<AttendanceRecordItem[]>([]);
  const [reviewQueue, setReviewQueue] = useState<ManualReviewQueue | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [behaviourSummary, setBehaviourSummary] = useState<SessionBehaviourSummary | null>(null);
  const [timelineStudentId, setTimelineStudentId] = useState<string>('');
  const [studentTimeline, setStudentTimeline] = useState<StudentTimeline | null>(null);

  const [subjectTitle, setSubjectTitle] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [videoSourcePath, setVideoSourcePath] = useState('');
  const [videoMaxFrames, setVideoMaxFrames] = useState(30);
  const [videoStatusMsg, setVideoStatusMsg] = useState<string | null>(null);

  const [overrideTarget, setOverrideTarget] = useState<{
    student_id: string;
    student_name: string;
    roll_number: string;
    status: string;
    verified_presence_minutes: number;
    presence_percentage: number;
    arrival_time: string | null;
    departure_time: string | null;
  } | null>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const [teacherName, setTeacherName] = useState('Teacher');

  const [trackSelections, setTrackSelections] = useState<Record<number, string>>({});

  const [newClassroomName, setNewClassroomName] = useState('');
  const [newRoomNumber, setNewRoomNumber] = useState('');
  const [newRollNumber, setNewRollNumber] = useState('');
  const [newStudentName, setNewStudentName] = useState('');
  const [newStudentConsent, setNewStudentConsent] = useState(true);
  const [newStudentPhoto, setNewStudentPhoto] = useState<File | null>(null);

  // Live browser webcam state
  const [liveCamActive, setLiveCamActive] = useState(false);
  const [liveCamStats, setLiveCamStats] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const camActiveRef = useRef(false);

  const selectedClassroom = classrooms.find((c) => c.id === selectedClassroomId) || null;
  const selectedSession = sessions.find((s) => s.id === selectedSessionId) || null;

  const loadBaseData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [clsList, stuList, recList] = await Promise.all([
        api.listClassrooms(),
        api.listStudents(),
        api.listRecordedVideos(),
      ]);
      setClassrooms(clsList);
      setAllStudents(stuList);
      setRecordedVideos(recList);
      setSelectedClassroomId((prev) =>
        prev && clsList.some((c) => c.id === prev) ? prev : clsList[0]?.id || ''
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load backend data.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadClassroomData = useCallback(async (classroomId: string) => {
    if (!classroomId) {
      setEnrolledStudents([]);
      setSessions([]);
      setSelectedSessionId('');
      return;
    }
    try {
      const [enrolled, sessList] = await Promise.all([
        api.listClassroomStudents(classroomId),
        api.listSessions(classroomId),
      ]);
      setEnrolledStudents(enrolled);
      setSessions(sessList);
      setSelectedSessionId((prev) => {
        if (prev && sessList.some((s) => s.id === prev)) return prev;
        const active = sessList.find((s) => s.status === 'ACTIVE');
        return active?.id || sessList[0]?.id || '';
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load classroom details.');
    }
  }, []);

  const loadSessionData = useCallback(async (sessionId: string) => {
    if (!sessionId) {
      setAttendance([]);
      setReviewQueue(null);
      setAuditLogs([]);
      setBehaviourSummary(null);
      setStudentTimeline(null);
      return;
    }
    try {
      const [att, rev, aud, beh] = await Promise.all([
        api.getSessionAttendance(sessionId),
        api.getManualReviewQueue(sessionId),
        api.getSessionAuditLog(sessionId),
        api.getSessionBehaviour(sessionId),
      ]);
      setAttendance(att);
      setReviewQueue(rev);
      setAuditLogs(aud);
      setBehaviourSummary(beh);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load session telemetry.');
    }
  }, []);

  useEffect(() => {
    loadBaseData();
  }, [loadBaseData]);

  useEffect(() => {
    loadClassroomData(selectedClassroomId);
  }, [selectedClassroomId, loadClassroomData]);

  useEffect(() => {
    loadSessionData(selectedSessionId);
  }, [selectedSessionId, loadSessionData]);

  useEffect(() => {
    if (!selectedSession || selectedSession.status !== 'ACTIVE') return;
    const timer = setInterval(() => {
      loadSessionData(selectedSession.id);
    }, 5000);
    return () => clearInterval(timer);
  }, [selectedSession, loadSessionData]);

  useEffect(() => {
    if (!selectedSessionId || !timelineStudentId) {
      setStudentTimeline(null);
      return;
    }
    api
      .getStudentTimeline(timelineStudentId, selectedSessionId)
      .then(setStudentTimeline)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load timeline.'));
  }, [timelineStudentId, selectedSessionId]);

  const handleStartLecture = async () => {
    if (!selectedClassroomId) return;
    setActionLoading(true);
    setError(null);
    setVideoStatusMsg(null);
    try {
      const created = await api.startSession({
        classroom_id: selectedClassroomId,
        subject_title: subjectTitle.trim() || `${selectedClassroom?.name || 'Lecture'} Session`,
        duration_minutes: Math.max(1, Number(durationMinutes) || 60),
      });
      setSubjectTitle('');
      await loadClassroomData(selectedClassroomId);
      setSelectedSessionId(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start lecture session.');
    } finally {
      setActionLoading(false);
    }
  };

  const stopLiveCamera = useCallback(() => {
    camActiveRef.current = false;
    setLiveCamActive(false);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    return () => stopLiveCamera();
  }, [stopLiveCamera]);

  const startLiveCamera = async () => {
    if (!selectedSessionId) return;
    setError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError('Browser camera API (getUserMedia) is unavailable. Open on localhost or HTTPS.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      camActiveRef.current = true;
      setLiveCamActive(true);
      setLiveCamStats('Camera opened. Analyzing frames...');

      // Wait a tick for video element to mount, then attach stream and start capture loop
      setTimeout(() => {
        if (!videoRef.current) return;
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => {});

        const runLoop = async () => {
          if (!camActiveRef.current || !videoRef.current) return;
          const video = videoRef.current;
          if (video.readyState >= 2 && video.videoWidth > 0) {
            if (!captureCanvasRef.current) {
              captureCanvasRef.current = document.createElement('canvas');
            }
            const capCanvas = captureCanvasRef.current;
            capCanvas.width = video.videoWidth;
            capCanvas.height = video.videoHeight;
            const capCtx = capCanvas.getContext('2d');
            if (capCtx) {
              capCtx.drawImage(video, 0, 0, capCanvas.width, capCanvas.height);
              const blob = await new Promise<Blob | null>((resolve) =>
                capCanvas.toBlob((b) => resolve(b), 'image/jpeg', 0.8)
              );
              if (blob && camActiveRef.current) {
                try {
                  const res = await api.processSessionFrame(selectedSessionId, blob, Date.now() / 1000);
                  setLiveCamStats(
                    `Detected: ${res.active_students} | Verified: ${
                      res.observations.filter((o) => o.is_verified).length
                    } | Latency: ${res.latency_ms}ms`
                  );
                  const ov = overlayCanvasRef.current;
                  if (ov) {
                    ov.width = video.videoWidth;
                    ov.height = video.videoHeight;
                    const octx = ov.getContext('2d');
                    if (octx) {
                      octx.clearRect(0, 0, ov.width, ov.height);
                      for (const obs of res.observations) {
                        const [x1, y1, x2, y2] = obs.box;
                        octx.strokeStyle = obs.is_verified ? '#10b981' : '#f59e0b';
                        octx.lineWidth = 3;
                        octx.strokeRect(x1, y1, x2 - x1, y2 - y1);
                        const nameOrStatus = obs.is_verified ? (obs.student_name || 'VERIFIED') : 'UNCERTAIN';
                        const label = `#${obs.track_id} ${nameOrStatus} • ${obs.behaviour}`;
                        octx.fillStyle = obs.is_verified ? '#10b981' : '#f59e0b';
                        octx.font = 'bold 14px sans-serif';
                        octx.fillText(label, x1, Math.max(18, y1 - 6));
                      }
                    }
                  }
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Frame analysis error');
                  stopLiveCamera();
                  return;
                }
              }
            }
          }
          if (camActiveRef.current) {
            setTimeout(runLoop, 600);
          }
        };
        setTimeout(runLoop, 400);
      }, 50);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not access webcam. Please allow camera permission.');
      stopLiveCamera();
    }
  };

  const handleStopLecture = async () => {
    if (!selectedSessionId) return;
    stopLiveCamera();
    setActionLoading(true);
    setError(null);
    try {
      await api.stopSession(selectedSessionId);
      await loadClassroomData(selectedClassroomId);
      await loadSessionData(selectedSessionId);
      api.listRecordedVideos().then(setRecordedVideos).catch(() => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to stop lecture session.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleOverride = async (newStatus: 'PRESENT' | 'BELOW_REQUIRED_ATTENDANCE') => {
    if (!overrideTarget || !selectedSessionId || !overrideReason.trim()) return;
    setActionLoading(true);
    setError(null);
    try {
      await api.overrideAttendance(
        selectedSessionId,
        {
          student_id: overrideTarget.student_id,
          new_status: newStatus,
          reason: overrideReason.trim(),
        },
        teacherName.trim() || 'Teacher'
      );
      setOverrideTarget(null);
      setOverrideReason('');
      await loadSessionData(selectedSessionId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit manual override.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmTrack = async (trackId: number) => {
    const studentId = trackSelections[trackId];
    if (!selectedSessionId || !studentId) return;
    setActionLoading(true);
    setError(null);
    try {
      await api.confirmTrackIdentity(selectedSessionId, trackId, studentId);
      await loadSessionData(selectedSessionId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to confirm track identity.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCreateClassroom = async () => {
    if (!newClassroomName.trim() || !newRoomNumber.trim()) return;
    setActionLoading(true);
    setError(null);
    try {
      const created = await api.createClassroom({
        name: newClassroomName.trim(),
        room_number: newRoomNumber.trim(),
      });
      setNewClassroomName('');
      setNewRoomNumber('');
      await loadBaseData();
      setSelectedClassroomId(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create classroom.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCreateAndEnrollStudent = async () => {
    if (!newRollNumber.trim() || !newStudentName.trim()) return;
    setActionLoading(true);
    setError(null);
    try {
      const created = await api.createStudent({
        roll_number: newRollNumber.trim(),
        full_name: newStudentName.trim(),
        consent_given: newStudentConsent,
        alternative_attendance_mode: 'MANUAL_REVIEW',
      });
      if (selectedClassroomId) {
        await api.enrollStudentInClassroom(selectedClassroomId, created.id);
      }
      if (newStudentConsent && newStudentPhoto) {
        await api.enrollStudentFace(created.id, newStudentPhoto);
      }
      setNewRollNumber('');
      setNewStudentName('');
      setNewStudentPhoto(null);
      await loadBaseData();
      if (selectedClassroomId) await loadClassroomData(selectedClassroomId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create student.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleEnrollExisting = async (studentId: string) => {
    if (!selectedClassroomId) return;
    setActionLoading(true);
    setError(null);
    try {
      await api.enrollStudentInClassroom(selectedClassroomId, studentId);
      await loadClassroomData(selectedClassroomId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to enroll student.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleToggleConsent = async (student: Student) => {
    setActionLoading(true);
    setError(null);
    try {
      await api.updateConsent(student.id, !student.consent_given, student.alternative_attendance_mode);
      await loadBaseData();
      if (selectedClassroomId) await loadClassroomData(selectedClassroomId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update consent.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleFaceUpload = async (studentId: string, file: File | undefined) => {
    if (!file) return;
    setActionLoading(true);
    setError(null);
    try {
      await api.enrollStudentFace(studentId, file);
      await loadBaseData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to enroll reference photo.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleProcessVideoSource = async () => {
    if (!selectedSessionId) return;
    setActionLoading(true);
    setError(null);
    setVideoStatusMsg(null);
    try {
      const res = await api.processSessionVideo(
        selectedSessionId,
        videoSourcePath.trim() || undefined,
        Math.max(1, Number(videoMaxFrames) || 30)
      );
      setVideoStatusMsg(`Processed ${res.frames_processed} frames from source.`);
      await loadSessionData(selectedSessionId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process video source.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleUploadVideo = async (file: File | undefined) => {
    if (!file || !selectedSessionId) return;
    setActionLoading(true);
    setError(null);
    setVideoStatusMsg(null);
    try {
      const res = await api.uploadSessionVideo(
        selectedSessionId,
        file,
        Math.max(1, Number(videoMaxFrames) || 30)
      );
      setVideoStatusMsg(`Processed ${res.frames_processed} frames from ${file.name}.`);
      await loadSessionData(selectedSessionId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload/process video.');
    } finally {
      setActionLoading(false);
    }
  };

  const attendanceByStudent = new Map(attendance.map((a) => [a.student_id, a]));
  const combinedAttendanceRows = selectedSessionId
    ? [
        ...attendance,
        ...enrolledStudents
          .filter((s) => !attendanceByStudent.has(s.id))
          .map((s) => ({
            id: `pending-${s.id}`,
            session_id: selectedSessionId,
            student_id: s.id,
            roll_number: s.roll_number,
            student_name: s.full_name,
            total_lecture_minutes: selectedSession?.duration_minutes ?? durationMinutes,
            verified_presence_minutes: 0,
            uncertain_minutes: 0,
            presence_percentage: 0,
            status: 'BELOW_REQUIRED_ATTENDANCE',
            arrival_time: null,
            departure_time: null,
            manual_review_required: true,
            manual_override: false,
            audit_notes: 'No automatic presence recorded yet',
          })),
      ]
    : [];

  const totalCount = enrolledStudents.length || attendance.length;
  const presentCount = combinedAttendanceRows.filter((s) => s.status === 'PRESENT').length;
  const reviewCount =
    combinedAttendanceRows.filter((s) => s.status === 'NEEDS_MANUAL_REVIEW' || s.manual_review_required).length +
    (reviewQueue?.uncertain_tracks.length || 0);
  const belowCount = combinedAttendanceRows.filter((s) => s.status === 'BELOW_REQUIRED_ATTENDANCE').length;
  const classAvgPct =
    combinedAttendanceRows.length > 0
      ? Math.round(
          combinedAttendanceRows.reduce((acc, s) => acc + s.presence_percentage, 0) /
            combinedAttendanceRows.length
        )
      : 0;

  return (
    <div className={darkMode ? 'dark' : ''}>
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col transition-colors">
        <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-30">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center text-white font-bold text-lg shadow-sm">
                B
              </div>
              <div>
                <div className="flex items-center space-x-2">
                  <span className="font-semibold text-base">BehaviourAttendence</span>
                  {selectedClassroom && (
                    <span className="text-xs bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded-full font-medium border border-blue-200 dark:border-blue-800">
                      {selectedClassroom.name} • Room {selectedClassroom.room_number}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {selectedSession
                    ? `${selectedSession.subject_title} (${selectedSession.duration_minutes}m)`
                    : 'Classroom Attendance & Observation Dashboard'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {selectedSession?.status === 'ACTIVE' ? (
                <span className="inline-flex items-center space-x-1.5 text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-1 rounded-md border border-emerald-200 dark:border-emerald-800 font-medium">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span>ACTIVE</span>
                </span>
              ) : selectedSession?.status === 'COMPLETED' ? (
                <span className="text-xs text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 font-medium">
                  COMPLETED
                </span>
              ) : null}

              <button
                disabled={!selectedSessionId}
                onClick={() => {
                  if (selectedSessionId) {
                    window.open(`${API_BASE}/api/attendance/export/csv/${selectedSessionId}`, '_blank');
                  }
                }}
                className="inline-flex items-center space-x-1.5 text-xs bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 px-3 py-1.5 rounded-md font-medium transition disabled:opacity-40"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>

              <button
                onClick={() => {
                  loadBaseData();
                  if (selectedClassroomId) loadClassroomData(selectedClassroomId);
                  if (selectedSessionId) loadSessionData(selectedSessionId);
                }}
                className="inline-flex items-center text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 p-1.5 rounded-md transition"
                title="Refresh data"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>

              <button
                onClick={() => setDarkMode((prev) => !prev)}
                className="inline-flex items-center text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 p-1.5 rounded-md transition"
                title="Toggle light/dark theme"
              >
                {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </header>

        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex-1 w-full space-y-5">
          {error && (
            <div className="bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 rounded-lg p-3 text-xs flex items-center justify-between">
              <span>
                <strong>Error:</strong> {error}
              </span>
              <button onClick={() => setError(null)} className="font-semibold ml-4 underline">
                Dismiss
              </button>
            </div>
          )}

          {!loading && classrooms.length === 0 && (
            <div className="bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-blue-950 dark:text-blue-100">
                  Welcome to BehaviourAttendence
                </h2>
                <p className="text-xs text-blue-800 dark:text-blue-300 mt-1">
                  Start by creating a classroom and enrolling your students. No dummy data is loaded.
                </p>
              </div>
              <button
                onClick={() => setActiveTab('seating')}
                className="text-xs bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-medium transition"
              >
                Set Up Classroom &amp; Students
              </button>
            </div>
          )}

          <div className={`${CARD_CLS} p-4 grid grid-cols-1 lg:grid-cols-12 gap-3 items-end`}>
            <div className="lg:col-span-3">
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Classroom
              </label>
              <select
                value={selectedClassroomId}
                onChange={(e) => setSelectedClassroomId(e.target.value)}
                className={INPUT_CLS}
              >
                {classrooms.length === 0 && <option value="">No classrooms yet</option>}
                {classrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} (Room {c.room_number})
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-3">
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Lecture Session
              </label>
              <select
                value={selectedSessionId}
                onChange={(e) => setSelectedSessionId(e.target.value)}
                className={INPUT_CLS}
              >
                {sessions.length === 0 && <option value="">No sessions yet</option>}
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    [{s.status}] {s.subject_title} ({s.duration_minutes}m)
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                New Lecture Title
              </label>
              <input
                type="text"
                value={subjectTitle}
                onChange={(e) => setSubjectTitle(e.target.value)}
                className={INPUT_CLS}
                placeholder="e.g. Data Structures"
              />
            </div>

            <div className="lg:col-span-1">
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Mins
              </label>
              <input
                type="number"
                min={1}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className={INPUT_CLS}
              />
            </div>

            <div className="lg:col-span-3 flex items-center gap-2">
              <button
                disabled={!selectedClassroomId || actionLoading}
                onClick={handleStartLecture}
                className="flex-1 inline-flex items-center justify-center space-x-1.5 text-xs bg-blue-600 hover:bg-blue-700 text-white px-3 py-2 rounded-lg font-medium transition disabled:opacity-40"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Start Lecture</span>
              </button>
              <button
                disabled={!selectedSession || selectedSession.status !== 'ACTIVE' || actionLoading}
                onClick={handleStopLecture}
                className="flex-1 inline-flex items-center justify-center space-x-1.5 text-xs bg-rose-600 hover:bg-rose-700 text-white px-3 py-2 rounded-lg font-medium transition disabled:opacity-40"
              >
                <Square className="w-3.5 h-3.5" />
                <span>Stop Lecture</span>
              </button>
            </div>
          </div>

          {selectedSession?.status === 'ACTIVE' && (
            <div className={`${CARD_CLS} p-4 space-y-4`}>
              <div className="flex flex-wrap items-end gap-3">
                <button
                  type="button"
                  onClick={liveCamActive ? stopLiveCamera : startLiveCamera}
                  className={`inline-flex items-center space-x-1.5 text-xs px-3.5 py-2 rounded-lg font-medium text-white transition ${
                    liveCamActive ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {liveCamActive ? <CameraOff className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
                  <span>{liveCamActive ? 'Stop Live Camera' : 'Open Live Camera'}</span>
                </button>
                <div className="flex-1 min-w-[200px]">
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Or Video File Path / Camera Index
                  </label>
                  <input
                    type="text"
                    value={videoSourcePath}
                    onChange={(e) => setVideoSourcePath(e.target.value)}
                    placeholder={selectedClassroom?.camera_source || '0 or D:\\path\\to\\classroom.mp4'}
                    className={INPUT_CLS}
                  />
                </div>
                <div className="w-24">
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Max Frames
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={videoMaxFrames}
                    onChange={(e) => setVideoMaxFrames(Number(e.target.value))}
                    className={INPUT_CLS}
                  />
                </div>
                <button
                  disabled={actionLoading}
                  onClick={handleProcessVideoSource}
                  className="inline-flex items-center space-x-1.5 text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 rounded-lg font-medium disabled:opacity-50"
                >
                  <Video className="w-3.5 h-3.5" />
                  <span>Process Source</span>
                </button>
                <label className="cursor-pointer inline-flex items-center space-x-1.5 text-xs bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 px-3.5 py-2 rounded-lg font-medium border border-slate-200 dark:border-slate-700">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Video</span>
                  <input
                    type="file"
                    accept="video/*"
                    className="hidden"
                    disabled={actionLoading}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      handleUploadVideo(f);
                    }}
                  />
                </label>
              </div>

              {liveCamActive && (
                <div className="space-y-2">
                  <div className="relative w-full max-w-2xl rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700 bg-black">
                    <video ref={videoRef} autoPlay playsInline muted className="w-full h-auto block" />
                    <canvas ref={overlayCanvasRef} className="absolute inset-0 w-full h-full pointer-events-none" />
                  </div>
                  {liveCamStats && (
                    <div className="text-xs font-mono text-emerald-700 dark:text-emerald-400">{liveCamStats}</div>
                  )}
                </div>
              )}

              {videoStatusMsg && (
                <div className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                  {videoStatusMsg}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <div className={`${CARD_CLS} p-4`}>
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
                <span className="text-[11px] font-medium uppercase tracking-wider">Enrolled</span>
                <Users className="w-4 h-4 text-slate-400" />
              </div>
              <div className="text-2xl font-bold">{totalCount}</div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Students in class</p>
            </div>

            <div className={`${CARD_CLS} p-4`}>
              <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400 mb-1">
                <span className="text-[11px] font-medium uppercase tracking-wider">Present (&ge;75%)</span>
                <CheckCircle className="w-4 h-4" />
              </div>
              <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">{presentCount}</div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Verified presence</p>
            </div>

            <div className={`${CARD_CLS} p-4`}>
              <div className="flex items-center justify-between text-amber-600 dark:text-amber-400 mb-1">
                <span className="text-[11px] font-medium uppercase tracking-wider">Manual Review</span>
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div className="text-2xl font-bold text-amber-600 dark:text-amber-400">{reviewCount}</div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Pending confirmation</p>
            </div>

            <div className={`${CARD_CLS} p-4`}>
              <div className="flex items-center justify-between text-rose-600 dark:text-rose-400 mb-1">
                <span className="text-[11px] font-medium uppercase tracking-wider">Below 75%</span>
                <Clock className="w-4 h-4" />
              </div>
              <div className="text-2xl font-bold text-rose-600 dark:text-rose-400">{belowCount}</div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Absent / below rule</p>
            </div>

            <div className={`${CARD_CLS} p-4 col-span-2 md:col-span-1`}>
              <div className="flex items-center justify-between text-blue-600 dark:text-blue-400 mb-1">
                <span className="text-[11px] font-medium uppercase tracking-wider">Verified Avg</span>
                <BarChart3 className="w-4 h-4" />
              </div>
              <div className="text-2xl font-bold text-blue-600 dark:text-blue-400">{classAvgPct}%</div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Class presence</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1 border-b border-slate-200 dark:border-slate-800 text-xs sm:text-sm font-medium">
            {[
              { key: 'attendance' as TabKey, label: 'Attendance (75% Rule)', icon: CheckCircle },
              { key: 'behaviour' as TabKey, label: 'Behaviour Analytics', icon: BarChart3 },
              { key: 'videos' as TabKey, label: `Recorded Videos (${recordedVideos.length})`, icon: Video },
              { key: 'seating' as TabKey, label: 'Classroom & Enrollment', icon: LayoutGrid },
              { key: 'consent' as TabKey, label: 'Consent & Photos', icon: ShieldCheck },
              { key: 'audit' as TabKey, label: `Audit History (${auditLogs.length})`, icon: History },
            ].map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                onClick={() => setActiveTab(key)}
                className={`pb-3 px-4 flex items-center space-x-2 border-b-2 transition ${
                  activeTab === key
                    ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {loading && (
            <div className={`${CARD_CLS} p-8 text-center text-xs text-slate-500 dark:text-slate-400`}>
              Loading classroom data...
            </div>
          )}

          {!loading && activeTab === 'attendance' && (
            <div className="space-y-4">
              {reviewQueue && reviewQueue.uncertain_tracks.length > 0 && (
                <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-4 space-y-3">
                  <div className="flex items-center space-x-2 text-amber-900 dark:text-amber-200 text-xs font-semibold">
                    <UserCheck className="w-4 h-4 text-amber-600" />
                    <span>Uncertain Tracks Requiring Teacher Identity Confirmation</span>
                  </div>
                  <div className="divide-y divide-amber-200/60 dark:divide-amber-800/60">
                    {reviewQueue.uncertain_tracks.map((trk) => (
                      <div key={trk.track_id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="text-amber-900 dark:text-amber-200">
                          <span className="font-mono font-semibold">Track #{trk.track_id}</span> •{' '}
                          <span>{trk.observations} observations</span> •{' '}
                          <span className="opacity-80">{trk.reason}</span>
                        </div>
                        <div className="flex items-center space-x-2">
                          <select
                            value={trackSelections[trk.track_id] || ''}
                            onChange={(e) =>
                              setTrackSelections((prev) => ({ ...prev, [trk.track_id]: e.target.value }))
                            }
                            className="text-xs border border-amber-300 dark:border-amber-700 rounded px-2 py-1 bg-white dark:bg-slate-800"
                          >
                            <option value="">Select enrolled student...</option>
                            {enrolledStudents.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.roll_number} — {s.full_name}
                              </option>
                            ))}
                          </select>
                          <button
                            disabled={!trackSelections[trk.track_id] || actionLoading}
                            onClick={() => handleConfirmTrack(trk.track_id)}
                            className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded font-medium disabled:opacity-50"
                          >
                            Confirm Identity
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className={`${CARD_CLS} overflow-hidden`}>
                <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800">
                  <h2 className="text-sm font-semibold">Verified Presence Records</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Percentage = (Attentive score / Total observations) &times; 100 (&ge; 75% = PRESENT)
                  </p>
                </div>

                {!selectedSessionId ? (
                  <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    Select a classroom and click <strong>Start Lecture</strong> to begin tracking attendance.
                  </div>
                ) : combinedAttendanceRows.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    No students enrolled in this classroom yet. Add students in{' '}
                    <strong>Classroom &amp; Enrollment</strong>.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[11px]">
                          <th className="py-3 px-6 font-medium">Roll No</th>
                          <th className="py-3 px-4 font-medium">Student Name</th>
                          <th className="py-3 px-4 font-medium">Verified / Total</th>
                          <th className="py-3 px-4 font-medium">Presence %</th>
                          <th className="py-3 px-4 font-medium">Status</th>
                          <th className="py-3 px-4 font-medium">Arrival - Departure</th>
                          <th className="py-3 px-4 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {combinedAttendanceRows.map((student) => (
                          <tr key={student.student_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition">
                            <td className="py-3.5 px-6 font-mono text-slate-600 dark:text-slate-300">
                              {student.roll_number}
                            </td>
                            <td className="py-3.5 px-4 font-medium">
                              <div className="flex items-center space-x-2">
                                <span>{student.student_name}</span>
                                {student.manual_override && (
                                  <span className="text-[10px] bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 px-1.5 py-0.5 rounded border border-blue-200 dark:border-blue-800">
                                    Overridden
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <span className="font-semibold">{student.verified_presence_minutes}m</span>
                              <span className="text-slate-400"> / {student.total_lecture_minutes}m</span>
                            </td>
                            <td className="py-3.5 px-4 w-44">
                              <div className="flex items-center space-x-2">
                                <div className="flex-1 bg-slate-100 dark:bg-slate-800 rounded-full h-2 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${
                                      student.presence_percentage >= 75 ? 'bg-emerald-500' : 'bg-rose-500'
                                    }`}
                                    style={{ width: `${Math.min(100, student.presence_percentage)}%` }}
                                  ></div>
                                </div>
                                <span className="font-mono text-[11px] w-10 text-right font-medium">
                                  {student.presence_percentage}%
                                </span>
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              {student.status === 'PRESENT' && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                  PRESENT
                                </span>
                              )}
                              {student.status === 'BELOW_REQUIRED_ATTENDANCE' && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                                  BELOW REQUIRED
                                </span>
                              )}
                              {student.status === 'NEEDS_MANUAL_REVIEW' && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                                  NEEDS REVIEW
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-slate-500 dark:text-slate-400 font-mono text-[11px]">
                              {student.arrival_time || '--'} - {student.departure_time || '--'}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <button
                                onClick={() =>
                                  setOverrideTarget({
                                    student_id: student.student_id,
                                    student_name: student.student_name,
                                    roll_number: student.roll_number,
                                    status: student.status,
                                    verified_presence_minutes: student.verified_presence_minutes,
                                    presence_percentage: student.presence_percentage,
                                    arrival_time: student.arrival_time,
                                    departure_time: student.departure_time,
                                  })
                                }
                                className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-medium"
                              >
                                Review / Override
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {!loading && activeTab === 'behaviour' && (
            <div className={`${CARD_CLS} p-6 space-y-5`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold">Observable Classroom Activity Distribution</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {behaviourSummary
                      ? `${behaviourSummary.observable_observations} observable / ${behaviourSummary.unobservable_observations} unobservable (${behaviourSummary.total_observations} recorded)`
                      : 'Select a session to view behaviour observations'}
                  </p>
                </div>
                <span className="text-[11px] bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 px-2.5 py-1 rounded-full font-medium">
                  Experimental (Synthetic XGBoost • TSM Disabled)
                </span>
              </div>

              {!selectedSessionId ? (
                <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No lecture session selected.
                </div>
              ) : !behaviourSummary || behaviourSummary.total_observations === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-lg border border-dashed border-slate-200 dark:border-slate-700">
                  No behaviour observations recorded for this session yet.
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2">
                    {behaviourSummary.distribution.map((item) => {
                      const meta = BEHAVIOUR_LABELS[item.behaviour] || {
                        label: item.behaviour,
                        color: 'bg-slate-400',
                      };
                      return (
                        <div
                          key={item.behaviour}
                          className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-lg border border-slate-100 dark:border-slate-800"
                        >
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="font-medium truncate">{meta.label}</span>
                            <span className="font-bold">{item.percentage}%</span>
                          </div>
                          <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden">
                            <div className={`h-full ${meta.color}`} style={{ width: `${item.percentage}%` }}></div>
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 flex justify-between">
                            <span>{item.count} samples</span>
                            <span className="font-mono">{item.duration_minutes}m</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {behaviourSummary.observable_observations > 0 && (
                    <div className="h-52 w-full pt-2 border-t border-slate-100 dark:border-slate-800">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={behaviourSummary.distribution.map((d) => ({
                            name: BEHAVIOUR_LABELS[d.behaviour]?.label || d.behaviour,
                            minutes: d.duration_minutes,
                          }))}
                          margin={{ top: 8, right: 16, left: 0, bottom: 8 }}
                        >
                          <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} angle={-15} textAnchor="end" height={45} />
                          <YAxis tick={{ fontSize: 10 }} unit="m" />
                          <Tooltip />
                          <Bar dataKey="minutes" fill="#2563eb" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              )}

              {selectedSessionId && (
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-semibold">Individual Student Observation Timeline</h4>
                      {studentTimeline && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {studentTimeline.observable_observations} observable / {studentTimeline.unobservable_observations} unobservable
                        </p>
                      )}
                    </div>
                    <select
                      value={timelineStudentId}
                      onChange={(e) => setTimelineStudentId(e.target.value)}
                      className="text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg px-2.5 py-1.5"
                    >
                      <option value="">Select student...</option>
                      {enrolledStudents.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.roll_number} — {s.full_name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {!timelineStudentId ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Choose an enrolled student to inspect their recorded timeline.
                    </p>
                  ) : !studentTimeline ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">Loading student timeline...</p>
                  ) : studentTimeline.total_observations === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-lg border border-dashed border-slate-200 dark:border-slate-700">
                      No recorded behaviour observations for {studentTimeline.student_name} in this session.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
                        {Object.entries(studentTimeline.breakdown_minutes).map(([k, mins]) => (
                          <div
                            key={k}
                            className="p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded border border-slate-200 dark:border-slate-700 flex justify-between"
                          >
                            <span className="text-slate-600 dark:text-slate-300 truncate">
                              {BEHAVIOUR_LABELS[k]?.label || k}
                            </span>
                            <span className="font-mono font-semibold">
                              {mins}m ({studentTimeline.breakdown_percentages?.[k] ?? 0}%)
                            </span>
                          </div>
                        ))}
                      </div>
                      {studentTimeline.timeline_buckets.length > 0 && (
                        <div className="flex flex-wrap gap-2 text-[11px]">
                          {studentTimeline.timeline_buckets.map((b, idx) => (
                            <div
                              key={idx}
                              className="px-2.5 py-1.5 bg-blue-50/60 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded text-blue-900 dark:text-blue-200"
                            >
                              <span className="font-mono font-semibold">
                                {String(b.interval || b.bucket_label || `B${idx + 1}`)}:
                              </span>{' '}
                              <span>
                                {Object.entries(b)
                                  .filter(([k, v]) => k !== 'interval' && k !== 'bucket_label' && typeof v === 'number' && v > 0)
                                  .map(([k, v]) => `${BEHAVIOUR_LABELS[k]?.label || k} (${v}s)`)
                                  .join(', ') || 'No observable activity'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="p-3 bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-800 rounded-md text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
                <strong>Notice:</strong>{' '}
                {behaviourSummary?.disclaimer ||
                  'Behaviour observations are experimental visual estimates and do not measure mental attention or cognitive focus.'}
              </div>
            </div>
          )}

          {!loading && activeTab === 'videos' && (
            <div className={`${CARD_CLS} p-6 space-y-4`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold">Recorded Annotated Session Videos</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Annotated recordings from live camera and uploaded video sessions (available once a session is stopped).
                  </p>
                </div>
                <button
                  onClick={() => api.listRecordedVideos().then(setRecordedVideos).catch(() => {})}
                  className="text-xs px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Refresh List
                </button>
              </div>

              {recordedVideos.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-lg border border-dashed border-slate-200 dark:border-slate-700">
                  No recorded session videos yet. Start a lecture, run Live Camera or Upload Video, and click <strong>Stop Lecture</strong> to finalize the recording.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {recordedVideos.map((vid) => (
                    <div
                      key={vid.session_id}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold">{vid.subject_title}</div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {vid.classroom_name} • {vid.file_size_mb} MB
                            {vid.start_time ? ` • ${new Date(vid.start_time).toLocaleString()}` : ''}
                          </div>
                        </div>
                        <a
                          href={`${API_BASE}${vid.video_url}?download=true`}
                          className="text-xs bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-md font-medium whitespace-nowrap"
                        >
                          Download MP4
                        </a>
                      </div>
                      <video
                        controls
                        preload="metadata"
                        src={`${API_BASE}${vid.video_url}`}
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-black max-h-64"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {!loading && activeTab === 'seating' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className={`${CARD_CLS} p-6 space-y-4`}>
                <h3 className="text-sm font-semibold">Create Classroom</h3>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newClassroomName}
                    onChange={(e) => setNewClassroomName(e.target.value)}
                    placeholder="Classroom Name (e.g. CS-101)"
                    className={INPUT_CLS}
                  />
                  <input
                    type="text"
                    value={newRoomNumber}
                    onChange={(e) => setNewRoomNumber(e.target.value)}
                    placeholder="Room Number (e.g. 402)"
                    className={INPUT_CLS}
                  />
                </div>
                <button
                  disabled={!newClassroomName.trim() || !newRoomNumber.trim() || actionLoading}
                  onClick={handleCreateClassroom}
                  className="inline-flex items-center space-x-1.5 text-xs bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-2 rounded-lg font-medium disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Classroom</span>
                </button>

                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <h3 className="text-sm font-semibold">Create &amp; Enroll Student</h3>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={newRollNumber}
                      onChange={(e) => setNewRollNumber(e.target.value)}
                      placeholder="Roll Number (e.g. CS-01)"
                      className={INPUT_CLS}
                    />
                    <input
                      type="text"
                      value={newStudentName}
                      onChange={(e) => setNewStudentName(e.target.value)}
                      placeholder="Full Name"
                      className={INPUT_CLS}
                    />
                  </div>
                  <label className="flex items-center space-x-2 text-xs text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={newStudentConsent}
                      onChange={(e) => setNewStudentConsent(e.target.checked)}
                    />
                    <span>Biometric consent granted</span>
                  </label>
                  {newStudentConsent && (
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                        Student Reference Photo (for Face Recognition)
                      </label>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => setNewStudentPhoto(e.target.files?.[0] || null)}
                        className="text-xs text-slate-600 dark:text-slate-300"
                      />
                    </div>
                  )}
                  <button
                    disabled={!newRollNumber.trim() || !newStudentName.trim() || actionLoading}
                    onClick={handleCreateAndEnrollStudent}
                    className="inline-flex items-center space-x-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-lg font-medium disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create &amp; Enroll Student</span>
                  </button>
                </div>
              </div>

              <div className={`${CARD_CLS} p-6 space-y-4`}>
                <div>
                  <h3 className="text-sm font-semibold">Enrolled Students ({enrolledStudents.length})</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {selectedClassroom
                      ? `${selectedClassroom.name} (Room ${selectedClassroom.room_number})`
                      : 'Select a classroom'}
                  </p>
                </div>

                {enrolledStudents.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-lg border border-dashed border-slate-200 dark:border-slate-700">
                    No students enrolled in this classroom yet.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {enrolledStudents.map((s) => (
                      <div
                        key={s.id}
                        className="p-2.5 rounded-lg border bg-blue-50/40 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800 text-xs"
                      >
                        <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">{s.roll_number}</div>
                        <div className="font-semibold truncate">{s.full_name}</div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {s.consent_given ? 'Consent Granted' : 'Opted Out'}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {allStudents.some((s) => !enrolledStudents.some((e) => e.id === s.id)) && selectedClassroomId && (
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <h4 className="text-xs font-semibold">Enroll Existing Student</h4>
                    <div className="flex flex-wrap gap-2">
                      {allStudents
                        .filter((s) => !enrolledStudents.some((e) => e.id === s.id))
                        .map((s) => (
                          <button
                            key={s.id}
                            disabled={actionLoading}
                            onClick={() => handleEnrollExisting(s.id)}
                            className="text-xs px-2.5 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded border border-slate-200 dark:border-slate-700"
                          >
                            + {s.roll_number} ({s.full_name})
                          </button>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {!loading && activeTab === 'consent' && (
            <div className={`${CARD_CLS} overflow-hidden`}>
              <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800">
                <h3 className="text-sm font-semibold">Biometric Informed Consent &amp; Face Enrollment</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Students may opt out without penalty. Revoking consent immediately purges stored face embeddings.
                </p>
              </div>

              {allStudents.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  No students registered in the database.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {allStudents.map((s) => (
                    <div key={s.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="font-semibold">
                          {s.full_name} ({s.roll_number})
                        </div>
                        <div className="text-slate-500 dark:text-slate-400 text-[11px] mt-0.5">
                          Alternative Mode: {s.consent_given ? 'None (Consented)' : s.alternative_attendance_mode}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        {s.consent_given ? (
                          <>
                            <span className="bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 px-2.5 py-1 rounded-full text-xs font-medium">
                              Consent Granted
                            </span>
                            <span
                              className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
                                s.face_enrolled
                                  ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                                  : 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                              }`}
                            >
                              {s.face_enrolled ? 'Face Enrolled' : 'No Photo Enrolled'}
                            </span>
                            <label className="cursor-pointer text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 px-2.5 py-1 rounded-md font-medium">
                              <span>Upload Photo</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                disabled={actionLoading}
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  e.target.value = '';
                                  handleFaceUpload(s.id, file);
                                }}
                              />
                            </label>
                          </>
                        ) : (
                          <span className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 px-2.5 py-1 rounded-full text-xs font-medium">
                            Opted Out
                          </span>
                        )}
                        <button
                          disabled={actionLoading}
                          onClick={() => handleToggleConsent(s)}
                          className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-medium"
                        >
                          {s.consent_given ? 'Revoke' : 'Grant'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {!loading && activeTab === 'audit' && (
            <div className={`${CARD_CLS} overflow-hidden`}>
              <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800">
                <h3 className="text-sm font-semibold">Manual Attendance Override Audit Log</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Immutable record of teacher decisions for the selected session.
                </p>
              </div>

              {!selectedSessionId ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  Select a session to view its audit log.
                </div>
              ) : auditLogs.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  No manual overrides recorded for this session.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {auditLogs.map((log) => {
                    const stu = allStudents.find((s) => s.id === log.student_id);
                    return (
                      <div key={log.id} className="p-4 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold">
                            {stu ? `${stu.full_name} (${stu.roll_number})` : log.student_id}
                          </div>
                          <div className="text-slate-600 dark:text-slate-300 mt-0.5">
                            <span className="font-mono">{log.previous_status}</span> &rarr;{' '}
                            <span className="font-mono font-semibold">{log.new_status}</span> • Reason: {log.reason}
                          </div>
                        </div>
                        <div className="text-right text-[11px] text-slate-500 dark:text-slate-400">
                          <div>By {log.modified_by}</div>
                          <div className="font-mono">{new Date(log.created_at).toLocaleString()}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </main>

        {overrideTarget && (
          <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className={`${CARD_CLS} max-w-md w-full p-6 shadow-xl space-y-4`}>
              <div>
                <h3 className="text-base font-semibold">Teacher Manual Review Override</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {overrideTarget.student_name} ({overrideTarget.roll_number}) • Current: {overrideTarget.status}
                </p>
              </div>

              <div className="space-y-3 text-xs">
                <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-lg space-y-1">
                  <div>
                    Verified Presence: <strong>{overrideTarget.verified_presence_minutes} mins</strong> (
                    {overrideTarget.presence_percentage}%)
                  </div>
                  <div>
                    Arrival: <strong>{overrideTarget.arrival_time || '--'}</strong> • Departure:{' '}
                    <strong>{overrideTarget.departure_time || '--'}</strong>
                  </div>
                </div>

                <div>
                  <label className="block font-medium mb-1">Teacher Name</label>
                  <input
                    type="text"
                    value={teacherName}
                    onChange={(e) => setTeacherName(e.target.value)}
                    className={INPUT_CLS}
                  />
                </div>

                <div>
                  <label className="block font-medium mb-1">Audit Justification Reason</label>
                  <textarea
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="Enter reason for manual attendance change..."
                    className={INPUT_CLS}
                    rows={3}
                  ></textarea>
                </div>
              </div>

              <div className="flex justify-end space-x-2 pt-2">
                <button
                  onClick={() => setOverrideTarget(null)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition"
                >
                  Cancel
                </button>
                <button
                  disabled={!overrideReason.trim() || actionLoading}
                  onClick={() => handleOverride('PRESENT')}
                  className="px-3.5 py-2 text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition disabled:opacity-50"
                >
                  Mark Present
                </button>
                <button
                  disabled={!overrideReason.trim() || actionLoading}
                  onClick={() => handleOverride('BELOW_REQUIRED_ATTENDANCE')}
                  className="px-3.5 py-2 text-xs font-medium bg-rose-600 hover:bg-rose-700 text-white rounded-lg transition disabled:opacity-50"
                >
                  Mark Below Required
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
