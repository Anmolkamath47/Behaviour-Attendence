export interface Classroom {
  id: string;
  name: string;
  room_number: string;
  camera_source: string;
  total_capacity: number;
}

export interface Student {
  id: string;
  roll_number: string;
  full_name: string;
  email?: string | null;
  consent_given: boolean;
  alternative_attendance_mode: string;
  face_enrolled?: boolean;
  created_at: string;
}

export interface EnrolledStudent {
  id: string;
  roll_number: string;
  full_name: string;
  consent_given: boolean;
}

export interface LectureSession {
  id: string;
  classroom_id: string;
  subject_title: string;
  duration_minutes: number;
  status: 'ACTIVE' | 'COMPLETED' | string;
  start_time: string;
}

export interface AttendanceRecordItem {
  id: string;
  session_id: string;
  student_id: string;
  roll_number: string;
  student_name: string;
  total_lecture_minutes: number;
  verified_presence_minutes: number;
  uncertain_minutes: number;
  presence_percentage: number;
  status: 'PRESENT' | 'BELOW_REQUIRED_ATTENDANCE' | 'NEEDS_MANUAL_REVIEW' | string;
  arrival_time: string | null;
  departure_time: string | null;
  manual_review_required: boolean;
  manual_override: boolean;
  audit_notes: string | null;
}

export interface UncertainTrack {
  track_id: number;
  first_seen: number;
  last_seen: number;
  observations: number;
  reason: string;
}

export interface ManualReviewQueue {
  session_id: string;
  manual_review_records: Array<{
    id: string;
    student_id: string;
    roll_number: string;
    student_name: string;
    verified_presence_minutes: number;
    uncertain_minutes: number;
    presence_percentage: number;
    status: string;
    audit_notes: string | null;
  }>;
  uncertain_tracks: UncertainTrack[];
}

export interface AuditLogEntry {
  id: string;
  session_id: string;
  student_id: string;
  previous_status: string;
  new_status: string;
  modified_by: string;
  reason: string;
  created_at: string;
}

export interface SessionBehaviourSummary {
  session_id: string;
  total_observations: number;
  observable_observations: number;
  unobservable_observations: number;
  model_validation_status: string;
  distribution: Array<{
    behaviour: string;
    count: number;
    duration_minutes: number;
    percentage: number;
  }>;
  disclaimer: string;
}

export interface StudentTimeline {
  student_id: string;
  roll_number: string;
  student_name: string;
  breakdown_minutes: Record<string, number>;
  breakdown_percentages: Record<string, number>;
  timeline_buckets: Array<{
    bucket_label?: string;
    primary_activity?: string;
    duration_minutes?: number;
    [key: string]: unknown;
  }>;
  total_observations: number;
  observable_observations: number;
  unobservable_observations: number;
  model_validation_status: string;
  disclaimer: string;
}

export interface RecordedVideoItem {
  session_id: string;
  classroom_id: string | null;
  classroom_name: string;
  subject_title: string;
  status: string;
  start_time: string | null;
  file_size_mb: number;
  video_url: string;
}

