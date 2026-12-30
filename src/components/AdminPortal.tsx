import { useEffect, useState, type FormEvent } from 'react';
import {
  UserPlus,
  Search,
  Trash2,
  Pencil,
  Plus,
  Users,
  X,
  Database,
  Save,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  formatRoleLabel,
  type AdminDashboardData,
  type AttendanceRecord,
  type AuditLogRecord,
  type CourseRecord,
  type DepartmentRecord,
  type GradeRecord,
  type UserProfile,
  type UserRole,
  type UserStatus,
} from '../shared/types.ts';
import { ProfileView } from './ProfileView.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { Avatar } from './Avatar.tsx';

export type AdminSection =
  | 'overview'
  | 'users'
  | 'courses'
  | 'records'
  | 'audit'
  | 'profile';

interface AdminPortalProps {
  activeSection: AdminSection;
  profile: UserProfile;
  openCreateUserSignal: number;
  onProfileUpdated: (profile: UserProfile) => void;
  onAccountDeleted: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
  onNavigate: (section: AdminSection) => void;
}

interface RosterStudent {
  enrollmentId: number;
  studentId: number;
  universityId: string;
  fullName: string;
  email: string;
  program: string;
  academicYear: string;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatActionLabel(action: string): string {
  return action
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function AdminPortal({
  activeSection,
  profile,
  openCreateUserSignal,
  onProfileUpdated,
  onAccountDeleted,
  onNotify,
  onNavigate,
}: AdminPortalProps) {
  const [dashboard, setDashboard] = useState<AdminDashboardData | null>(null);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [attendanceRows, setAttendanceRows] = useState<AttendanceRecord[]>([]);
  const [gradeRows, setGradeRows] = useState<GradeRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [recordsTab, setRecordsTab] = useState<'attendance' | 'grades'>('grades');
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  // Filters
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Issue University ID modal
  const [issueModalOpen, setIssueModalOpen] = useState(false);
  const [newRole, setNewRole] = useState<UserRole>('student');
  const [newUnivId, setNewUnivId] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newDeptId, setNewDeptId] = useState('');
  const [newProgram, setNewProgram] = useState('');
  const [newYear, setNewYear] = useState('Year 1 · Fall 2026');
  const [newPhone, setNewPhone] = useState('');
  const [newOffice, setNewOffice] = useState('');
  const [issuing, setIssuing] = useState(false);

  // Edit user modal
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserRole, setEditUserRole] = useState<UserRole>('student');
  const [editUserDept, setEditUserDept] = useState('');
  const [editUserProgram, setEditUserProgram] = useState('');
  const [editUserYear, setEditUserYear] = useState('');
  const [editUserStatus, setEditUserStatus] = useState<UserStatus>('active');
  const [deleteUserTarget, setDeleteUserTarget] = useState<UserProfile | null>(null);

  // Department & Course forms
  const [deptCode, setDeptCode] = useState('');
  const [deptName, setDeptName] = useState('');
  const [deptDesc, setDeptDesc] = useState('');
  const [deleteDeptTarget, setDeleteDeptTarget] = useState<DepartmentRecord | null>(null);

  const [courseCode, setCourseCode] = useState('');
  const [courseTitle, setCourseTitle] = useState('');
  const [courseCredits, setCourseCredits] = useState('3');
  const [courseSemester, setCourseSemester] = useState('Fall 2026');
  const [courseSchedule, setCourseSchedule] = useState('');
  const [courseRoom, setCourseRoom] = useState('');
  const [courseDeptId, setCourseDeptId] = useState('');
  const [courseTeacherId, setCourseTeacherId] = useState('');
  const [deleteCourseTarget, setDeleteCourseTarget] = useState<CourseRecord | null>(null);

