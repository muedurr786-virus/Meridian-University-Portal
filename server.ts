import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import {
  requireFirebaseAuth,
  requireRole,
  requireUniversityUser,
  resolveAndBindUniversityUser,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  adminDeleteUser,
  adminUpdateUser,
  bulkInsertGrades,
  claimInitialAdmin,
  clearOwnProfileDetails,
  createCourse,
  createDepartment,
  createUniversityUser,
  deleteCourse,
  deleteDepartment,
  deleteGradeEntry,
  enrollStudent,
  getAdminDashboard,
  getAttendanceForCourse,
  getCourseById,
  getCourseEnrollments,
  getGradeById,
  getGradesForCourse,
  getNextUniversityId,
  getStudentDashboard,
  getTeacherCourses,
  getUserProfileById,
  hasAnyAdminAccount,
  listAllAttendanceAndGradesForAdmin,
  listAllUsers,
  listAuditLogs,
  listCourses,
  listDepartmentsWithCounts,
  logAudit,
  seedSampleUniversityData,
  unenrollStudent,
  updateGradeEntry,
  updateOwnProfileDetails,
  upsertCourseAttendance,
} from './src/db/university.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '2mb' }));

// Parse positive integer route params safely
function parseIdParam(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number.parseInt(raw, 10);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

// Validation schemas
const roleEnum = z.enum(['admin', 'teacher', 'student']);
const statusEnum = z.enum(['active', 'inactive']);
const attendanceStatusEnum = z.enum(['present', 'absent', 'late', 'excused']);
const gradeCategoryEnum = z.enum(['exam', 'assignment', 'quiz', 'lab', 'project']);

const createDepartmentSchema = z.object({
  code: z.string().trim().min(2).max(12).regex(/^[A-Za-z0-9-]+$/),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(400).optional().default(''),
});

const createUserSchema = z.object({
  universityId: z.string().trim().max(32).optional(),
  email: z.string().trim().email().max(160),
  role: roleEnum,
  fullName: z.string().trim().min(2).max(120),
  departmentId: z.number().int().positive().nullable().optional().default(null),
  program: z.string().trim().max(140).optional().default(''),
  academicYear: z.string().trim().max(80).optional().default(''),
  phone: z.string().trim().max(40).optional().default(''),
  officeRoom: z.string().trim().max(80).optional().default(''),
});

const adminUpdateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  role: roleEnum.optional(),
  departmentId: z.number().int().positive().nullable().optional(),
  program: z.string().trim().max(140).optional(),
  academicYear: z.string().trim().max(80).optional(),
  status: statusEnum.optional(),
  phone: z.string().trim().max(40).optional(),
  officeRoom: z.string().trim().max(80).optional(),
});

const ownProfileUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  address: z.string().trim().max(240).optional(),
  dateOfBirth: z.string().trim().max(20).optional(),
  emergencyContact: z.string().trim().max(160).optional(),
  officeRoom: z.string().trim().max(80).optional(),
  bio: z.string().trim().max(600).optional(),
});

const createCourseSchema = z.object({
  code: z.string().trim().min(2).max(20).regex(/^[A-Za-z0-9-]+$/),
  title: z.string().trim().min(2).max(160),
  credits: z.number().int().min(1).max(12).default(3),
  semester: z.string().trim().min(2).max(40),
  schedule: z.string().trim().max(100).optional().default(''),
  room: z.string().trim().max(60).optional().default(''),
  departmentId: z.number().int().positive().nullable().optional().default(null),
  teacherId: z.number().int().positive().nullable().optional().default(null),
});

const enrollmentSchema = z.object({
  courseId: z.number().int().positive(),
  studentId: z.number().int().positive(),
});

const attendanceSaveSchema = z.object({
  courseId: z.number().int().positive(),
  sessionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  records: z
    .array(
      z.object({
        studentId: z.number().int().positive(),
        status: attendanceStatusEnum,
        remarks: z.string().trim().max(200).optional().default(''),
      }),
    )
    .min(1)
    .max(500),
});

