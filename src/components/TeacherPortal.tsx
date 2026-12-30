import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { Check, Trash2, Upload, Pencil, X, Save } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  computeLetterGrade,
  type AttendanceRecord,
  type AttendanceStatus,
  type GradeCategory,
  type GradeRecord,
  type TeacherCourseSummary,
  type UserProfile,
} from '../shared/types.ts';
import { ProfileView } from './ProfileView.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';

interface TeacherPortalProps {
  activeSection: 'dashboard' | 'attendance' | 'grades' | 'profile';
  profile: UserProfile;
  onProfileUpdated: (profile: UserProfile) => void;
  onAccountDeleted: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

const ATTENDANCE_OPTIONS: AttendanceStatus[] = ['present', 'absent', 'late', 'excused'];

const ATTENDANCE_TEXT_CLASS: Record<AttendanceStatus, string> = {
  present: 'text-green-700 font-medium',
  late: 'text-amber-700 font-medium',
  excused: 'text-blue-700 font-medium',
  absent: 'text-red-700 font-medium',
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function TeacherPortal({
  activeSection,
  profile,
  onProfileUpdated,
  onAccountDeleted,
  onNotify,
}: TeacherPortalProps) {
  const [courses, setCourses] = useState<TeacherCourseSummary[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  // Attendance state
  const [sessionDate, setSessionDate] = useState<string>(todayIso());
  const [attendanceDraft, setAttendanceDraft] = useState<
    Record<number, { status: AttendanceStatus; remarks: string }>
  >({});
  const [attendanceHistory, setAttendanceHistory] = useState<AttendanceRecord[]>([]);
  const [savingAttendance, setSavingAttendance] = useState(false);

  // Grades state
  const [grades, setGrades] = useState<GradeRecord[]>([]);
  const [uploadMode, setUploadMode] = useState<'manual' | 'csv'>('manual');
  const [assessmentTitle, setAssessmentTitle] = useState('');
  const [category, setCategory] = useState<GradeCategory>('exam');
  const [maxScore, setMaxScore] = useState('100');
  const [scoreDrafts, setScoreDrafts] = useState<
    Record<number, { score: string; remarks: string }>
  >({});
  const [csvPreview, setCsvPreview] = useState<
    Array<{ studentId: number; universityId: string; studentName: string; score: number; remarks: string }>
  >([]);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [uploadingGrades, setUploadingGrades] = useState(false);

  // Grade edit & delete
  const [editingGrade, setEditingGrade] = useState<GradeRecord | null>(null);
  const [editScore, setEditScore] = useState('');
  const [editMaxScore, setEditMaxScore] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editRemarks, setEditRemarks] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<GradeRecord | null>(null);

  const selectedCourse = useMemo(
    () => courses.find((c) => c.id === selectedCourseId) ?? courses[0] ?? null,
    [courses, selectedCourseId],
  );

  const loadCourses = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/teacher/courses');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load courses.');
      const list: TeacherCourseSummary[] = data.courses || [];
      setCourses(list);
      if (list.length > 0 && (!selectedCourseId || !list.some((c) => c.id === selectedCourseId))) {
        setSelectedCourseId(list[0].id);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to load assigned courses.');
    } finally {
      setLoading(false);
    }
  };

