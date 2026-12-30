import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { StudentDashboardData, UserProfile } from '../shared/types.ts';
import { ProfileView } from './ProfileView.tsx';

interface StudentPortalProps {
  activeSection: 'dashboard' | 'profile';
  profile: UserProfile;
  onProfileUpdated: (profile: UserProfile) => void;
  onAccountDeleted: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

const ATTENDANCE_TEXT_CLASS: Record<string, string> = {
  present: 'text-green-700 font-medium',
  late: 'text-amber-700 font-medium',
  excused: 'text-blue-700 font-medium',
  absent: 'text-red-700 font-medium',
};

function formatStatus(status: string): string {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export function StudentPortal({
  activeSection,
  profile,
  onProfileUpdated,
  onAccountDeleted,
  onNotify,
}: StudentPortalProps) {
  const [data, setData] = useState<StudentDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [recordTab, setRecordTab] = useState<'grades' | 'attendance'>('grades');

  const loadDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/student/dashboard');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load student dashboard.');
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeSection === 'dashboard') {
      loadDashboard();
    }
  }, [activeSection]);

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

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((k) => (
            <div
              key={k}
              className="h-24 rounded-xl border border-slate-200 bg-white animate-pulse"
            />
          ))}
        </div>
        <div className="h-64 rounded-xl border border-slate-200 bg-white animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6">
        <p className="text-sm font-medium text-red-800">{error}</p>
        <button
          type="button"
          onClick={loadDashboard}
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-white border border-red-200 px-4 py-2 text-sm font-medium text-red-800 hover:bg-red-100 cursor-pointer"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-8">
      {/* Student Identity Summary */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <p className="text-sm text-slate-500">
            Student Dashboard · <span className="font-mono text-slate-800 tabular-nums">{data.profile.universityId}</span>
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900">
            {data.profile.fullName}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {data.profile.program || 'Enrolled Student'}
            {data.profile.departmentName ? ` · ${data.profile.departmentName}` : ''}
            {data.profile.academicYear ? ` · ${data.profile.academicYear}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={loadDashboard}
          className="inline-flex items-center gap-2 self-start sm:self-auto rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </section>

      {/* KPI Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Enrolled Courses</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
            {data.summary.enrolledCourses}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {data.summary.totalCredits} credit hours
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Attendance Rate</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
            {data.attendance.length > 0 ? `${data.summary.attendanceRate.toFixed(1)}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {data.summary.presentCount} present · {data.summary.absentCount} absent
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Cumulative GPA</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
            {data.summary.gpa !== null ? data.summary.gpa.toFixed(2) : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">4.0 academic scale</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Published Grades</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
            {data.summary.gradedItems}
          </p>
          <p className="mt-1 text-xs text-slate-500">Across active courses</p>
        </div>
      </section>

      {/* Enrolled Courses Table */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-6 py-4">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Enrolled Courses
          </h3>
        </div>
        {data.courses.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-500">
            No courses have been assigned to your enrollment yet. Contact Admin Staff for course
            registration.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="px-6 py-3">Course</th>
                  <th className="px-4 py-3">Instructor</th>
                  <th className="px-4 py-3">Schedule</th>
                  <th className="px-4 py-3 text-right">Credits</th>
                  <th className="px-4 py-3 text-right">Attendance</th>
                  <th className="px-6 py-3 text-right">Current Grade</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.courses.map((course) => (
                  <tr key={course.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-6 py-3.5">
                      <p className="font-medium text-slate-900">{course.title}</p>
                      <p className="text-xs text-slate-500 font-mono">
                        {course.code} · {course.semester}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">
                      {course.teacherName || 'Unassigned'}
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">
                      <span>{course.schedule || 'TBA'}</span>
                      {course.room && <span className="text-slate-400"> · {course.room}</span>}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-700">
                      {course.credits}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-700">
                      {course.totalSessions > 0 ? `${course.attendanceRate.toFixed(1)}%` : '—'}
                    </td>
                    <td className="px-6 py-3.5 text-right font-mono tabular-nums font-medium text-slate-900">
                      {course.letterGrade
                        ? `${course.letterGrade} (${course.averagePercent?.toFixed(1)}%)`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Grades / Attendance Segmented View */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Academic History
          </h3>
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 self-start">
            <button
              type="button"
              onClick={() => setRecordTab('grades')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                recordTab === 'grades'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Grades ({data.grades.length})
            </button>
            <button
              type="button"
              onClick={() => setRecordTab('attendance')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                recordTab === 'attendance'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Attendance ({data.attendance.length})
            </button>
          </div>
        </div>

        {recordTab === 'grades' ? (
          data.grades.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-500">
              No grades have been uploaded by faculty yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="px-6 py-3">Course</th>
                    <th className="px-4 py-3">Assessment</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3 text-right">Score</th>
                    <th className="px-4 py-3 text-right">Grade</th>
                    <th className="px-6 py-3">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.grades.map((g) => (
                    <tr key={g.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-6 py-3">
                        <span className="font-mono text-xs text-slate-900 font-medium">
                          {g.courseCode}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {g.assessmentTitle}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{formatStatus(g.category)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800">
                        {g.score} / {g.maxScore}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {g.letterGrade}
                      </td>
                      <td className="px-6 py-3 text-slate-500">{g.remarks || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : data.attendance.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-500">
            No attendance sessions have been recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="px-6 py-3">Date</th>
                  <th className="px-4 py-3">Course</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-6 py-3">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.attendance.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-6 py-3 font-mono tabular-nums text-slate-800">
                      {a.sessionDate}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-mono text-xs font-medium text-slate-900">
                        {a.courseCode}
                      </span>
                      <span className="text-slate-500"> · {a.courseTitle}</span>
                    </td>
                    <td className={`px-4 py-3 ${ATTENDANCE_TEXT_CLASS[a.status] ?? 'text-slate-700'}`}>
                      {formatStatus(a.status)}
                    </td>
                    <td className="px-6 py-3 text-slate-500">{a.remarks || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