const gradeBulkSchema = z.object({
  courseId: z.number().int().positive(),
  items: z
    .array(
      z.object({
        studentId: z.number().int().positive(),
        assessmentTitle: z.string().trim().min(2).max(120),
        category: gradeCategoryEnum.default('exam'),
        score: z.number().finite().min(0).max(1000),
        maxScore: z.number().finite().gt(0).max(1000).default(100),
        remarks: z.string().trim().max(240).optional().default(''),
      }),
    )
    .min(1)
    .max(500),
});

const gradeUpdateSchema = z.object({
  assessmentTitle: z.string().trim().min(2).max(120).optional(),
  category: gradeCategoryEnum.optional(),
  score: z.number().finite().min(0).max(1000).optional(),
  maxScore: z.number().finite().gt(0).max(1000).optional(),
  remarks: z.string().trim().max(240).optional(),
});

// ---------------------------------------------------------------------------
// Public Auth Status & Session Resolution
// ---------------------------------------------------------------------------

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/auth/bootstrap-status', async (_req, res) => {
  try {
    const hasAdmin = await hasAnyAdminAccount();
    res.json({ needsInitialAdmin: !hasAdmin });
  } catch (error) {
    console.error('bootstrap-status failed:', error);
    res.status(500).json({ error: 'Unable to check university setup status.' });
  }
});

app.post('/api/auth/claim-admin', requireFirebaseAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.firebaseUser!.uid;
    const email = req.firebaseUser!.email ?? '';
    const fullName = req.firebaseUser!.name ?? '';
    if (!email) {
      res.status(400).json({ error: 'Verified email address is required to claim admin access.' });
      return;
    }
    const profile = await claimInitialAdmin({ uid, email, fullName });
    res.status(201).json({ user: profile });
  } catch (error) {
    if (error instanceof Error && error.message === 'ADMIN_ALREADY_EXISTS') {
      res.status(403).json({
        error: 'An administrator account already exists. Ask Admin Staff to issue your University ID.',
      });
      return;
    }
    console.error('claim-admin failed:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Setup failed.' });
  }
});

app.get('/api/auth/me', requireFirebaseAuth, async (req: AuthRequest, res) => {
  const uid = req.firebaseUser!.uid;
  const email = (req.firebaseUser!.email ?? '').trim().toLowerCase();
  try {
    const hasAdmin = await hasAnyAdminAccount();
    if (!hasAdmin) {
      res.json({ status: 'needs_initial_admin', email, name: req.firebaseUser!.name ?? '' });
      return;
    }

    const resolved = await resolveAndBindUniversityUser(uid, email);
    if (!resolved.ok) {
      res.status(resolved.status).json({ error: resolved.error, code: resolved.code });
      return;
    }

    const profile = await getUserProfileById(resolved.user.id);
    if (!profile) {
      res.status(404).json({ error: 'University profile not found.' });
      return;
    }
    res.json({ status: 'authenticated', user: profile });
  } catch (error) {
    console.error('/api/auth/me failed:', error);
    res.status(500).json({ error: 'Failed to load profile session.' });
  }
});

// ---------------------------------------------------------------------------
// Authenticated Self-Profile Endpoints (All Roles — Strict Allowlist)
// ---------------------------------------------------------------------------

app.get('/api/profile', requireFirebaseAuth, requireUniversityUser, async (req: AuthRequest, res) => {
  try {
    const profile = await getUserProfileById(req.appUser!.id);
    if (!profile) {
      res.status(404).json({ error: 'Profile not found.' });
      return;
    }
    res.json({ profile });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load profile.' });
  }
});