  const loadAttendance = async (courseId: number) => {
    try {
      const res = await authFetch(`/api/teacher/courses/${courseId}/attendance`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load attendance.');
      setAttendanceHistory(data.attendance || []);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to load attendance logs.');
    }
  };

  const loadGrades = async (courseId: number) => {
    try {
      const res = await authFetch(`/api/teacher/courses/${courseId}/grades`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load grades.');
      setGrades(data.grades || []);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to load course grades.');
    }
  };

  useEffect(() => {
    if (activeSection !== 'profile') {
      loadCourses();
    }
  }, [activeSection]);

  useEffect(() => {
    if (!selectedCourse) return;
    if (activeSection === 'attendance') {
      loadAttendance(selectedCourse.id);
    }
    if (activeSection === 'grades') {
      loadGrades(selectedCourse.id);
    }
  }, [selectedCourse?.id, activeSection]);

  // Populate attendance draft when date/course/history changes
  useEffect(() => {
    if (!selectedCourse) return;
    const nextDraft: Record<number, { status: AttendanceStatus; remarks: string }> = {};
    for (const stu of selectedCourse.enrolledStudents) {
      const existing = attendanceHistory.find(
        (a) => a.studentId === stu.id && a.sessionDate === sessionDate,
      );
      nextDraft[stu.id] = {
        status: existing?.status ?? 'present',
        remarks: existing?.remarks ?? '',
      };
    }
    setAttendanceDraft(nextDraft);
  }, [selectedCourse, sessionDate, attendanceHistory]);

  const handleMarkAll = (status: AttendanceStatus) => {
    if (!selectedCourse) return;
    const next: Record<number, { status: AttendanceStatus; remarks: string }> = {};
    for (const stu of selectedCourse.enrolledStudents) {
      next[stu.id] = {
        status,
        remarks: attendanceDraft[stu.id]?.remarks ?? '',
      };
    }
    setAttendanceDraft(next);
  };

  const handleSaveAttendance = async () => {
    if (!selectedCourse || selectedCourse.enrolledStudents.length === 0) return;
    setSavingAttendance(true);
    try {
      const records = selectedCourse.enrolledStudents.map((stu) => ({
        studentId: stu.id,
        status: attendanceDraft[stu.id]?.status ?? 'present',
        remarks: attendanceDraft[stu.id]?.remarks ?? '',
      }));
      const res = await authFetch('/api/teacher/attendance', {
        method: 'POST',
        body: JSON.stringify({
          courseId: selectedCourse.id,
          sessionDate,
          records,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save attendance.');
      onNotify('success', `Saved attendance for ${data.savedCount} students (${sessionDate}).`);
      await loadAttendance(selectedCourse.id);
      await loadCourses();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save attendance.');
    } finally {
      setSavingAttendance(false);
    }
  };

  const handleManualGradeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedCourse) return;
    const maxNum = Number.parseFloat(maxScore);
    if (!assessmentTitle.trim() || !Number.isFinite(maxNum) || maxNum <= 0) {
      onNotify('error', 'Enter a valid assessment title and maximum score.');
      return;
    }

    const items = selectedCourse.enrolledStudents
      .map((stu) => {
        const rawScore = scoreDrafts[stu.id]?.score?.trim();
        if (!rawScore) return null;
        const parsedScore = Number.parseFloat(rawScore);
        if (!Number.isFinite(parsedScore) || parsedScore < 0) return null;
        return {
          studentId: stu.id,
          assessmentTitle: assessmentTitle.trim(),
          category,
          score: parsedScore,
          maxScore: maxNum,
          remarks: scoreDrafts[stu.id]?.remarks?.trim() ?? '',
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (items.length === 0) {
      onNotify('error', 'Enter a score for at least one student before uploading.');
      return;
    }

    setUploadingGrades(true);
    try {
      const res = await authFetch('/api/teacher/grades', {
        method: 'POST',
        body: JSON.stringify({ courseId: selectedCourse.id, items }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to upload grades.');
      onNotify('success', `Uploaded ${data.uploadedCount} grade entries.`);
      setScoreDrafts({});
      setAssessmentTitle('');
      await loadGrades(selectedCourse.id);
      await loadCourses();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Grade upload failed.');
    } finally {
      setUploadingGrades(false);
    }
  };

  const handleCsvFile = (e: ChangeEvent<HTMLInputElement>) => {
    setCsvError(null);
    setCsvPreview([]);
    const file = e.target.files?.[0];
    if (!file || !selectedCourse) return;

    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const parsed: typeof csvPreview = [];
      const studentMap = new Map(
        selectedCourse.enrolledStudents.map((s) => [s.universityId.toUpperCase(), s]),
      );

      for (let i = 0; i < lines.length; i += 1) {
        const cols = lines[i].split(',').map((c) => c.trim());
        const idCol = (cols[0] ?? '').toUpperCase();
        // Skip header row if detected
        if (i === 0 && (idCol === 'UNIVERSITY_ID' || idCol === 'STUDENT_ID' || idCol === 'ID')) {
          continue;
        }
        const stu = studentMap.get(idCol);
        const scoreNum = Number.parseFloat(cols[1] ?? '');
        if (!stu || !Number.isFinite(scoreNum) || scoreNum < 0) {
          setCsvError(
            `Row ${i + 1}: "${cols[0] ?? ''}" did not match an enrolled student ID with a valid numeric score.`,
          );
          return;
        }
        parsed.push({
          studentId: stu.id,
          universityId: stu.universityId,
          studentName: stu.fullName,
          score: scoreNum,
          remarks: cols[2] ?? '',
        });
      }

      if (parsed.length === 0) {
        setCsvError('No valid grade rows were found in the CSV file.');
        return;
      }
      setCsvPreview(parsed);
    };
    reader.readAsText(file);
  };

  const handleCommitCsv = async () => {
    if (!selectedCourse || csvPreview.length === 0) return;
    const maxNum = Number.parseFloat(maxScore);
    if (!assessmentTitle.trim() || !Number.isFinite(maxNum) || maxNum <= 0) {
      onNotify('error', 'Enter an assessment title and max score before importing CSV.');
      return;
    }
    setUploadingGrades(true);
    try {
      const res = await authFetch('/api/teacher/grades', {
        method: 'POST',
        body: JSON.stringify({
          courseId: selectedCourse.id,
          items: csvPreview.map((row) => ({
            studentId: row.studentId,
            assessmentTitle: assessmentTitle.trim(),
            category,
            score: row.score,
            maxScore: maxNum,
            remarks: row.remarks,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'CSV grade upload failed.');
      onNotify('success', `Imported ${data.uploadedCount} grades from CSV.`);
      setCsvPreview([]);
      setAssessmentTitle('');
      await loadGrades(selectedCourse.id);
      await loadCourses();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to import CSV grades.');
    } finally {
      setUploadingGrades(false);
    }
  };

  const handleSaveGradeEdit = async () => {
    if (!editingGrade || !selectedCourse) return;
    const score = Number.parseFloat(editScore);
    const max = Number.parseFloat(editMaxScore);
    if (!Number.isFinite(score) || !Number.isFinite(max) || max <= 0 || score < 0) {
      onNotify('error', 'Enter valid numeric score and max score values.');
      return;
    }
    try {
      const res = await authFetch(`/api/teacher/grades/${editingGrade.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          assessmentTitle: editTitle.trim(),
          score,
          maxScore: max,
          remarks: editRemarks.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update grade.');
      setEditingGrade(null);
      onNotify('success', 'Grade updated.');
      await loadGrades(selectedCourse.id);
      await loadCourses();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleConfirmDeleteGrade = async () => {
    if (!deleteTarget || !selectedCourse) return;
    try {
      const res = await authFetch(`/api/teacher/grades/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete grade.');
      setDeleteTarget(null);
      onNotify('success', 'Grade entry removed.');
      await loadGrades(selectedCourse.id);
      await loadCourses();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  if (activeSection === 'profile') {
    return (
      <ProfileView
        profile={profile}
        onProfileUpdated={onProfileUpdated}
        onAccountDeleted={onAccountDeleted}
        onNotify={onNotify}
      />
    );
  }

  if (loading && courses.length === 0) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[1, 2, 3].map((k) => (
            <div
              key={k}
              className="h-28 rounded-xl border border-slate-200 bg-white animate-pulse"
            />
          ))}
        </div>
        <div className="h-72 rounded-xl border border-slate-200 bg-white animate-pulse" />
      </div>
    );
  }

  if (courses.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
        <h2 className="font-display text-lg font-semibold text-slate-900">
          No courses assigned yet
        </h2>
        <p className="mt-2 text-sm text-slate-500 max-w-md mx-auto">
          Once Admin Staff assigns courses to your faculty ID ({profile.universityId}), you can
          record session attendance and upload grades here.
        </p>
      </div>
    );
  }

  const totalStudents = courses.reduce((sum, c) => sum + c.enrolledStudents.length, 0);
  const totalSessions = courses.reduce((sum, c) => sum + c.totalSessions, 0);
  const totalGrades = courses.reduce((sum, c) => sum + c.gradesCount, 0);

  return (
    <div className="space-y-8">
      {/* Course selector toolbar */}
      {activeSection !== 'dashboard' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <p className="text-xs font-medium text-slate-500">Active Course</p>
            <h2 className="mt-1 font-display text-xl font-bold text-slate-900">
              {selectedCourse?.code} · {selectedCourse?.title}
            </h2>
          </div>
          <select
            aria-label="Select course"
            value={selectedCourse?.id ?? ''}
            onChange={(e) => setSelectedCourseId(Number(e.target.value))}
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.title} ({c.enrolledStudents.length} students)
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Faculty Dashboard Overview */}
      {activeSection === 'dashboard' && (
        <>
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">Assigned Courses</p>
              <p className="mt-2 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
                {courses.length}
              </p>
              <p className="mt-1 text-xs text-slate-500">{totalStudents} enrolled seats</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">Attendance Sessions</p>
              <p className="mt-2 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
                {totalSessions}
              </p>
              <p className="mt-1 text-xs text-slate-500">Recorded across all sections</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">Grades Uploaded</p>
              <p className="mt-2 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
                {totalGrades}
              </p>
              <p className="mt-1 text-xs text-slate-500">Published to student transcripts</p>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-6 py-4">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Course Sections & Rosters
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="px-6 py-3">Course</th>
                    <th className="px-4 py-3">Schedule</th>
                    <th className="px-4 py-3 text-right">Students</th>
                    <th className="px-4 py-3 text-right">Sessions</th>
                    <th className="px-4 py-3 text-right">Attendance</th>
                    <th className="px-6 py-3 text-right">Grades</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {courses.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-6 py-3.5">
                        <p className="font-medium text-slate-900">{c.title}</p>
                        <p className="text-xs font-mono text-slate-500">
                          {c.code} · {c.semester}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-slate-600">
                        {c.schedule || 'TBA'}
                        {c.room ? ` · ${c.room}` : ''}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-800">
                        {c.enrolledStudents.length}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-800">
                        {c.totalSessions}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-800">
                        {c.totalSessions > 0 ? `${c.attendanceRate.toFixed(1)}%` : '—'}
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono tabular-nums text-slate-800">
                        {c.gradesCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* Attendance Management */}
      {activeSection === 'attendance' && selectedCourse && (
        <div className="space-y-8">
          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
              <div className="flex flex-wrap items-center gap-3">
                <label htmlFor="att-date" className="text-sm font-medium text-slate-700">
                  Session Date
                </label>
                <input
                  id="att-date"
                  type="date"
                  value={sessionDate}
                  onChange={(e) => setSessionDate(e.target.value)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-mono tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleMarkAll('present')}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  Mark All Present
                </button>
                <button
                  type="button"
                  onClick={handleSaveAttendance}
                  disabled={savingAttendance || selectedCourse.enrolledStudents.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-800 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{savingAttendance ? 'Saving…' : 'Save Attendance'}</span>
                </button>
              </div>
            </div>

            {selectedCourse.enrolledStudents.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-slate-500">
                No students are enrolled in {selectedCourse.code} yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                      <th className="px-6 py-3">Student ID</th>
                      <th className="px-4 py-3">Student Name</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-6 py-3">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedCourse.enrolledStudents.map((stu) => {
                      const entry = attendanceDraft[stu.id] ?? { status: 'present', remarks: '' };
                      return (
                        <tr key={stu.id} className="hover:bg-slate-50/70">
                          <td className="px-6 py-3 font-mono text-xs text-slate-800 tabular-nums">
                            {stu.universityId}
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-900">{stu.fullName}</td>
                          <td className="px-4 py-3">
                            <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                              {ATTENDANCE_OPTIONS.map((opt) => (
                                <button
                                  key={opt}
                                  type="button"
                                  onClick={() =>
                                    setAttendanceDraft((prev) => ({
                                      ...prev,
                                      [stu.id]: { ...entry, status: opt },
                                    }))
                                  }
                                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                                    entry.status === opt
                                      ? opt === 'present'
                                        ? 'bg-green-700 text-white'
                                        : opt === 'absent'
                                          ? 'bg-red-700 text-white'
                                          : opt === 'late'
                                            ? 'bg-amber-600 text-white'
                                            : 'bg-blue-700 text-white'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  {cap(opt)}
                                </button>
                              ))}
                            </div>
                          </td>
                          <td className="px-6 py-3">
                            <input
                              type="text"
                              value={entry.remarks}
                              onChange={(e) =>
                                setAttendanceDraft((prev) => ({
                                  ...prev,
                                  [stu.id]: { ...entry, remarks: e.target.value },
                                }))
                              }
                              placeholder="Optional note"
                              className="w-full max-w-xs rounded-md border border-slate-200 px-2.5 py-1 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-6 py-4">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Recent Attendance Log
              </h3>
            </div>
            {attendanceHistory.length === 0 ? (
              <div className="px-6 py-8 text-center text-sm text-slate-500">
                No past attendance sessions recorded for this course.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                      <th className="px-6 py-3">Date</th>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-6 py-3">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {attendanceHistory.slice(0, 40).map((row) => (
                      <tr key={row.id}>
                        <td className="px-6 py-3 font-mono tabular-nums text-slate-800">
                          {row.sessionDate}
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-medium text-slate-900">{row.studentName}</span>
                          <span className="text-xs font-mono text-slate-500">
                            {' '}
                            · {row.studentUniversityId}
                          </span>
                        </td>
                        <td className={`px-4 py-3 ${ATTENDANCE_TEXT_CLASS[row.status]}`}>
                          {cap(row.status)}
                        </td>
                        <td className="px-6 py-3 text-slate-500">{row.remarks || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Grades Upload & History */}
      {activeSection === 'grades' && selectedCourse && (
        <div className="space-y-8">
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Upload Grades
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  Enter assessment scores directly or import a CSV file formatted as{' '}
                  <span className="font-mono text-xs text-slate-700">
                    university_id,score,remarks
                  </span>
                  .
                </p>
              </div>
              <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 self-start">
                <button
                  type="button"
                  onClick={() => setUploadMode('manual')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    uploadMode === 'manual'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Manual Entry
                </button>
                <button
                  type="button"
                  onClick={() => setUploadMode('csv')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    uploadMode === 'csv'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  CSV Import
                </button>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="grade-title" className="block text-sm font-medium text-slate-700">
                  Assessment Title
                </label>
                <input
                  id="grade-title"
                  type="text"
                  value={assessmentTitle}
                  onChange={(e) => setAssessmentTitle(e.target.value)}
                  placeholder="e.g. Final Examination"
                  className="mt-1.5 w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>
              <div>
                <label htmlFor="grade-cat" className="block text-sm font-medium text-slate-700">
                  Category
                </label>
                <select
                  id="grade-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as GradeCategory)}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                >
                  <option value="exam">Exam</option>
                  <option value="assignment">Assignment</option>
                  <option value="quiz">Quiz</option>
                  <option value="lab">Lab</option>
                  <option value="project">Project</option>
                </select>
              </div>
              <div>
                <label htmlFor="grade-max" className="block text-sm font-medium text-slate-700">
                  Max Score
                </label>
                <input
                  id="grade-max"
                  type="number"
                  min={1}
                  max={1000}
                  value={maxScore}
                  onChange={(e) => setMaxScore(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>
            </div>

            {uploadMode === 'manual' ? (
              <form onSubmit={handleManualGradeSubmit} className="mt-6">
                {selectedCourse.enrolledStudents.length === 0 ? (
                  <p className="text-sm text-slate-500 py-4">
                    No students are enrolled in this course yet.
                  </p>
                ) : (
                  <>
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                            <th className="px-4 py-2.5">Student ID</th>
                            <th className="px-4 py-2.5">Student</th>
                            <th className="px-4 py-2.5">Score</th>
                            <th className="px-4 py-2.5">Letter</th>
                            <th className="px-4 py-2.5">Remarks</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedCourse.enrolledStudents.map((stu) => {
                            const draft = scoreDrafts[stu.id] ?? { score: '', remarks: '' };
                            const num = Number.parseFloat(draft.score);
                            const max = Number.parseFloat(maxScore) || 100;
                            const preview =
                              draft.score.trim() && Number.isFinite(num)
                                ? computeLetterGrade(num, max).letter
                                : '—';
                            return (
                              <tr key={stu.id}>
                                <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-slate-700">
                                  {stu.universityId}
                                </td>
                                <td className="px-4 py-2.5 font-medium text-slate-900">
                                  {stu.fullName}
                                </td>
                                <td className="px-4 py-2.5">
                                  <input
                                    type="number"
                                    step="0.5"
                                    min="0"
                                    max={max}
                                    value={draft.score}
                                    onChange={(e) =>
                                      setScoreDrafts((prev) => ({
                                        ...prev,
                                        [stu.id]: { ...draft, score: e.target.value },
                                      }))
                                    }
                                    placeholder={`0–${max}`}
                                    className="w-24 rounded-md border border-slate-200 px-2.5 py-1 text-sm font-mono tabular-nums focus:border-blue-700 focus:outline-none"
                                  />
                                </td>
                                <td className="px-4 py-2.5 font-mono font-medium text-slate-800">
                                  {preview}
                                </td>
                                <td className="px-4 py-2.5">
                                  <input
                                    type="text"
                                    value={draft.remarks}
                                    onChange={(e) =>
                                      setScoreDrafts((prev) => ({
                                        ...prev,
                                        [stu.id]: { ...draft, remarks: e.target.value },
                                      }))
                                    }
                                    placeholder="Optional feedback"
                                    className="w-full min-w-[160px] rounded-md border border-slate-200 px-2.5 py-1 text-xs focus:border-blue-700 focus:outline-none"
                                  />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <div className="mt-4 flex justify-end">
                      <button
                        type="submit"
                        disabled={uploadingGrades}
                        className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                      >
                        <Upload className="h-4 w-4" aria-hidden="true" />
                        <span>{uploadingGrades ? 'Uploading…' : 'Upload Grades'}</span>
                      </button>
                    </div>
                  </>
                )}
              </form>
            ) : (
              <div className="mt-6 space-y-4">
                <label className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-6 py-8 text-center cursor-pointer hover:border-blue-700/60 transition-colors">
                  <Upload className="h-5 w-5 text-slate-500" aria-hidden="true" />
                  <span className="mt-2 text-sm font-medium text-slate-800">
                    Choose a CSV file to preview
                  </span>
                  <span className="mt-1 text-xs text-slate-500">
                    Columns: university_id, score, remarks
                  </span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleCsvFile}
                    className="sr-only"
                  />
                </label>

                {csvError && (
                  <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
                    {csvError}
                  </p>
                )}

                {csvPreview.length > 0 && (
                  <div className="space-y-3">
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                            <th className="px-4 py-2.5">Student ID</th>
                            <th className="px-4 py-2.5">Name</th>
                            <th className="px-4 py-2.5 text-right">Score</th>
                            <th className="px-4 py-2.5">Remarks</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {csvPreview.map((row) => (
                            <tr key={row.studentId}>
                              <td className="px-4 py-2 font-mono text-xs tabular-nums">
                                {row.universityId}
                              </td>
                              <td className="px-4 py-2 font-medium text-slate-900">
                                {row.studentName}
                              </td>
                              <td className="px-4 py-2 text-right font-mono tabular-nums">
                                {row.score}
                              </td>
                              <td className="px-4 py-2 text-slate-500">{row.remarks || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="flex justify-end gap-3">
                      <button
                        type="button"
                        onClick={() => setCsvPreview([])}
                        className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Clear
                      </button>
                      <button
                        type="button"
                        disabled={uploadingGrades}
                        onClick={handleCommitCsv}
                        className="rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 cursor-pointer disabled:opacity-60"
                      >
                        {uploadingGrades ? 'Importing…' : `Import ${csvPreview.length} Grades`}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Existing Grades Table */}
          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-6 py-4">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Uploaded Grades ({grades.length})
              </h3>
            </div>
            {grades.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-slate-500">
                No grades uploaded for {selectedCourse.code} yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                      <th className="px-6 py-3">Student</th>
                      <th className="px-4 py-3">Assessment</th>
                      <th className="px-4 py-3 text-right">Score</th>
                      <th className="px-4 py-3 text-right">Letter</th>
                      <th className="px-4 py-3">Remarks</th>
                      <th className="px-6 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {grades.map((g) => (
                      <tr key={g.id} className="hover:bg-slate-50/70">
                        <td className="px-6 py-3">
                          <p className="font-medium text-slate-900">{g.studentName}</p>
                          <p className="text-xs font-mono text-slate-500">{g.studentUniversityId}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-slate-900">{g.assessmentTitle}</p>
                          <p className="text-xs text-slate-500">{cap(g.category)}</p>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800">
                          {g.score} / {g.maxScore}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                          {g.letterGrade}
                        </td>
                        <td className="px-4 py-3 text-slate-500">{g.remarks || '—'}</td>
                        <td className="px-6 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Edit grade for ${g.studentName}`}
                              onClick={() => {
                                setEditingGrade(g);
                                setEditTitle(g.assessmentTitle);
                                setEditScore(String(g.score));
                                setEditMaxScore(String(g.maxScore));
                                setEditRemarks(g.remarks);
                              }}
                              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                            >
                              <Pencil className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete grade for ${g.studentName}`}
                              onClick={() => setDeleteTarget(g)}
                              className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Edit Grade Modal */}
      {editingGrade && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-lg">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-slate-900">Edit Grade</h3>
              <button
                type="button"
                onClick={() => setEditingGrade(null)}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-sm text-slate-500">
              {editingGrade.studentName} · {editingGrade.studentUniversityId}
            </p>
            <div className="mt-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700">Assessment Title</label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700">Score</label>
                  <input
                    type="number"
                    step="0.5"
                    value={editScore}
                    onChange={(e) => setEditScore(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">Max Score</label>
                  <input
                    type="number"
                    value={editMaxScore}
                    onChange={(e) => setEditMaxScore(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Remarks</label>
                <input
                  type="text"
                  value={editRemarks}
                  onChange={(e) => setEditRemarks(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditingGrade(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveGradeEdit}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 cursor-pointer"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>Save</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete grade entry?"
        description={`Remove "${deleteTarget?.assessmentTitle}" for ${deleteTarget?.studentName}? This will recalculate their course average and GPA.`}
        confirmLabel="Delete Grade"
        destructive
        onConfirm={handleConfirmDeleteGrade}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