  // Roster modal
  const [rosterCourse, setRosterCourse] = useState<CourseRecord | null>(null);
  const [rosterList, setRosterList] = useState<RosterStudent[]>([]);
  const [enrollStudentId, setEnrollStudentId] = useState('');

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/admin/dashboard');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load dashboard.');
      setDashboard(data);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to load overview.');
    } finally {
      setLoading(false);
    }
  };

  const loadUsers = async (role = roleFilter, search = searchQuery) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (role !== 'all') qs.set('role', role);
      if (search.trim()) qs.set('search', search.trim());
      const res = await authFetch(`/api/admin/users?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load users.');
      setUsersList(data.users || []);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to load registry.');
    } finally {
      setLoading(false);
    }
  };

  const loadDepartmentsAndCourses = async () => {
    setLoading(true);
    try {
      const [dRes, cRes, uRes] = await Promise.all([
        authFetch('/api/admin/departments'),
        authFetch('/api/admin/courses'),
        authFetch('/api/admin/users'),
      ]);
      const [dJson, cJson, uJson] = await Promise.all([dRes.json(), cRes.json(), uRes.json()]);
      if (!dRes.ok) throw new Error(dJson.error || 'Failed to load departments.');
      if (!cRes.ok) throw new Error(cJson.error || 'Failed to load courses.');
      setDepartments(dJson.departments || []);
      setCourses(cJson.courses || []);
      setUsersList(uJson.users || []);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to load catalog.');
    } finally {
      setLoading(false);
    }
  };

  const loadRecords = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/admin/records');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load academic records.');
      setAttendanceRows(data.attendance || []);
      setGradeRows(data.grades || []);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to load records.');
    } finally {
      setLoading(false);
    }
  };

  const loadAudit = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/admin/audit-logs');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load audit log.');
      setAuditLogs(data.logs || []);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to load audit trail.');
    } finally {
      setLoading(false);
    }
  };

  const fetchNextIdPreview = async (role: UserRole) => {
    try {
      const res = await authFetch(`/api/admin/next-id?role=${role}`);
      const data = await res.json();
      if (res.ok && data.nextId) setNewUnivId(data.nextId);
    } catch {
      // Leave editable blank on transient failure
    }
  };

  useEffect(() => {
    if (activeSection === 'overview') loadDashboard();
    if (activeSection === 'users') {
      loadUsers(roleFilter, searchQuery);
      authFetch('/api/admin/departments')
        .then((r) => r.json())
        .then((d) => setDepartments(d.departments || []))
        .catch(() => {});
    }
    if (activeSection === 'courses') loadDepartmentsAndCourses();
    if (activeSection === 'records') loadRecords();
    if (activeSection === 'audit') loadAudit();
  }, [activeSection]);

  useEffect(() => {
    if (activeSection === 'users') {
      const timer = setTimeout(() => {
        loadUsers(roleFilter, searchQuery);
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [roleFilter, searchQuery]);

  useEffect(() => {
    if (openCreateUserSignal > 0) {
      openIssueModal();
    }
  }, [openCreateUserSignal]);

  const openIssueModal = async () => {
    setIssueModalOpen(true);
    setNewRole('student');
    setNewFullName('');
    setNewEmail('');
    setNewProgram('');
    setNewYear('Year 1 · Fall 2026');
    setNewPhone('');
    setNewOffice('');
    if (departments.length === 0) {
      authFetch('/api/admin/departments')
        .then((r) => r.json())
        .then((d) => setDepartments(d.departments || []))
        .catch(() => {});
    }
    await fetchNextIdPreview('student');
  };

  const handleIssueSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setIssuing(true);
    try {
      const res = await authFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          universityId: newUnivId.trim() || undefined,
          role: newRole,
          fullName: newFullName.trim(),
          email: newEmail.trim(),
          departmentId: newDeptId ? Number(newDeptId) : null,
          program: newProgram.trim(),
          academicYear: newYear.trim(),
          phone: newPhone.trim(),
          officeRoom: newOffice.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not issue University ID.');
      setIssueModalOpen(false);
      onNotify('success', `Issued ${data.user.universityId} to ${data.user.fullName}.`);
      if (activeSection === 'overview') await loadDashboard();
      else if (activeSection === 'users') await loadUsers(roleFilter, searchQuery);
      else onNavigate('users');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to issue ID.');
    } finally {
      setIssuing(false);
    }
  };

  const handleSaveUserEdit = async () => {
    if (!editingUser) return;
    try {
      const res = await authFetch(`/api/admin/users/${editingUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: editUserName.trim(),
          role: editUserRole,
          departmentId: editUserDept ? Number(editUserDept) : null,
          program: editUserProgram.trim(),
          academicYear: editUserYear.trim(),
          status: editUserStatus,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update user.');
      setEditingUser(null);
      onNotify('success', `Updated ${data.user.universityId}.`);
      await loadUsers(roleFilter, searchQuery);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteUserTarget) return;
    try {
      const res = await authFetch(`/api/admin/users/${deleteUserTarget.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete user.');
      setDeleteUserTarget(null);
      onNotify('success', `Removed ${deleteUserTarget.universityId}.`);
      await loadUsers(roleFilter, searchQuery);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleCreateDepartment = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/admin/departments', {
        method: 'POST',
        body: JSON.stringify({
          code: deptCode.trim(),
          name: deptName.trim(),
          description: deptDesc.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create department.');
      setDeptCode('');
      setDeptName('');
      setDeptDesc('');
      onNotify('success', `Created department ${data.department.code}.`);
      await loadDepartmentsAndCourses();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to create department.');
    }
  };

  const handleDeleteDepartment = async () => {
    if (!deleteDeptTarget) return;
    try {
      const res = await authFetch(`/api/admin/departments/${deleteDeptTarget.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete department.');
      setDeleteDeptTarget(null);
      onNotify('success', `Deleted department ${deleteDeptTarget.code}.`);
      await loadDepartmentsAndCourses();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleCreateCourse = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/admin/courses', {
        method: 'POST',
        body: JSON.stringify({
          code: courseCode.trim(),
          title: courseTitle.trim(),
          credits: Number.parseInt(courseCredits, 10) || 3,
          semester: courseSemester.trim(),
          schedule: courseSchedule.trim(),
          room: courseRoom.trim(),
          departmentId: courseDeptId ? Number(courseDeptId) : null,
          teacherId: courseTeacherId ? Number(courseTeacherId) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create course.');
      setCourseCode('');
      setCourseTitle('');
      setCourseSchedule('');
      setCourseRoom('');
      onNotify('success', `Created course ${data.course.code}.`);
      await loadDepartmentsAndCourses();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to create course.');
    }
  };

  const handleDeleteCourse = async () => {
    if (!deleteCourseTarget) return;
    try {
      const res = await authFetch(`/api/admin/courses/${deleteCourseTarget.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete course.');
      setDeleteCourseTarget(null);
      onNotify('success', `Deleted course ${deleteCourseTarget.code}.`);
      await loadDepartmentsAndCourses();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const openRoster = async (course: CourseRecord) => {
    setRosterCourse(course);
    setEnrollStudentId('');
    try {
      const res = await authFetch(`/api/admin/courses/${course.id}/enrollments`);
      const data = await res.json();
      if (res.ok) setRosterList(data.enrollments || []);
    } catch {
      setRosterList([]);
    }
  };

  const handleEnrollStudent = async () => {
    if (!rosterCourse || !enrollStudentId) return;
    try {
      const res = await authFetch('/api/admin/enrollments', {
        method: 'POST',
        body: JSON.stringify({
          courseId: rosterCourse.id,
          studentId: Number(enrollStudentId),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to enroll student.');
      setEnrollStudentId('');
      await openRoster(rosterCourse);
      await loadDepartmentsAndCourses();
      onNotify('success', 'Student enrolled.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Enrollment failed.');
    }
  };

  const handleUnenroll = async (studentId: number) => {
    if (!rosterCourse) return;
    try {
      const res = await authFetch(`/api/admin/enrollments/${rosterCourse.id}/${studentId}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Failed to remove student.');
      await openRoster(rosterCourse);
      await loadDepartmentsAndCourses();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to unenroll.');
    }
  };

  const handleSeedSample = async () => {
    setSeeding(true);
    try {
      const res = await authFetch('/api/admin/seed-sample', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to populate sample data.');
      onNotify('success', 'Sample departments, faculty, students, courses, attendance, and grades loaded.');
      await loadDashboard();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Sample setup failed.');
    } finally {
      setSeeding(false);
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

  const facultyOptions = usersList.filter((u) => u.role === 'teacher' && u.status === 'active');
  const studentOptions = usersList.filter(
    (u) =>
      u.role === 'student' &&
      u.status === 'active' &&
      !rosterList.some((r) => r.studentId === u.id),
  );

  return (
    <div className="space-y-8">
      {/* OVERVIEW */}
      {activeSection === 'overview' && (
        <>
          {loading && !dashboard ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[1, 2, 3, 4].map((k) => (
                <div
                  key={k}
                  className="h-24 rounded-xl border border-slate-200 bg-white animate-pulse"
                />
              ))}
            </div>
          ) : dashboard ? (
            <>
              {dashboard.stats.totalStudents === 0 && dashboard.stats.totalCourses === 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-blue-200 bg-blue-50/70 p-6">
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-900">
                      Ready to set up Meridian University
                    </h2>
                    <p className="mt-1 text-sm text-slate-600">
                      Issue University IDs manually or load sample departments, faculty, students,
                      courses, attendance sessions, and grades to explore immediately.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleSeedSample}
                    disabled={seeding}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
                  >
                    <Database className="h-4 w-4" aria-hidden="true" />
                    <span>{seeding ? 'Loading Sample Data…' : 'Load Sample Data'}</span>
                  </button>
                </div>
              )}

              <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">Enrolled Students</p>
                  <p className="mt-2 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
                    {dashboard.stats.totalStudents}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {dashboard.stats.totalAdmins} admin staff
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">Faculty & Courses</p>
                  <p className="mt-2 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
                    {dashboard.stats.totalCourses}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {dashboard.stats.totalTeachers} faculty · {dashboard.stats.totalDepartments} depts
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">Attendance Rate</p>
                  <p className="mt-2 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
                    {dashboard.stats.attendanceRate > 0
                      ? `${dashboard.stats.attendanceRate.toFixed(1)}%`
                      : '—'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">Across recorded sessions</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">Average GPA</p>
                  <p className="mt-2 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
                    {dashboard.stats.totalGradesUploaded > 0
                      ? dashboard.stats.averageGpa.toFixed(2)
                      : '—'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {dashboard.stats.totalGradesUploaded} grades uploaded
                  </p>
                </div>
              </section>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <section className="rounded-xl border border-slate-200 bg-white lg:col-span-6">
                  <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      Department Summary
                    </h3>
                    <button
                      type="button"
                      onClick={() => onNavigate('courses')}
                      className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                    >
                      Manage Catalog
                    </button>
                  </div>
                  {dashboard.departmentBreakdown.length === 0 ? (
                    <div className="px-6 py-10 text-center text-sm text-slate-500">
                      No departments created yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                            <th className="px-6 py-3">Department</th>
                            <th className="px-4 py-3 text-right">Students</th>
                            <th className="px-4 py-3 text-right">Faculty</th>
                            <th className="px-6 py-3 text-right">Courses</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {dashboard.departmentBreakdown.map((d) => (
                            <tr key={d.id}>
                              <td className="px-6 py-3">
                                <span className="font-mono text-xs font-medium text-slate-900">
                                  {d.code}
                                </span>
                                <span className="text-slate-600"> · {d.name}</span>
                              </td>
                              <td className="px-4 py-3 text-right font-mono tabular-nums">
                                {d.students}
                              </td>
                              <td className="px-4 py-3 text-right font-mono tabular-nums">
                                {d.teachers}
                              </td>
                              <td className="px-6 py-3 text-right font-mono tabular-nums">
                                {d.courses}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                <section className="rounded-xl border border-slate-200 bg-white lg:col-span-6">
                  <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      Recent Activity
                    </h3>
                    <button
                      type="button"
                      onClick={() => onNavigate('audit')}
                      className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                    >
                      View All
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {dashboard.recentLogs.length === 0 ? (
                      <div className="px-6 py-10 text-center text-sm text-slate-500">
                        No audit entries recorded yet.
                      </div>
                    ) : (
                      dashboard.recentLogs.slice(0, 6).map((log) => (
                        <div key={log.id} className="px-6 py-3.5">
                          <div className="flex items-center justify-between gap-3">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {formatActionLabel(log.action)}
                            </p>
                            <span className="text-xs text-slate-500 whitespace-nowrap shrink-0 tabular-nums">
                              {formatDateTime(log.createdAt)}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-600">{log.targetSummary}</p>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </div>
            </>
          ) : null}
        </>
      )}

      {/* UNIVERSITY ID REGISTRY */}
      {activeSection === 'users' && (
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
            <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 self-start">
              {(['all', 'student', 'teacher', 'admin'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setRoleFilter(tab)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    roleFilter === tab
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab === 'all'
                    ? 'All'
                    : tab === 'student'
                      ? 'Students'
                      : tab === 'teacher'
                        ? 'Faculty'
                        : 'Admin Staff'}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search ID, name, or email"
                  className="w-60 rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>
              <button
                type="button"
                onClick={openIssueModal}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                <span>Issue University ID</span>
              </button>
            </div>
          </div>

          {usersList.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500">
              {loading ? 'Loading directory…' : 'No matching university records found.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="px-6 py-3">University ID</th>
                    <th className="px-4 py-3">Person</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Department</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-6 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {usersList.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="px-6 py-3 font-mono text-xs font-medium text-slate-900 tabular-nums whitespace-nowrap">
                        {u.universityId}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <Avatar src={u.avatarUrl} name={u.fullName} size="sm" />
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 truncate">{u.fullName}</p>
                            <p className="text-xs text-slate-500 truncate">{u.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                        {formatRoleLabel(u.role)}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {u.departmentCode ? `${u.departmentCode} · ${u.program || u.departmentName}` : u.program || '—'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={
                            u.status === 'active'
                              ? 'text-green-700 font-medium'
                              : 'text-red-700 font-medium'
                          }
                        >
                          {u.status === 'active' ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-6 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Edit ${u.fullName}`}
                            onClick={() => {
                              setEditingUser(u);
                              setEditUserName(u.fullName);
                              setEditUserRole(u.role);
                              setEditUserDept(u.departmentId ? String(u.departmentId) : '');
                              setEditUserProgram(u.program);
                              setEditUserYear(u.academicYear);
                              setEditUserStatus(u.status);
                            }}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>
                          {u.id !== profile.id && (
                            <button
                              type="button"
                              aria-label={`Delete ${u.fullName}`}
                              onClick={() => setDeleteUserTarget(u)}
                              className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* DEPARTMENTS & COURSES */}
      {activeSection === 'courses' && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Create Department */}
            <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Add Department
              </h3>
              <form onSubmit={handleCreateDepartment} className="mt-4 space-y-4">
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Code</label>
                    <input
                      type="text"
                      required
                      value={deptCode}
                      onChange={(e) => setDeptCode(e.target.value)}
                      placeholder="CS"
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono uppercase"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-xs font-medium text-slate-700">Department Name</label>
                    <input
                      type="text"
                      required
                      value={deptName}
                      onChange={(e) => setDeptName(e.target.value)}
                      placeholder="Computer Science"
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Description</label>
                  <input
                    type="text"
                    value={deptDesc}
                    onChange={(e) => setDeptDesc(e.target.value)}
                    placeholder="Academic focus areas"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Create Department</span>
                </button>
              </form>

              <div className="mt-6 border-t border-slate-100 pt-4 divide-y divide-slate-100">
                {departments.map((d) => (
                  <div key={d.id} className="flex items-center justify-between py-2.5 text-sm">
                    <div className="min-w-0">
                      <span className="font-mono text-xs font-medium text-slate-900">{d.code}</span>
                      <span className="text-slate-700"> · {d.name}</span>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {d.userCount ?? 0} members · {d.courseCount ?? 0} courses
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete ${d.name}`}
                      onClick={() => setDeleteDeptTarget(d)}
                      className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer shrink-0"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </section>

            {/* Create Course */}
            <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Create Course
              </h3>
              <form onSubmit={handleCreateCourse} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Course Code</label>
                  <input
                    type="text"
                    required
                    value={courseCode}
                    onChange={(e) => setCourseCode(e.target.value)}
                    placeholder="CS-401"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Course Title</label>
                  <input
                    type="text"
                    required
                    value={courseTitle}
                    onChange={(e) => setCourseTitle(e.target.value)}
                    placeholder="Operating Systems"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Department</label>
                  <select
                    value={courseDeptId}
                    onChange={(e) => setCourseDeptId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">None</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.code} — {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Assigned Faculty</label>
                  <select
                    value={courseTeacherId}
                    onChange={(e) => setCourseTeacherId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Unassigned</option>
                    {facultyOptions.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.fullName} ({f.universityId})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Semester</label>
                  <input
                    type="text"
                    required
                    value={courseSemester}
                    onChange={(e) => setCourseSemester(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Credits</label>
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={courseCredits}
                      onChange={(e) => setCourseCredits(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Room</label>
                    <input
                      type="text"
                      value={courseRoom}
                      onChange={(e) => setCourseRoom(e.target.value)}
                      placeholder="B-204"
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div className="sm:col-span-2 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div className="flex-1">
                    <label className="block text-xs font-medium text-slate-700">Schedule</label>
                    <input
                      type="text"
                      value={courseSchedule}
                      onChange={(e) => setCourseSchedule(e.target.value)}
                      placeholder="Mon / Wed · 10:00–11:30"
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>Add Course</span>
                  </button>
                </div>
              </form>
            </section>
          </div>

          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-6 py-4">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Active Course Catalog ({courses.length})
              </h3>
            </div>
            {courses.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-slate-500">
                No courses created yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                      <th className="px-6 py-3">Course</th>
                      <th className="px-4 py-3">Instructor</th>
                      <th className="px-4 py-3">Schedule</th>
                      <th className="px-4 py-3 text-right">Enrolled</th>
                      <th className="px-6 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {courses.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70">
                        <td className="px-6 py-3.5">
                          <p className="font-medium text-slate-900">{c.title}</p>
                          <p className="text-xs font-mono text-slate-500">
                            {c.code} · {c.credits} cr · {c.semester}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-slate-700">
                          {c.teacherName || 'Unassigned'}
                        </td>
                        <td className="px-4 py-3.5 text-slate-600">
                          {c.schedule || 'TBA'}
                          {c.room ? ` · ${c.room}` : ''}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-800">
                          {c.enrollmentCount ?? 0}
                        </td>
                        <td className="px-6 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openRoster(c)}
                              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              <Users className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Roster</span>
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${c.code}`}
                              onClick={() => setDeleteCourseTarget(c)}
                              className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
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

      {/* ACADEMIC RECORDS OVERSIGHT */}
      {activeSection === 'records' && (
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
            <h3 className="font-display text-base font-semibold text-slate-900">
              University Academic Records
            </h3>
            <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 self-start">
              <button
                type="button"
                onClick={() => setRecordsTab('grades')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  recordsTab === 'grades'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Grades ({gradeRows.length})
              </button>
              <button
                type="button"
                onClick={() => setRecordsTab('attendance')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  recordsTab === 'attendance'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Attendance ({attendanceRows.length})
              </button>
            </div>
          </div>

          {recordsTab === 'grades' ? (
            gradeRows.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-slate-500">
                No grades uploaded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                      <th className="px-6 py-3">Course</th>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3">Assessment</th>
                      <th className="px-4 py-3 text-right">Score</th>
                      <th className="px-6 py-3 text-right">Letter</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {gradeRows.map((g) => (
                      <tr key={g.id}>
                        <td className="px-6 py-3 font-mono text-xs font-medium text-slate-900">
                          {g.courseCode}
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-medium text-slate-900">{g.studentName}</span>
                          <span className="text-xs font-mono text-slate-500">
                            {' '}
                            · {g.studentUniversityId}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-700">{g.assessmentTitle}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {g.score} / {g.maxScore}
                        </td>
                        <td className="px-6 py-3 text-right font-mono font-semibold text-slate-900">
                          {g.letterGrade}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : attendanceRows.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-500">
              No attendance sessions recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="px-6 py-3">Date</th>
                    <th className="px-4 py-3">Course</th>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-6 py-3">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {attendanceRows.map((a) => (
                    <tr key={a.id}>
                      <td className="px-6 py-3 font-mono tabular-nums text-slate-800">
                        {a.sessionDate}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-medium text-slate-900">
                        {a.courseCode}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-medium text-slate-900">{a.studentName}</span>
                        <span className="text-xs font-mono text-slate-500">
                          {' '}
                          · {a.studentUniversityId}
                        </span>
                      </td>
                      <td
                        className={`px-4 py-3 font-medium ${
                          a.status === 'present'
                            ? 'text-green-700'
                            : a.status === 'absent'
                              ? 'text-red-700'
                              : a.status === 'late'
                                ? 'text-amber-700'
                                : 'text-blue-700'
                        }`}
                      >
                        {a.status.charAt(0).toUpperCase() + a.status.slice(1)}
                      </td>
                      <td className="px-6 py-3 text-slate-500">{a.remarks || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* AUDIT LOG */}
      {activeSection === 'audit' && (
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-6 py-4">
            <h3 className="font-display text-base font-semibold text-slate-900">
              System Audit Log
            </h3>
          </div>
          {auditLogs.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-500">
              No activity recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="px-6 py-3">Timestamp</th>
                    <th className="px-4 py-3">Actor</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-6 py-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-6 py-3 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                        {formatDateTime(log.createdAt)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="font-medium text-slate-900">{log.actorName}</span>
                        <span className="text-xs text-slate-500">
                          {' '}
                          · {formatRoleLabel(log.actorRole)}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800 whitespace-nowrap">
                        {formatActionLabel(log.action)}
                      </td>
                      <td className="px-6 py-3 text-slate-600">{log.targetSummary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* ISSUE UNIVERSITY ID MODAL */}
      {issueModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  Issue University ID
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  Only Admin Staff can create official IDs. Pre-linked emails activate automatically
                  when the user signs in.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIssueModalOpen(false)}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleIssueSubmit} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-sm font-medium text-slate-700">Role</label>
                <select
                  value={newRole}
                  onChange={(e) => {
                    const r = e.target.value as UserRole;
                    setNewRole(r);
                    fetchNextIdPreview(r);
                    setNewYear(
                      r === 'student'
                        ? 'Year 1 · Fall 2026'
                        : r === 'teacher'
                          ? 'Faculty Member'
                          : 'Administration',
                    );
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="student">Student</option>
                  <option value="teacher">Faculty (Teacher)</option>
                  <option value="admin">Admin Staff</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">University ID</label>
                <input
                  type="text"
                  value={newUnivId}
                  onChange={(e) => setNewUnivId(e.target.value)}
                  placeholder="Auto-generated"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono uppercase tabular-nums"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-sm font-medium text-slate-700">Full Name</label>
                <input
                  type="text"
                  required
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                  placeholder="Full legal name"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-sm font-medium text-slate-700">Google Email Address</label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="student@university.edu"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">Department</label>
                <select
                  value={newDeptId}
                  onChange={(e) => setNewDeptId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Unassigned</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code} — {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">Program / Title</label>
                <input
                  type="text"
                  value={newProgram}
                  onChange={(e) => setNewProgram(e.target.value)}
                  placeholder={newRole === 'student' ? 'B.Sc. Computer Science' : 'Assistant Professor'}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">Standing / Year</label>
                <input
                  type="text"
                  value={newYear}
                  onChange={(e) => setNewYear(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">
                  {newRole === 'student' ? 'Phone (Optional)' : 'Office Room'}
                </label>
                <input
                  type="text"
                  value={newRole === 'student' ? newPhone : newOffice}
                  onChange={(e) =>
                    newRole === 'student' ? setNewPhone(e.target.value) : setNewOffice(e.target.value)
                  }
                  placeholder={newRole === 'student' ? '+1 (555) 000-0000' : 'Hall 204'}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>

              <div className="sm:col-span-2 flex justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setIssueModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={issuing}
                  className="rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 cursor-pointer disabled:opacity-60"
                >
                  {issuing ? 'Issuing ID…' : 'Issue University ID'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT USER MODAL */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-lg">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-slate-900">
                Edit {editingUser.universityId}
              </h3>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700">Full Name</label>
                <input
                  type="text"
                  value={editUserName}
                  onChange={(e) => setEditUserName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700">Role</label>
                  <select
                    value={editUserRole}
                    disabled={editingUser.id === profile.id}
                    onChange={(e) => setEditUserRole(e.target.value as UserRole)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm disabled:bg-slate-100"
                  >
                    <option value="student">Student</option>
                    <option value="teacher">Faculty</option>
                    <option value="admin">Admin Staff</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">Status</label>
                  <select
                    value={editUserStatus}
                    disabled={editingUser.id === profile.id}
                    onChange={(e) => setEditUserStatus(e.target.value as UserStatus)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm disabled:bg-slate-100"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Department</label>
                <select
                  value={editUserDept}
                  onChange={(e) => setEditUserDept(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Unassigned</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code} — {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Program / Title</label>
                <input
                  type="text"
                  value={editUserProgram}
                  onChange={(e) => setEditUserProgram(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Academic Year</label>
                <input
                  type="text"
                  value={editUserYear}
                  onChange={(e) => setEditUserYear(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveUserEdit}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 cursor-pointer"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>Save</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* COURSE ROSTER MODAL */}
      {rosterCourse && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-lg max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  {rosterCourse.code} Roster
                </h3>
                <p className="text-sm text-slate-500">{rosterCourse.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setRosterCourse(null)}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Close roster"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 flex items-center gap-2">
              <select
                value={enrollStudentId}
                onChange={(e) => setEnrollStudentId(e.target.value)}
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">Select student to enroll…</option>
                {studentOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.universityId} — {s.fullName}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!enrollStudentId}
                onClick={handleEnrollStudent}
                className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                Enroll
              </button>
            </div>

            <div className="mt-5 divide-y divide-slate-100 border-t border-slate-100">
              {rosterList.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">
                  No students enrolled in this course yet.
                </p>
              ) : (
                rosterList.map((r) => (
                  <div key={r.studentId} className="flex items-center justify-between py-3 text-sm">
                    <div>
                      <p className="font-medium text-slate-900">{r.fullName}</p>
                      <p className="text-xs font-mono text-slate-500">
                        {r.universityId} · {r.email}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleUnenroll(r.studentId)}
                      className="text-xs font-medium text-red-700 hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteUserTarget)}
        title="Delete university user?"
        description={`Permanently remove ${deleteUserTarget?.universityId} (${deleteUserTarget?.fullName}) and linked records from the database?`}
        confirmLabel="Delete User"
        destructive
        onConfirm={handleDeleteUser}
        onCancel={() => setDeleteUserTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteDeptTarget)}
        title="Delete department?"
        description={`Remove department ${deleteDeptTarget?.code} (${deleteDeptTarget?.name})? Linked users and courses will be set to unassigned.`}
        confirmLabel="Delete Department"
        destructive
        onConfirm={handleDeleteDepartment}
        onCancel={() => setDeleteDeptTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteCourseTarget)}
        title="Delete course?"
        description={`Remove ${deleteCourseTarget?.code} (${deleteCourseTarget?.title}) along with its enrollments, attendance logs, and grades?`}
        confirmLabel="Delete Course"
        destructive
        onConfirm={handleDeleteCourse}
        onCancel={() => setDeleteCourseTarget(null)}
      />
    </div>
  );
}