app.patch('/api/profile', requireFirebaseAuth, requireUniversityUser, async (req: AuthRequest, res) => {
  const parsed = ownProfileUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile details provided.', details: parsed.error.flatten() });
    return;
  }
  try {
    const safeUpdates = { ...parsed.data };
    if (req.appUser!.role === 'student') {
      delete safeUpdates.officeRoom;
    }
    const updated = await updateOwnProfileDetails(req.appUser!.id, safeUpdates);
    if (!updated) {
      res.status(404).json({ error: 'Profile not found.' });
      return;
    }
    await logAudit({
      actorId: req.appUser!.id,
      actorName: updated.fullName,
      actorRole: req.appUser!.role,
      action: 'UPDATE_PROFILE',
      targetSummary: `Updated personal profile details for ${updated.universityId}`,
    });
    res.json({ profile: updated });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update profile.' });
  }
});

app.delete('/api/profile/details', requireFirebaseAuth, requireUniversityUser, async (req: AuthRequest, res) => {
  try {
    const cleared = await clearOwnProfileDetails(req.appUser!.id);
    if (!cleared) {
      res.status(404).json({ error: 'Profile not found.' });
      return;
    }
    await logAudit({
      actorId: req.appUser!.id,
      actorName: cleared.fullName,
      actorRole: req.appUser!.role,
      action: 'CLEAR_PROFILE_DETAILS',
      targetSummary: `Deleted optional personal details on ${cleared.universityId}`,
    });
    res.json({ profile: cleared });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to clear profile details.' });
  }
});

app.delete('/api/profile/account', requireFirebaseAuth, requireUniversityUser, requireRole('student'), async (req: AuthRequest, res) => {
  try {
    const deleted = await adminDeleteUser(req.appUser!.id);
    if (!deleted) {
      res.status(404).json({ error: 'Student account not found.' });
      return;
    }
    await logAudit({
      actorId: null,
      actorName: deleted.fullName,
      actorRole: deleted.role,
      action: 'STUDENT_DELETE_OWN_PROFILE',
      targetSummary: `Student removed profile record ${deleted.universityId}`,
    });
    res.json({ deleted: true, universityId: deleted.universityId });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete profile.' });
  }
});

// ---------------------------------------------------------------------------
// Admin-Only Endpoints (STRICT RBAC: requireRole('admin'))
// Only Admin Staff can create University IDs, manage users, departments, courses
// ---------------------------------------------------------------------------

app.get('/api/admin/dashboard', requireFirebaseAuth, requireUniversityUser, requireRole('admin'), async (_req, res) => {
  try {
    const dashboard = await getAdminDashboard();
    res.json(dashboard);
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load admin dashboard.' });
  }
});

app.get('/api/admin/next-id', requireFirebaseAuth, requireUniversityUser, requireRole('admin'), async (req, res) => {
  const roleParsed = roleEnum.safeParse(req.query.role ?? 'student');
  if (!roleParsed.success) {
    res.status(400).json({ error: 'Invalid role parameter.' });
    return;
  }
  try {
    const nextId = await getNextUniversityId(roleParsed.data);
    res.json({ nextId });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to generate ID preview.' });
  }
});

app.get('/api/admin/users', requireFirebaseAuth, requireUniversityUser, requireRole('admin'), async (req, res) => {
  const role = typeof req.query.role === 'string' ? req.query.role : 'all';
  const search = typeof req.query.search === 'string' ? req.query.search : '';
  const deptRaw = typeof req.query.departmentId === 'string' ? parseIdParam(req.query.departmentId) : null;
  try {
    const rows = await listAllUsers({
      role,
      search,
      departmentId: deptRaw ?? undefined,
    });
    res.json({ users: rows });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load users.' });
  }
});

app.post('/api/admin/users', requireFirebaseAuth, requireUniversityUser, requireRole('admin'), async (req: AuthRequest, res) => {
  const parsed = createUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid user ID registration payload.', details: parsed.error.flatten() });
    return;
  }
  try {
    const created = await createUniversityUser({
      ...parsed.data,
      createdById: req.appUser!.id,
    });
    await logAudit({
      actorId: req.appUser!.id,
      actorName: req.appUser!.fullName,
      actorRole: req.appUser!.role,
      action: 'ISSUE_UNIVERSITY_ID',
      targetSummary: `Issued ${created.universityId} (${created.role}) to ${created.fullName} <${created.email}>`,
    });
    res.status(201).json({ user: created });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to create university ID.';
    const status = message.includes('already exists') ? 409 : 500;
    res.status(status).json({ error: message });
  }
});