export const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const fullUrl = url.startsWith('http') ? url : `${API_BASE}${url}`;
  const res = await fetch(fullUrl, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
    ...options,
  });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail) detail = typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail);
    } catch {
      // ignore non-json error body
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const api = {
  listClassrooms: () => request<Classroom[]>('/api/classrooms'),
  createClassroom: (payload: { name: string; room_number: string; camera_source?: string; total_capacity?: number }) =>
    request<{ id: string; name: string; room_number: string }>('/api/classrooms', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listClassroomStudents: (classroomId: string) =>
    request<EnrolledStudent[]>(`/api/classrooms/${classroomId}/students`),
  enrollStudentInClassroom: (classroomId: string, studentId: string) =>
    request<{ message: string; enrollment_id: string }>(`/api/classrooms/${classroomId}/enroll`, {
      method: 'POST',
      body: JSON.stringify({ student_id: studentId }),
    }),

  listStudents: () => request<Student[]>('/api/students'),
  createStudent: (payload: {
    roll_number: string;
    full_name: string;
    email?: string;
    consent_given: boolean;
    alternative_attendance_mode?: string;
  }) =>
    request<Student>('/api/students', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateConsent: (studentId: string, consentGiven: boolean, alternativeMode = 'MANUAL_REVIEW') =>
    request<{ message: string; consent_given: boolean; purged_embeddings?: number }>(
      `/api/students/${studentId}/consent`,
      {
        method: 'PUT',
        body: JSON.stringify({ consent_given: consentGiven, alternative_mode: alternativeMode }),
      }
    ),
  enrollStudentFace: async (studentId: string, file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch(`${API_BASE}/api/students/${encodeURIComponent(studentId)}/face-enroll`, {
      method: 'POST',
      body: formData,
    });
    if (!res.ok) {
      let detail = `Face enrollment failed (${res.status})`;
      try {
        const data = await res.json();
        if (data?.detail) detail = typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail);
      } catch {
        // ignore
      }
      throw new Error(detail);
    }
    return res.json() as Promise<{ message: string; student_id: string; embedding_dim: number; total_embeddings: number }>;
  },

  listSessions: (classroomId?: string) =>
    request<LectureSession[]>(
      classroomId ? `/api/classrooms/sessions?classroom_id=${encodeURIComponent(classroomId)}` : '/api/classrooms/sessions'
    ),
  listRecordedVideos: () => request<RecordedVideoItem[]>('/api/classrooms/recorded-videos'),
  startSession: (payload: { classroom_id: string; subject_title: string; duration_minutes: number }) =>
    request<LectureSession>('/api/classrooms/sessions/start', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  stopSession: (sessionId: string) =>
    request<{ message: string; session_id: string; status: string; persisted_records: number }>(
      `/api/classrooms/sessions/${sessionId}/stop`,
      { method: 'POST' }
    ),
  processSessionVideo: (sessionId: string, source?: string, maxFrames = 60) => {
    const params = new URLSearchParams();
    if (source) params.set('source', source);
    params.set('max_frames', String(maxFrames));
    return request<{ session_id: string; frames_processed: number }>(
      `/api/classrooms/sessions/${sessionId}/process-video?${params.toString()}`,
      { method: 'POST' }
    );
  },
  uploadSessionVideo: async (sessionId: string, file: File, maxFrames = 60) => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch(
      `${API_BASE}/api/classrooms/sessions/${encodeURIComponent(sessionId)}/upload-video?max_frames=${maxFrames}`,
      { method: 'POST', body: formData }
    );
    if (!res.ok) {
      let detail = `Video upload failed (${res.status})`;
      try {
        const data = await res.json();
        if (data?.detail) detail = typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail);
      } catch {
        // ignore
      }
      throw new Error(detail);
    }
    return res.json() as Promise<{ session_id: string; frames_processed: number }>;
  },
  processSessionFrame: async (sessionId: string, frameBlob: Blob, timestamp?: number) => {
    const formData = new FormData();
    formData.append('file', frameBlob, 'frame.jpg');
    const tsParam = timestamp !== undefined ? `?timestamp=${timestamp}` : '';
    const res = await fetch(
      `${API_BASE}/api/classrooms/sessions/${encodeURIComponent(sessionId)}/process-frame${tsParam}`,
      { method: 'POST', body: formData }
    );
    if (!res.ok) {
      let detail = `Frame processing failed (${res.status})`;
      try {
        const data = await res.json();
        if (data?.detail) detail = typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail);
      } catch {
        // ignore
      }
      throw new Error(detail);
    }
    return res.json() as Promise<{
      frame_idx: number;
      timestamp: number;
      latency_ms: number;
      active_students: number;
      observations: Array<{
        track_id: number;
        student_id: string | null;
        student_name?: string | null;
        box: [number, number, number, number];
        behaviour: string;
        confidence: number;
        is_verified: boolean;
        match_status: string;
      }>;
    }>;
  },

  getSessionAttendance: (sessionId: string) =>
    request<AttendanceRecordItem[]>(`/api/attendance/session/${sessionId}`),
  getManualReviewQueue: (sessionId: string) =>
    request<ManualReviewQueue>(`/api/attendance/session/${sessionId}/review`),
  confirmTrackIdentity: (sessionId: string, trackId: number, studentId: string) =>
    request<{ message: string; track_id: number; student_id: string }>(
      `/api/attendance/session/${sessionId}/confirm-track?track_id=${trackId}&student_id=${encodeURIComponent(studentId)}`,
      { method: 'POST' }
    ),
  overrideAttendance: (
    sessionId: string,
    payload: { student_id: string; new_status: 'PRESENT' | 'BELOW_REQUIRED_ATTENDANCE'; reason: string },
    teacherName = 'Teacher'
  ) =>
    request<{ message: string; previous_status: string; new_status: string; audit_logged: boolean }>(
      `/api/attendance/override?session_id=${encodeURIComponent(sessionId)}&teacher_name=${encodeURIComponent(teacherName)}`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),
  getSessionAuditLog: (sessionId: string) =>
    request<AuditLogEntry[]>(`/api/attendance/session/${sessionId}/audit`),

  getSessionBehaviour: (sessionId: string) =>
    request<SessionBehaviourSummary>(`/api/analytics/session/${sessionId}/behaviour`),
  getStudentTimeline: (studentId: string, sessionId: string) =>
    request<StudentTimeline>(
      `/api/analytics/student/${encodeURIComponent(studentId)}/timeline?session_id=${encodeURIComponent(sessionId)}`
    ),
};