app.patch('/api/admin/users/:id', requireFirebaseAuth, requireUniversityUser, requireRole('admin'), async (req: AuthRequest, res) => {
  const targetId = parseIdParam(String(req.params.id));
  if (!targetId) {
    res.status(400).json({ error: 'Invalid user identifier.' });
    return;
  }
  const parsed = adminUpdateUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid user update data.', details: parsed.error.flatten() });
    return;
  }
  // Prevent self-demotion or self-deactivation to avoid locking out the admin console
  if (targetId === req.appUser!.id) {
    if (parsed.data.role && parsed.data.role !== 'admin') {
      res.status(400).json({ error: 'You cannot revoke your own administrator role.' });
      return;
    }
    if (parsed.data.status === 'inactive') {
      res.status(400).json({ error: 'You cannot deactivate your own active administrator account.' });
      return;
    }
  }
  try {
    const updated = await adminUpdateUser(targetId, parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'User record not found.' });
      return;
    }
    await logAudit({
      actorId: req.appUser!.id,
      actorName: req.appUser!.fullName,
      actorRole: req.appUser!.role,
      action: 'UPDATE_USER_RECORD',
      targetSummary: `Updated ${updated.universityId} (${updated.fullName})`,
    });
    res.json({ user: updated });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update user.' });
  }
});

app.delete('/api/admin/users/:id', requireFirebaseAuth, requireUniversityUser, requireRole('admin'), async (req: AuthRequest, res) => {
  const targetId = parseIdParam(String(req.params.id));
  if (!targetId) {
    res.status(400).json({ error: 'Invalid user identifier.' });
    return;
  }
  if (targetId === req.appUser!.id) {
    res.status(400).json({ error: 'You cannot delete your own active administrator account.' });
    return;
  }
  try {
    const deleted = await adminDeleteUser(targetId);
    if (!deleted) {
      res.status(404).json({ error: 'User record not found.' });
      return;
    }
    await logAudit({
      actorId: req.appUser!.id,
      actorName: req.appUser!.fullName,
      actorRole: req.appUser!.role,
      action: 'DELETE_USER',
      targetSummary: `Removed ${deleted.universityId} (${deleted.fullName})`,
    });
    res.json({ deleted });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete user.' });
  }
});

app.get('/api/admin/departments', requireFirebaseAuth, requireUniversityUser, requireRole('admin'), async (_req, res) => {
  try {
    const rows = await listDepartmentsWithCounts();
    res.json({ departments: rows });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load departments.' });
  }
});

app.post('/api/admin/departments', requireFirebaseAuth, requireUniversityUser, requireRole('admin'), async (req: AuthRequest, res) => {
  const parsed = createDepartmentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid department details.', details: parsed.error.flatten() });
    return;
  }
  try {
    const created = await createDepartment(parsed.data);
    await logAudit({
      actorId: req.appUser!.id,
      actorName: req.appUser!.fullName,
      actorRole: req.appUser!.role,
      action: 'CREATE_DEPARTMENT',
      targetSummary: `Created department ${created.code} — ${created.name}`,
    });
    res.status(201).json({ department: created });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to create department.';
    res.status(message.includes('already exists') ? 409 : 500).json({ error: message });
  }
});

app.delete('/api/admin/departments/:id', requireFirebaseAuth, requireUniversityUser, requireRole('admin'), async (req: AuthRequest, res) => {
  const id = parseIdParam(String(req.params.id));
  if (!id) {
    res.status(400).json({ error: 'Invalid department identifier.' });
    return;
  }
  try {
    const deleted = await deleteDepartment(id);
    if (!deleted) {
      res.status(404).json({ error: 'Department not found.' });
      return;
    }
    await logAudit({
      actorId: req.appUser!.id,
      actorName: req.appUser!.fullName,
      actorRole: req.appUser!.role,
      action: 'DELETE_DEPARTMENT',
      targetSummary: `Deleted department ${deleted.code} — ${deleted.name}`,
    });
    res.json({ deleted });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete department.' });
  }
});

app.get('/api/admin/courses', requireFirebaseAuth, requireUniversityUser, requireRole('admin'), async (_req, res) => {
  try {
    const rows = await listCourses();
    res.json({ courses: rows });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load courses.' });
  }
});

app.post('/api/admin/courses', requireFirebaseAuth, requireUniversityUser, requireRole('admin'), async (req: AuthRequest, res) => {
  const parsed = createCourseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid course details.', details: parsed.error.flatten() });
    return;
  }
  try {
    const created = await createCourse(parsed.data);
    await logAudit({
      actorId: req.appUser!.id,
      actorName: req.appUser!.fullName,
      actorRole: req.appUser!.role,
      action: 'CREATE_COURSE',
      targetSummary: `Created course ${created.code} — ${created.title}`,
    });
    res.status(201).json({ course: created });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to create course.';
    res.status(message.includes('already exists') ? 409 : 500).json({ error: message });
  }
});

app.delete('/api/admin/courses/:id', requireFirebaseAuth, requireUniversityUser, requireRole('admin'), async (req: AuthRequest, res) => {
  const id = parseIdParam(String(req.params.id));
  if (!id) {
    res.status(400).json({ error: 'Invalid course identifier.' });
    return;
  }
  try {
    const deleted = await deleteCourse(id);
    if (!deleted) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    await logAudit({
      actorId: req.appUser!.id,
      actorName: req.appUser!.fullName,
      actorRole: req.appUser!.role,
      action: 'DELETE_COURSE',
      targetSummary: `Deleted course ${deleted.code} — ${deleted.title}`,
    });
    res.json({ deleted });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete course.' });
  }
});

app.get('/api/admin/courses/:id/enrollments', requireFirebaseAuth, requireUniversityUser, requireRole('admin'), async (req, res) => {
  const id = parseIdParam(String(req.params.id));
  if (!id) {
    res.status(400).json({ error: 'Invalid course identifier.' });
    return;
  }
  try {
    const rows = await getCourseEnrollments(id);
    res.json({ enrollments: rows });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load enrollments.' });
  }
});

app.post('/api/admin/enrollments', requireFirebaseAuth, requireUniversityUser, requireRole('admin'), async (req: AuthRequest, res) => {
  const parsed = enrollmentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid enrollment request.' });
    return;
  }
  try {
    const targetUser = await getUserProfileById(parsed.data.studentId);
    if (!targetUser || targetUser.role !== 'student') {
      res.status(400).json({ error: 'Only student accounts can be enrolled in courses.' });
      return;
    }
    await enrollStudent(parsed.data.courseId, parsed.data.studentId);
    await logAudit({
      actorId: req.appUser!.id,
      actorName: req.appUser!.fullName,
      actorRole: req.appUser!.role,
      action: 'ENROLL_STUDENT',
      targetSummary: `Enrolled ${targetUser.universityId} in course #${parsed.data.courseId}`,
    });
    res.status(201).json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to enroll student.' });
  }
});

app.delete('/api/admin/enrollments/:courseId/:studentId', requireFirebaseAuth, requireUniversityUser, requireRole('admin'), async (req: AuthRequest, res) => {
  const courseId = parseIdParam(String(req.params.courseId));
  const studentId = parseIdParam(String(req.params.studentId));
  if (!courseId || !studentId) {
    res.status(400).json({ error: 'Invalid enrollment parameters.' });
    return;
  }
  try {
    await unenrollStudent(courseId, studentId);
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to remove enrollment.' });
  }
});

app.get('/api/admin/records', requireFirebaseAuth, requireUniversityUser, requireRole('admin'), async (_req, res) => {
  try {
    const data = await listAllAttendanceAndGradesForAdmin();
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load academic records.' });
  }
});

app.get('/api/admin/audit-logs', requireFirebaseAuth, requireUniversityUser, requireRole('admin'), async (_req, res) => {
  try {
    const logs = await listAuditLogs(80);
    res.json({ logs });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load audit logs.' });
  }
});

app.post('/api/admin/seed-sample', requireFirebaseAuth, requireUniversityUser, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    await seedSampleUniversityData({
      id: req.appUser!.id,
      fullName: req.appUser!.fullName,
      role: req.appUser!.role,
    });
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to populate sample data.' });
  }
});

// ---------------------------------------------------------------------------
// Teacher / Faculty Endpoints (Attendance & Grades)
// Strictly checks course ownership for teachers; admins may also inspect
// ---------------------------------------------------------------------------

app.get('/api/teacher/courses', requireFirebaseAuth, requireUniversityUser, requireRole('teacher', 'admin'), async (req: AuthRequest, res) => {
  try {
    const coursesData = await getTeacherCourses(req.appUser!.id, req.appUser!.role === 'admin');
    res.json({ courses: coursesData });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load faculty courses.' });
  }
});

app.get('/api/teacher/courses/:courseId/attendance', requireFirebaseAuth, requireUniversityUser, requireRole('teacher', 'admin'), async (req: AuthRequest, res) => {
  const courseId = parseIdParam(String(req.params.courseId));
  if (!courseId) {
    res.status(400).json({ error: 'Invalid course identifier.' });
    return;
  }
  try {
    const course = await getCourseById(courseId);
    if (!course) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    if (req.appUser!.role === 'teacher' && course.teacherId !== req.appUser!.id) {
      res.status(403).json({ error: 'You can only view attendance for your assigned courses.' });
      return;
    }
    const dateFilter = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
      ? req.query.date
      : undefined;
    const records = await getAttendanceForCourse(courseId, dateFilter);
    res.json({ attendance: records });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load attendance.' });
  }
});

app.post('/api/teacher/attendance', requireFirebaseAuth, requireUniversityUser, requireRole('teacher', 'admin'), async (req: AuthRequest, res) => {
  const parsed = attendanceSaveSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid attendance payload.', details: parsed.error.flatten() });
    return;
  }
  try {
    const course = await getCourseById(parsed.data.courseId);
    if (!course) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    if (req.appUser!.role === 'teacher' && course.teacherId !== req.appUser!.id) {
      res.status(403).json({ error: 'You can only mark attendance for your assigned courses.' });
      return;
    }
    const saved = await upsertCourseAttendance({
      courseId: parsed.data.courseId,
      sessionDate: parsed.data.sessionDate,
      markedById: req.appUser!.id,
      records: parsed.data.records,
    });
    await logAudit({
      actorId: req.appUser!.id,
      actorName: req.appUser!.fullName,
      actorRole: req.appUser!.role,
      action: 'MARK_ATTENDANCE',
      targetSummary: `Saved ${saved.length} attendance entries for ${course.code} (${parsed.data.sessionDate})`,
    });
    res.json({ savedCount: saved.length });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to save attendance.' });
  }
});

app.get('/api/teacher/courses/:courseId/grades', requireFirebaseAuth, requireUniversityUser, requireRole('teacher', 'admin'), async (req: AuthRequest, res) => {
  const courseId = parseIdParam(String(req.params.courseId));
  if (!courseId) {
    res.status(400).json({ error: 'Invalid course identifier.' });
    return;
  }
  try {
    const course = await getCourseById(courseId);
    if (!course) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    if (req.appUser!.role === 'teacher' && course.teacherId !== req.appUser!.id) {
      res.status(403).json({ error: 'You can only view grades for your assigned courses.' });
      return;
    }
    const rows = await getGradesForCourse(courseId);
    res.json({ grades: rows });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load grades.' });
  }
});

app.post('/api/teacher/grades', requireFirebaseAuth, requireUniversityUser, requireRole('teacher', 'admin'), async (req: AuthRequest, res) => {
  const parsed = gradeBulkSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid grades upload payload.', details: parsed.error.flatten() });
    return;
  }
  try {
    const course = await getCourseById(parsed.data.courseId);
    if (!course) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    if (req.appUser!.role === 'teacher' && course.teacherId !== req.appUser!.id) {
      res.status(403).json({ error: 'You can only upload grades for your assigned courses.' });
      return;
    }
    const created = await bulkInsertGrades({
      courseId: parsed.data.courseId,
      uploadedById: req.appUser!.id,
      items: parsed.data.items,
    });
    await logAudit({
      actorId: req.appUser!.id,
      actorName: req.appUser!.fullName,
      actorRole: req.appUser!.role,
      action: 'UPLOAD_GRADES',
      targetSummary: `Uploaded ${created.length} grade entry(ies) for ${course.code}`,
    });
    res.status(201).json({ uploadedCount: created.length });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to upload grades.' });
  }
});

app.patch('/api/teacher/grades/:gradeId', requireFirebaseAuth, requireUniversityUser, requireRole('teacher', 'admin'), async (req: AuthRequest, res) => {
  const gradeId = parseIdParam(String(req.params.gradeId));
  if (!gradeId) {
    res.status(400).json({ error: 'Invalid grade identifier.' });
    return;
  }
  const parsed = gradeUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid grade update details.' });
    return;
  }
  try {
    const existing = await getGradeById(gradeId);
    if (!existing) {
      res.status(404).json({ error: 'Grade entry not found.' });
      return;
    }
    const course = await getCourseById(existing.courseId);
    if (req.appUser!.role === 'teacher' && course?.teacherId !== req.appUser!.id) {
      res.status(403).json({ error: 'You can only edit grades for your assigned courses.' });
      return;
    }
    const updated = await updateGradeEntry(gradeId, parsed.data);
    res.json({ grade: updated });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update grade.' });
  }
});

app.delete('/api/teacher/grades/:gradeId', requireFirebaseAuth, requireUniversityUser, requireRole('teacher', 'admin'), async (req: AuthRequest, res) => {
  const gradeId = parseIdParam(String(req.params.gradeId));
  if (!gradeId) {
    res.status(400).json({ error: 'Invalid grade identifier.' });
    return;
  }
  try {
    const existing = await getGradeById(gradeId);
    if (!existing) {
      res.status(404).json({ error: 'Grade entry not found.' });
      return;
    }
    const course = await getCourseById(existing.courseId);
    if (req.appUser!.role === 'teacher' && course?.teacherId !== req.appUser!.id) {
      res.status(403).json({ error: 'You can only delete grades for your assigned courses.' });
      return;
    }
    const deleted = await deleteGradeEntry(gradeId);
    await logAudit({
      actorId: req.appUser!.id,
      actorName: req.appUser!.fullName,
      actorRole: req.appUser!.role,
      action: 'DELETE_GRADE',
      targetSummary: `Removed grade "${existing.assessmentTitle}" on ${course?.code ?? existing.courseId}`,
    });
    res.json({ deleted });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete grade.' });
  }
});

// ---------------------------------------------------------------------------
// Student Dashboard Endpoint (STRICT: Own data only)
// ---------------------------------------------------------------------------

app.get('/api/student/dashboard', requireFirebaseAuth, requireUniversityUser, requireRole('student'), async (req: AuthRequest, res) => {
  try {
    const data = await getStudentDashboard(req.appUser!.id);
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load student dashboard.' });
  }
});

// Reject unknown API routes with JSON 404
app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// ---------------------------------------------------------------------------
// Vite Dev Middleware / Production Static Hosting
// ---------------------------------------------------------------------------

const PORT = Number.parseInt(process.env.PORT ?? '3000', 10);

async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Meridian University server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
