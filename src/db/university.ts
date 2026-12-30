import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  attendance,
  auditLogs,
  courses,
  departments,
  enrollments,
  grades,
  users,
} from './schema.ts';
import {
  computeLetterGrade,
  type AdminDashboardData,
  type AttendanceStatus,
  type GradeCategory,
  type StudentDashboardData,
  type TeacherCourseSummary,
  type UserProfile,
  type UserRole,
  type UserStatus,
} from '../shared/types.ts';

function sanitizeDbError(context: string, error: unknown): Error {
  console.error(`Database error (${context}):`, error);
  if (error instanceof Error && 'code' in error) {
    const pgCode = (error as { code?: string }).code;
    if (pgCode === '23505') {
      return new Error('A record with that unique value already exists.', { cause: error });
    }
    if (pgCode === '23503') {
      return new Error('Referenced record could not be found.', { cause: error });
    }
  }
  return new Error('Database request failed. Please try again later.', { cause: error });
}

function serializeIso(value: Date | string | null | undefined): string {
  if (!value) return new Date().toISOString();
  return value instanceof Date ? value.toISOString() : String(value);
}

export async function logAudit(params: {
  actorId: number | null;
  actorName: string;
  actorRole: string;
  action: string;
  targetSummary: string;
}) {
  try {
    await db.insert(auditLogs).values({
      actorId: params.actorId,
      actorName: params.actorName,
      actorRole: params.actorRole,
      action: params.action,
      targetSummary: params.targetSummary,
    });
  } catch (error) {
    console.error('Failed to write audit log:', error);
  }
}

export async function hasAnyAdminAccount(): Promise<boolean> {
  try {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(eq(users.role, 'admin'));
    return (row?.count ?? 0) > 0;
  } catch (error) {
    throw sanitizeDbError('hasAnyAdminAccount', error);
  }
}

export async function getNextUniversityId(role: UserRole): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = role === 'admin' ? 'ADM' : role === 'teacher' ? 'FAC' : 'STU';
  const pattern = `${prefix}-${year}-%`;
  try {
    const rows = await db
      .select({ universityId: users.universityId })
      .from(users)
      .where(sql`${users.universityId} LIKE ${pattern}`);
    let maxSeq = 0;
    for (const row of rows) {
      const parts = row.universityId.split('-');
      const num = Number.parseInt(parts[2] ?? '0', 10);
      if (Number.isFinite(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
    return `${prefix}-${year}-${String(maxSeq + 1).padStart(4, '0')}`;
  } catch (error) {
    throw sanitizeDbError('getNextUniversityId', error);
  }
}

export async function claimInitialAdmin(params: {
  uid: string;
  email: string;
  fullName: string;
}): Promise<UserProfile> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const safeName = params.fullName.trim() || normalizedEmail.split('@')[0] || 'University Admin';
  try {
    const created = await db.transaction(async (tx) => {
      const [countRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(users)
        .where(eq(users.role, 'admin'));
      if ((countRow?.count ?? 0) > 0) {
        return null;
      }

      const year = new Date().getFullYear();
      const universityId = `ADM-${year}-0001`;
      const [inserted] = await tx
        .insert(users)
        .values({
          uid: params.uid,
          universityId,
          email: normalizedEmail,
          role: 'admin',
          fullName: safeName,
          program: 'Office of the Registrar',
          academicYear: `Administration · ${year}`,
          officeRoom: 'Administration Hall 101',
          avatarUrl: '/src/assets/images/avatar_admin_1798619659140.jpg',
          status: 'active',
        })
        .returning();

      await tx.insert(auditLogs).values({
        actorId: inserted.id,
        actorName: inserted.fullName,
        actorRole: inserted.role,
        action: 'INITIAL_ADMIN_CLAIMED',
        targetSummary: `Claimed primary admin ID ${inserted.universityId} (${inserted.email})`,
      });
      return inserted;
    });

    if (!created) {
      throw new Error('ADMIN_ALREADY_EXISTS');
    }

    return (await getUserProfileById(created.id))!;
  } catch (error) {
    if (error instanceof Error && error.message === 'ADMIN_ALREADY_EXISTS') {
      throw error;
    }
    throw sanitizeDbError('claimInitialAdmin', error);
  }
}

export async function getUserProfileById(userId: number): Promise<UserProfile | null> {
  try {
    const rows = await db
      .select({
        id: users.id,
        uid: users.uid,
        universityId: users.universityId,
        email: users.email,
        role: users.role,
        fullName: users.fullName,
        departmentId: users.departmentId,
        departmentName: departments.name,
        departmentCode: departments.code,
        program: users.program,
        academicYear: users.academicYear,
        phone: users.phone,
        address: users.address,
        dateOfBirth: users.dateOfBirth,
        emergencyContact: users.emergencyContact,
        officeRoom: users.officeRoom,
        bio: users.bio,
        avatarUrl: users.avatarUrl,
        status: users.status,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      })
      .from(users)
      .leftJoin(departments, eq(users.departmentId, departments.id))
      .where(eq(users.id, userId))
      .limit(1);

    if (rows.length === 0) return null;
    const row = rows[0];
    return {
      ...row,
      role: row.role as UserRole,
      status: row.status as UserStatus,
      createdAt: serializeIso(row.createdAt),
      updatedAt: serializeIso(row.updatedAt),
    };
  } catch (error) {
    throw sanitizeDbError('getUserProfileById', error);
  }
}

export async function listDepartmentsWithCounts() {
  try {
    const allDepts = await db.select().from(departments).orderBy(asc(departments.code));
    const userCounts = await db
      .select({
        departmentId: users.departmentId,
        count: sql<number>`count(*)::int`,
      })
      .from(users)
      .groupBy(users.departmentId);
    const courseCounts = await db
      .select({
        departmentId: courses.departmentId,
        count: sql<number>`count(*)::int`,
      })
      .from(courses)
      .groupBy(courses.departmentId);

    const uMap = new Map<number, number>();
    for (const r of userCounts) {
      if (r.departmentId !== null) uMap.set(r.departmentId, r.count);
    }
    const cMap = new Map<number, number>();
    for (const r of courseCounts) {
      if (r.departmentId !== null) cMap.set(r.departmentId, r.count);
    }

    return allDepts.map((d) => ({
      id: d.id,
      code: d.code,
      name: d.name,
      description: d.description,
      createdAt: serializeIso(d.createdAt),
      userCount: uMap.get(d.id) ?? 0,
      courseCount: cMap.get(d.id) ?? 0,
    }));
  } catch (error) {
    throw sanitizeDbError('listDepartmentsWithCounts', error);
  }
}

export async function createDepartment(data: {
  code: string;
  name: string;
  description: string;
}) {
  try {
    const [row] = await db
      .insert(departments)
      .values({
        code: data.code.trim().toUpperCase(),
        name: data.name.trim(),
        description: data.description.trim(),
      })
      .returning();
    return {
      ...row,
      createdAt: serializeIso(row.createdAt),
      userCount: 0,
      courseCount: 0,
    };
  } catch (error) {
    throw sanitizeDbError('createDepartment', error);
  }
}

export async function deleteDepartment(departmentId: number) {
  try {
    const [deleted] = await db
      .delete(departments)
      .where(eq(departments.id, departmentId))
      .returning({ id: departments.id, code: departments.code, name: departments.name });
    return deleted ?? null;
  } catch (error) {
    throw sanitizeDbError('deleteDepartment', error);
  }
}

export async function listAllUsers(filters?: {
  role?: string;
  search?: string;
  departmentId?: number;
}): Promise<UserProfile[]> {
  try {
    const rows = await db
      .select({
        id: users.id,
        uid: users.uid,
        universityId: users.universityId,
        email: users.email,
        role: users.role,
        fullName: users.fullName,
        departmentId: users.departmentId,
        departmentName: departments.name,
        departmentCode: departments.code,
        program: users.program,
        academicYear: users.academicYear,
        phone: users.phone,
        address: users.address,
        dateOfBirth: users.dateOfBirth,
        emergencyContact: users.emergencyContact,
        officeRoom: users.officeRoom,
        bio: users.bio,
        avatarUrl: users.avatarUrl,
        status: users.status,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      })
      .from(users)
      .leftJoin(departments, eq(users.departmentId, departments.id))
      .orderBy(desc(users.createdAt));

    const search = (filters?.search ?? '').trim().toLowerCase();
    return rows
      .filter((r) => {
        if (filters?.role && filters.role !== 'all' && r.role !== filters.role) return false;
        if (filters?.departmentId && r.departmentId !== filters.departmentId) return false;
        if (search) {
          const hay = `${r.universityId} ${r.fullName} ${r.email} ${r.program} ${r.departmentCode ?? ''}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .map((r) => ({
        ...r,
        role: r.role as UserRole,
        status: r.status as UserStatus,
        createdAt: serializeIso(r.createdAt),
        updatedAt: serializeIso(r.updatedAt),
      }));
  } catch (error) {
    throw sanitizeDbError('listAllUsers', error);
  }
}

export async function createUniversityUser(params: {
  universityId?: string;
  email: string;
  role: UserRole;
  fullName: string;
  departmentId: number | null;
  program: string;
  academicYear: string;
  phone?: string;
  officeRoom?: string;
  createdById: number;
}): Promise<UserProfile> {
  try {
    const finalId = params.universityId?.trim()
      ? params.universityId.trim().toUpperCase()
      : await getNextUniversityId(params.role);

    const avatarUrl =
      params.role === 'admin'
        ? '/src/assets/images/avatar_admin_1798619659140.jpg'
        : params.role === 'teacher'
          ? '/src/assets/images/avatar_teacher_1798619660058.jpg'
          : '/src/assets/images/avatar_student_1798619660281.jpg';

    const [inserted] = await db
      .insert(users)
      .values({
        universityId: finalId,
        email: params.email.trim().toLowerCase(),
        role: params.role,
        fullName: params.fullName.trim(),
        departmentId: params.departmentId,
        program: params.program.trim(),
        academicYear: params.academicYear.trim(),
        phone: (params.phone ?? '').trim(),
        officeRoom: (params.officeRoom ?? '').trim(),
        avatarUrl,
        status: 'active',
        createdById: params.createdById,
      })
      .returning();

    return (await getUserProfileById(inserted.id))!;
  } catch (error) {
    throw sanitizeDbError('createUniversityUser', error);
  }
}

export async function adminUpdateUser(
  userId: number,
  updates: {
    fullName?: string;
    role?: UserRole;
    departmentId?: number | null;
    program?: string;
    academicYear?: string;
    status?: UserStatus;
    phone?: string;
    officeRoom?: string;
  },
): Promise<UserProfile | null> {
  try {
    const payload: Record<string, unknown> = { updatedAt: new Date() };
    if (updates.fullName !== undefined) payload.fullName = updates.fullName.trim();
    if (updates.role !== undefined) payload.role = updates.role;
    if (updates.departmentId !== undefined) payload.departmentId = updates.departmentId;
    if (updates.program !== undefined) payload.program = updates.program.trim();
    if (updates.academicYear !== undefined) payload.academicYear = updates.academicYear.trim();
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.phone !== undefined) payload.phone = updates.phone.trim();
    if (updates.officeRoom !== undefined) payload.officeRoom = updates.officeRoom.trim();

    const [updated] = await db
      .update(users)
      .set(payload)
      .where(eq(users.id, userId))
      .returning({ id: users.id });
    if (!updated) return null;
    return await getUserProfileById(updated.id);
  } catch (error) {
    throw sanitizeDbError('adminUpdateUser', error);
  }
}

export async function adminDeleteUser(userId: number) {
  try {
    const [deleted] = await db
      .delete(users)
      .where(eq(users.id, userId))
      .returning({
        id: users.id,
        universityId: users.universityId,
        fullName: users.fullName,
        role: users.role,
      });
    return deleted ?? null;
  } catch (error) {
    throw sanitizeDbError('adminDeleteUser', error);
  }
}

export async function updateOwnProfileDetails(
  userId: number,
  updates: {
    fullName?: string;
    phone?: string;
    address?: string;
    dateOfBirth?: string;
    emergencyContact?: string;
    officeRoom?: string;
    bio?: string;
  },
): Promise<UserProfile | null> {
  try {
    const payload: Record<string, unknown> = { updatedAt: new Date() };
    if (updates.fullName !== undefined && updates.fullName.trim().length > 0) {
      payload.fullName = updates.fullName.trim();
    }
    if (updates.phone !== undefined) payload.phone = updates.phone.trim();
    if (updates.address !== undefined) payload.address = updates.address.trim();
    if (updates.dateOfBirth !== undefined) payload.dateOfBirth = updates.dateOfBirth.trim();
    if (updates.emergencyContact !== undefined) {
      payload.emergencyContact = updates.emergencyContact.trim();
    }
    if (updates.officeRoom !== undefined) payload.officeRoom = updates.officeRoom.trim();
    if (updates.bio !== undefined) payload.bio = updates.bio.trim();

    const [updated] = await db
      .update(users)
      .set(payload)
      .where(eq(users.id, userId))
      .returning({ id: users.id });
    if (!updated) return null;
    return await getUserProfileById(updated.id);
  } catch (error) {
    throw sanitizeDbError('updateOwnProfileDetails', error);
  }
}

export async function clearOwnProfileDetails(userId: number): Promise<UserProfile | null> {
  try {
    const [updated] = await db
      .update(users)
      .set({
        phone: '',
        address: '',
        dateOfBirth: '',
        emergencyContact: '',
        bio: '',
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning({ id: users.id });
    if (!updated) return null;
    return await getUserProfileById(updated.id);
  } catch (error) {
    throw sanitizeDbError('clearOwnProfileDetails', error);
  }
}

export async function listCourses() {
  try {
    const rows = await db
      .select({
        id: courses.id,
        code: courses.code,
        title: courses.title,
        credits: courses.credits,
        semester: courses.semester,
        schedule: courses.schedule,
        room: courses.room,
        departmentId: courses.departmentId,
        departmentCode: departments.code,
        departmentName: departments.name,
        teacherId: courses.teacherId,
        teacherName: users.fullName,
        teacherUniversityId: users.universityId,
      })
      .from(courses)
      .leftJoin(departments, eq(courses.departmentId, departments.id))
      .leftJoin(users, eq(courses.teacherId, users.id))
      .orderBy(asc(courses.code));

    const counts = await db
      .select({
        courseId: enrollments.courseId,
        count: sql<number>`count(*)::int`,
      })
      .from(enrollments)
      .groupBy(enrollments.courseId);
    const countMap = new Map<number, number>();
    for (const c of counts) countMap.set(c.courseId, c.count);

    return rows.map((r) => ({
      ...r,
      enrollmentCount: countMap.get(r.id) ?? 0,
    }));
  } catch (error) {
    throw sanitizeDbError('listCourses', error);
  }
}

export async function createCourse(data: {
  code: string;
  title: string;
  credits: number;
  semester: string;
  schedule: string;
  room: string;
  departmentId: number | null;
  teacherId: number | null;
}) {
  try {
    const [row] = await db
      .insert(courses)
      .values({
        code: data.code.trim().toUpperCase(),
        title: data.title.trim(),
        credits: data.credits,
        semester: data.semester.trim(),
        schedule: data.schedule.trim(),
        room: data.room.trim(),
        departmentId: data.departmentId,
        teacherId: data.teacherId,
      })
      .returning();
    return row;
  } catch (error) {
    throw sanitizeDbError('createCourse', error);
  }
}

export async function deleteCourse(courseId: number) {
  try {
    const [deleted] = await db
      .delete(courses)
      .where(eq(courses.id, courseId))
      .returning({ id: courses.id, code: courses.code, title: courses.title });
    return deleted ?? null;
  } catch (error) {
    throw sanitizeDbError('deleteCourse', error);
  }
}

export async function enrollStudent(courseId: number, studentId: number) {
  try {
    const [inserted] = await db
      .insert(enrollments)
      .values({ courseId, studentId })
      .onConflictDoNothing()
      .returning();
    return inserted ?? null;
  } catch (error) {
    throw sanitizeDbError('enrollStudent', error);
  }
}

export async function unenrollStudent(courseId: number, studentId: number) {
  try {
    const [deleted] = await db
      .delete(enrollments)
      .where(and(eq(enrollments.courseId, courseId), eq(enrollments.studentId, studentId)))
      .returning();
    return deleted ?? null;
  } catch (error) {
    throw sanitizeDbError('unenrollStudent', error);
  }
}

export async function getCourseEnrollments(courseId: number) {
  try {
    return await db
      .select({
        enrollmentId: enrollments.id,
        studentId: users.id,
        universityId: users.universityId,
        fullName: users.fullName,
        email: users.email,
        program: users.program,
        academicYear: users.academicYear,
        enrolledAt: enrollments.enrolledAt,
      })
      .from(enrollments)
      .innerJoin(users, eq(enrollments.studentId, users.id))
      .where(eq(enrollments.courseId, courseId))
      .orderBy(asc(users.universityId));
  } catch (error) {
    throw sanitizeDbError('getCourseEnrollments', error);
  }
}

export async function getAdminDashboard(): Promise<AdminDashboardData> {
  try {
    const allUsers = await db
      .select({ role: users.role, departmentId: users.departmentId })
      .from(users);
    const allDepts = await db.select().from(departments).orderBy(asc(departments.code));
    const allCourses = await db
      .select({ id: courses.id, departmentId: courses.departmentId })
      .from(courses);
    const allAttendance = await db.select({ status: attendance.status }).from(attendance);
    const allGrades = await db.select({ gradePoints: grades.gradePoints }).from(grades);
    const recentLogsRaw = await db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(12);

    const totalStudents = allUsers.filter((u) => u.role === 'student').length;
    const totalTeachers = allUsers.filter((u) => u.role === 'teacher').length;
    const totalAdmins = allUsers.filter((u) => u.role === 'admin').length;

    const attended = allAttendance.filter(
      (a) => a.status === 'present' || a.status === 'late' || a.status === 'excused',
    ).length;
    const attendanceRate =
      allAttendance.length > 0 ? Math.round((attended / allAttendance.length) * 1000) / 10 : 0;

    const averageGpa =
      allGrades.length > 0
        ? Math.round(
            (allGrades.reduce((sum, g) => sum + g.gradePoints, 0) / allGrades.length) * 100,
          ) / 100
        : 0;

    const departmentBreakdown = allDepts.map((d) => ({
      id: d.id,
      code: d.code,
      name: d.name,
      students: allUsers.filter((u) => u.departmentId === d.id && u.role === 'student').length,
      teachers: allUsers.filter((u) => u.departmentId === d.id && u.role === 'teacher').length,
      courses: allCourses.filter((c) => c.departmentId === d.id).length,
    }));

    return {
      stats: {
        totalStudents,
        totalTeachers,
        totalAdmins,
        totalDepartments: allDepts.length,
        totalCourses: allCourses.length,
        attendanceRate,
        averageGpa,
        totalGradesUploaded: allGrades.length,
      },
      departmentBreakdown,
      recentLogs: recentLogsRaw.map((l) => ({
        ...l,
        createdAt: serializeIso(l.createdAt),
      })),
    };
  } catch (error) {
    throw sanitizeDbError('getAdminDashboard', error);
  }
}

export async function listAuditLogs(limit = 50) {
  try {
    const rows = await db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(limit);
    return rows.map((r) => ({ ...r, createdAt: serializeIso(r.createdAt) }));
  } catch (error) {
    throw sanitizeDbError('listAuditLogs', error);
  }
}

export async function getTeacherCourses(
  teacherId: number,
  includeAllForAdmin = false,
): Promise<TeacherCourseSummary[]> {
  try {
    const courseRows = await db
      .select({
        id: courses.id,
        code: courses.code,
        title: courses.title,
        credits: courses.credits,
        semester: courses.semester,
        schedule: courses.schedule,
        room: courses.room,
        departmentId: courses.departmentId,
        departmentCode: departments.code,
        departmentName: departments.name,
        teacherId: courses.teacherId,
        teacherName: users.fullName,
        teacherUniversityId: users.universityId,
      })
      .from(courses)
      .leftJoin(departments, eq(courses.departmentId, departments.id))
      .leftJoin(users, eq(courses.teacherId, users.id))
      .where(includeAllForAdmin ? undefined : eq(courses.teacherId, teacherId))
      .orderBy(asc(courses.code));

    if (courseRows.length === 0) return [];
    const courseIds = courseRows.map((c) => c.id);

    const enrollRows = await db
      .select({
        courseId: enrollments.courseId,
        studentId: users.id,
        universityId: users.universityId,
        fullName: users.fullName,
        email: users.email,
        program: users.program,
        academicYear: users.academicYear,
      })
      .from(enrollments)
      .innerJoin(users, eq(enrollments.studentId, users.id))
      .where(inArray(enrollments.courseId, courseIds))
      .orderBy(asc(users.universityId));

    const attRows = await db
      .select()
      .from(attendance)
      .where(inArray(attendance.courseId, courseIds));

    const gradeRows = await db
      .select()
      .from(grades)
      .where(inArray(grades.courseId, courseIds));

    return courseRows.map((c) => {
      const cEnroll = enrollRows.filter((e) => e.courseId === c.id);
      const cAtt = attRows.filter((a) => a.courseId === c.id);
      const cGrades = gradeRows.filter((g) => g.courseId === c.id);
      const uniqueDates = new Set(cAtt.map((a) => a.sessionDate));
      const attendedTotal = cAtt.filter(
        (a) => a.status === 'present' || a.status === 'late' || a.status === 'excused',
      ).length;

      return {
        ...c,
        enrollmentCount: cEnroll.length,
        totalSessions: uniqueDates.size,
        attendanceRate:
          cAtt.length > 0 ? Math.round((attendedTotal / cAtt.length) * 1000) / 10 : 0,
        gradesCount: cGrades.length,
        enrolledStudents: cEnroll.map((s) => {
          const sAtt = cAtt.filter((a) => a.studentId === s.studentId);
          const sPresent = sAtt.filter(
            (a) => a.status === 'present' || a.status === 'late' || a.status === 'excused',
          ).length;
          const sGrades = cGrades.filter((g) => g.studentId === s.studentId);
          const avgPct =
            sGrades.length > 0
              ? Math.round(
                  (sGrades.reduce(
                    (sum, g) => sum + (g.maxScore > 0 ? (g.score / g.maxScore) * 100 : 0),
                    0,
                  ) /
                    sGrades.length) *
                    10,
                ) / 10
              : null;
          return {
            id: s.studentId,
            universityId: s.universityId,
            fullName: s.fullName,
            email: s.email,
            program: s.program,
            academicYear: s.academicYear,
            attendanceRate: sAtt.length > 0 ? Math.round((sPresent / sAtt.length) * 1000) / 10 : 0,
            averagePercent: avgPct,
          };
        }),
      };
    });
  } catch (error) {
    throw sanitizeDbError('getTeacherCourses', error);
  }
}

export async function getCourseById(courseId: number) {
  try {
    const [row] = await db.select().from(courses).where(eq(courses.id, courseId)).limit(1);
    return row ?? null;
  } catch (error) {
    throw sanitizeDbError('getCourseById', error);
  }
}

export async function getAttendanceForCourse(courseId: number, sessionDate?: string) {
  try {
    const whereClause = sessionDate
      ? and(eq(attendance.courseId, courseId), eq(attendance.sessionDate, sessionDate))
      : eq(attendance.courseId, courseId);

    const rows = await db
      .select({
        id: attendance.id,
        courseId: attendance.courseId,
        studentId: attendance.studentId,
        studentName: users.fullName,
        studentUniversityId: users.universityId,
        sessionDate: attendance.sessionDate,
        status: attendance.status,
        remarks: attendance.remarks,
        updatedAt: attendance.updatedAt,
      })
      .from(attendance)
      .innerJoin(users, eq(attendance.studentId, users.id))
      .where(whereClause)
      .orderBy(desc(attendance.sessionDate), asc(users.universityId));

    return rows.map((r) => ({
      ...r,
      status: r.status as AttendanceStatus,
      updatedAt: serializeIso(r.updatedAt),
    }));
  } catch (error) {
    throw sanitizeDbError('getAttendanceForCourse', error);
  }
}

export async function upsertCourseAttendance(params: {
  courseId: number;
  sessionDate: string;
  markedById: number;
  records: Array<{ studentId: number; status: AttendanceStatus; remarks?: string }>;
}) {
  try {
    const saved = await db.transaction(async (tx) => {
      const results = [];
      for (const rec of params.records) {
        const [row] = await tx
          .insert(attendance)
          .values({
            courseId: params.courseId,
            studentId: rec.studentId,
            sessionDate: params.sessionDate,
            status: rec.status,
            remarks: (rec.remarks ?? '').trim(),
            markedById: params.markedById,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: [attendance.courseId, attendance.studentId, attendance.sessionDate],
            set: {
              status: rec.status,
              remarks: (rec.remarks ?? '').trim(),
              markedById: params.markedById,
              updatedAt: new Date(),
            },
          })
          .returning();
        results.push(row);
      }
      return results;
    });
    return saved;
  } catch (error) {
    throw sanitizeDbError('upsertCourseAttendance', error);
  }
}

export async function getGradesForCourse(courseId: number) {
  try {
    const rows = await db
      .select({
        id: grades.id,
        courseId: grades.courseId,
        courseCode: courses.code,
        courseTitle: courses.title,
        studentId: grades.studentId,
        studentName: users.fullName,
        studentUniversityId: users.universityId,
        assessmentTitle: grades.assessmentTitle,
        category: grades.category,
        score: grades.score,
        maxScore: grades.maxScore,
        letterGrade: grades.letterGrade,
        gradePoints: grades.gradePoints,
        remarks: grades.remarks,
        uploadedAt: grades.uploadedAt,
        updatedAt: grades.updatedAt,
      })
      .from(grades)
      .innerJoin(courses, eq(grades.courseId, courses.id))
      .innerJoin(users, eq(grades.studentId, users.id))
      .where(eq(grades.courseId, courseId))
      .orderBy(desc(grades.updatedAt), asc(users.universityId));

    return rows.map((r) => ({
      ...r,
      category: r.category as GradeCategory,
      uploadedAt: serializeIso(r.uploadedAt),
      updatedAt: serializeIso(r.updatedAt),
    }));
  } catch (error) {
    throw sanitizeDbError('getGradesForCourse', error);
  }
}

export async function bulkInsertGrades(params: {
  courseId: number;
  uploadedById: number;
  items: Array<{
    studentId: number;
    assessmentTitle: string;
    category: GradeCategory;
    score: number;
    maxScore: number;
    remarks?: string;
  }>;
}) {
  try {
    return await db.transaction(async (tx) => {
      const created = [];
      for (const item of params.items) {
        const calc = computeLetterGrade(item.score, item.maxScore);
        const [row] = await tx
          .insert(grades)
          .values({
            courseId: params.courseId,
            studentId: item.studentId,
            assessmentTitle: item.assessmentTitle.trim(),
            category: item.category,
            score: item.score,
            maxScore: item.maxScore,
            letterGrade: calc.letter,
            gradePoints: calc.points,
            remarks: (item.remarks ?? '').trim(),
            uploadedById: params.uploadedById,
            updatedAt: new Date(),
          })
          .returning();
        created.push(row);
      }
      return created;
    });
  } catch (error) {
    throw sanitizeDbError('bulkInsertGrades', error);
  }
}

export async function updateGradeEntry(
  gradeId: number,
  updates: {
    assessmentTitle?: string;
    category?: GradeCategory;
    score?: number;
    maxScore?: number;
    remarks?: string;
  },
) {
  try {
    const [existing] = await db.select().from(grades).where(eq(grades.id, gradeId)).limit(1);
    if (!existing) return null;

    const nextScore = updates.score ?? existing.score;
    const nextMax = updates.maxScore ?? existing.maxScore;
    const calc = computeLetterGrade(nextScore, nextMax);

    const [updated] = await db
      .update(grades)
      .set({
        assessmentTitle: updates.assessmentTitle?.trim() ?? existing.assessmentTitle,
        category: updates.category ?? existing.category,
        score: nextScore,
        maxScore: nextMax,
        letterGrade: calc.letter,
        gradePoints: calc.points,
        remarks: updates.remarks !== undefined ? updates.remarks.trim() : existing.remarks,
        updatedAt: new Date(),
      })
      .where(eq(grades.id, gradeId))
      .returning();

    return updated;
  } catch (error) {
    throw sanitizeDbError('updateGradeEntry', error);
  }
}

export async function getGradeById(gradeId: number) {
  try {
    const [row] = await db.select().from(grades).where(eq(grades.id, gradeId)).limit(1);
    return row ?? null;
  } catch (error) {
    throw sanitizeDbError('getGradeById', error);
  }
}

export async function deleteGradeEntry(gradeId: number) {
  try {
    const [deleted] = await db
      .delete(grades)
      .where(eq(grades.id, gradeId))
      .returning({ id: grades.id, courseId: grades.courseId, assessmentTitle: grades.assessmentTitle });
    return deleted ?? null;
  } catch (error) {
    throw sanitizeDbError('deleteGradeEntry', error);
  }
}

export async function getStudentDashboard(studentId: number): Promise<StudentDashboardData> {
  try {
    const profile = await getUserProfileById(studentId);
    if (!profile) {
      throw new Error('Student profile not found.');
    }

    const enrolledRows = await db
      .select({
        id: courses.id,
        code: courses.code,
        title: courses.title,
        credits: courses.credits,
        semester: courses.semester,
        schedule: courses.schedule,
        room: courses.room,
        teacherName: users.fullName,
      })
      .from(enrollments)
      .innerJoin(courses, eq(enrollments.courseId, courses.id))
      .leftJoin(users, eq(courses.teacherId, users.id))
      .where(eq(enrollments.studentId, studentId))
      .orderBy(asc(courses.code));

    const attRows = await db
      .select({
        id: attendance.id,
        courseId: attendance.courseId,
        courseCode: courses.code,
        courseTitle: courses.title,
        studentId: attendance.studentId,
        sessionDate: attendance.sessionDate,
        status: attendance.status,
        remarks: attendance.remarks,
        updatedAt: attendance.updatedAt,
      })
      .from(attendance)
      .innerJoin(courses, eq(attendance.courseId, courses.id))
      .where(eq(attendance.studentId, studentId))
      .orderBy(desc(attendance.sessionDate), asc(courses.code));

    const gradeRows = await db
      .select({
        id: grades.id,
        courseId: grades.courseId,
        courseCode: courses.code,
        courseTitle: courses.title,
        credits: courses.credits,
        studentId: grades.studentId,
        assessmentTitle: grades.assessmentTitle,
        category: grades.category,
        score: grades.score,
        maxScore: grades.maxScore,
        letterGrade: grades.letterGrade,
        gradePoints: grades.gradePoints,
        remarks: grades.remarks,
        uploadedAt: grades.uploadedAt,
        updatedAt: grades.updatedAt,
      })
      .from(grades)
      .innerJoin(courses, eq(grades.courseId, courses.id))
      .where(eq(grades.studentId, studentId))
      .orderBy(desc(grades.updatedAt));

    const presentCount = attRows.filter((a) => a.status === 'present').length;
    const lateCount = attRows.filter((a) => a.status === 'late').length;
    const absentCount = attRows.filter((a) => a.status === 'absent').length;
    const excusedCount = attRows.filter((a) => a.status === 'excused').length;
    const attended = presentCount + lateCount + excusedCount;
    const attendanceRate =
      attRows.length > 0 ? Math.round((attended / attRows.length) * 1000) / 10 : 0;

    const gpa =
      gradeRows.length > 0
        ? Math.round(
            (gradeRows.reduce((sum, g) => sum + g.gradePoints, 0) / gradeRows.length) * 100,
          ) / 100
        : null;

    const courseSummaries = enrolledRows.map((c) => {
      const cAtt = attRows.filter((a) => a.courseId === c.id);
      const cAttended = cAtt.filter(
        (a) => a.status === 'present' || a.status === 'late' || a.status === 'excused',
      ).length;
      const cGrades = gradeRows.filter((g) => g.courseId === c.id);
      const avgPercent =
        cGrades.length > 0
          ? Math.round(
              (cGrades.reduce(
                (sum, g) => sum + (g.maxScore > 0 ? (g.score / g.maxScore) * 100 : 0),
                0,
              ) /
                cGrades.length) *
                10,
            ) / 10
          : null;
      return {
        ...c,
        attendanceRate:
          cAtt.length > 0 ? Math.round((cAttended / cAtt.length) * 1000) / 10 : 0,
        attendedSessions: cAttended,
        totalSessions: cAtt.length,
        averagePercent: avgPercent,
        letterGrade: avgPercent !== null ? computeLetterGrade(avgPercent, 100).letter : null,
      };
    });

    return {
      profile,
      summary: {
        enrolledCourses: enrolledRows.length,
        totalCredits: enrolledRows.reduce((sum, c) => sum + c.credits, 0),
        attendanceRate,
        presentCount,
        lateCount,
        absentCount,
        excusedCount,
        gpa,
        gradedItems: gradeRows.length,
      },
      courses: courseSummaries,
      attendance: attRows.map((a) => ({
        ...a,
        status: a.status as AttendanceStatus,
        updatedAt: serializeIso(a.updatedAt),
      })),
      grades: gradeRows.map((g) => ({
        ...g,
        category: g.category as GradeCategory,
        uploadedAt: serializeIso(g.uploadedAt),
        updatedAt: serializeIso(g.updatedAt),
      })),
    };
  } catch (error) {
    throw sanitizeDbError('getStudentDashboard', error);
  }
}

export async function listAllAttendanceAndGradesForAdmin() {
  try {
    const attRows = await db
      .select({
        id: attendance.id,
        courseId: attendance.courseId,
        courseCode: courses.code,
        courseTitle: courses.title,
        studentId: attendance.studentId,
        studentName: users.fullName,
        studentUniversityId: users.universityId,
        sessionDate: attendance.sessionDate,
        status: attendance.status,
        remarks: attendance.remarks,
        updatedAt: attendance.updatedAt,
      })
      .from(attendance)
      .innerJoin(courses, eq(attendance.courseId, courses.id))
      .innerJoin(users, eq(attendance.studentId, users.id))
      .orderBy(desc(attendance.sessionDate), asc(courses.code))
      .limit(120);

    const gradeRows = await db
      .select({
        id: grades.id,
        courseId: grades.courseId,
        courseCode: courses.code,
        courseTitle: courses.title,
        studentId: grades.studentId,
        studentName: users.fullName,
        studentUniversityId: users.universityId,
        assessmentTitle: grades.assessmentTitle,
        category: grades.category,
        score: grades.score,
        maxScore: grades.maxScore,
        letterGrade: grades.letterGrade,
        gradePoints: grades.gradePoints,
        remarks: grades.remarks,
        uploadedAt: grades.uploadedAt,
        updatedAt: grades.updatedAt,
      })
      .from(grades)
      .innerJoin(courses, eq(grades.courseId, courses.id))
      .innerJoin(users, eq(grades.studentId, users.id))
      .orderBy(desc(grades.updatedAt))
      .limit(120);

    return {
      attendance: attRows.map((a) => ({
        ...a,
        status: a.status as AttendanceStatus,
        updatedAt: serializeIso(a.updatedAt),
      })),
      grades: gradeRows.map((g) => ({
        ...g,
        category: g.category as GradeCategory,
        uploadedAt: serializeIso(g.uploadedAt),
        updatedAt: serializeIso(g.updatedAt),
      })),
    };
  } catch (error) {
    throw sanitizeDbError('listAllAttendanceAndGradesForAdmin', error);
  }
}

export async function seedSampleUniversityData(actor: {
  id: number;
  fullName: string;
  role: string;
}) {
  try {
    const deptSeed = [
      {
        code: 'CS',
        name: 'Computer Science & Engineering',
        description: 'Algorithms, systems architecture, databases, and applied computing.',
      },
      {
        code: 'MATH',
        name: 'Mathematics & Statistics',
        description: 'Pure mathematics, linear algebra, probability, and quantitative modeling.',
      },
      {
        code: 'BUS',
        name: 'School of Economics & Management',
        description: 'Macroeconomics, institutional finance, and organizational strategy.',
      },
    ];

    for (const d of deptSeed) {
      await db.insert(departments).values(d).onConflictDoNothing();
    }

    const deptRows = await db.select().from(departments);
    const deptByCode = new Map(deptRows.map((d) => [d.code, d.id]));

    const userSeed = [
      {
        universityId: 'FAC-2026-0101',
        email: 'claire.bennett@meridian.edu',
        role: 'teacher',
        fullName: 'Dr. Claire Bennett',
        departmentId: deptByCode.get('CS') ?? null,
        program: 'Associate Professor of Systems',
        academicYear: 'Tenured Faculty',
        phone: '+1 (555) 210-4410',
        officeRoom: 'Engineering Hall 312',
        bio: 'Researches distributed relational databases and query optimization.',
        avatarUrl: '/src/assets/images/avatar_teacher_1798619660058.jpg',
      },
      {
        universityId: 'FAC-2026-0102',
        email: 'david.okafor@meridian.edu',
        role: 'teacher',
        fullName: 'Prof. David Okafor',
        departmentId: deptByCode.get('MATH') ?? null,
        program: 'Senior Lecturer in Applied Math',
        academicYear: 'Faculty Senate',
        phone: '+1 (555) 210-4488',
        officeRoom: 'Euler Building 204',
        bio: 'Focuses on discrete structures, statistical inference, and stochastic processes.',
        avatarUrl: '/src/assets/images/avatar_admin_1798619659140.jpg',
      },
      {
        universityId: 'STU-2026-1001',
        email: 'maya.patel@meridian.edu',
        role: 'student',
        fullName: 'Maya Patel',
        departmentId: deptByCode.get('CS') ?? null,
        program: 'B.Sc. Computer Science',
        academicYear: 'Year 3 · Fall 2026',
        phone: '+1 (555) 480-1120',
        address: '412 North Quad Residence',
        emergencyContact: 'Rohan Patel (+1 555 480-9910)',
        bio: 'Focusing on database engineering and web systems.',
        avatarUrl: '/src/assets/images/avatar_student_1798619660281.jpg',
      },
      {
        universityId: 'STU-2026-1002',
        email: 'lucas.meyer@meridian.edu',
        role: 'student',
        fullName: 'Lucas Meyer',
        departmentId: deptByCode.get('CS') ?? null,
        program: 'B.Sc. Computer Science',
        academicYear: 'Year 3 · Fall 2026',
        phone: '+1 (555) 480-1184',
        address: '209 Cedar Commons',
        emergencyContact: 'Hannah Meyer (+1 555 480-7741)',
        bio: 'Interested in compilers and operating systems.',
        avatarUrl: '/src/assets/images/avatar_admin_1798619659140.jpg',
      },
      {
        universityId: 'STU-2026-1003',
        email: 'sofia.chen@meridian.edu',
        role: 'student',
        fullName: 'Sofia Chen',
        departmentId: deptByCode.get('MATH') ?? null,
        program: 'B.Sc. Applied Mathematics',
        academicYear: 'Year 2 · Fall 2026',
        phone: '+1 (555) 480-1240',
        address: '118 West Terrace Hall',
        emergencyContact: 'Wei Chen (+1 555 480-6620)',
        bio: 'Double-minoring in Economics and Statistical Computing.',
        avatarUrl: '/src/assets/images/avatar_teacher_1798619660058.jpg',
      },
      {
        universityId: 'STU-2026-1004',
        email: 'ethan.brooks@meridian.edu',
        role: 'student',
        fullName: 'Ethan Brooks',
        departmentId: deptByCode.get('BUS') ?? null,
        program: 'B.A. Quantitative Economics',
        academicYear: 'Year 4 · Fall 2026',
        phone: '+1 (555) 480-1399',
        address: '305 Mercer House',
        emergencyContact: 'Claire Brooks (+1 555 480-5501)',
        bio: 'Capstone thesis on regional supply chain resilience.',
        avatarUrl: '/src/assets/images/avatar_admin_1798619659140.jpg',
      },
      {
        universityId: 'STU-2026-1005',
        email: 'amara.hassan@meridian.edu',
        role: 'student',
        fullName: 'Amara Hassan',
        departmentId: deptByCode.get('CS') ?? null,
        program: 'B.Sc. Software Engineering',
        academicYear: 'Year 2 · Fall 2026',
        phone: '+1 (555) 480-1415',
        address: '214 North Quad Residence',
        emergencyContact: 'Tariq Hassan (+1 555 480-3328)',
        bio: 'Member of the Meridian Security & Systems Society.',
        avatarUrl: '/src/assets/images/avatar_student_1798619660281.jpg',
      },
    ];

    for (const u of userSeed) {
      await db
        .insert(users)
        .values({ ...u, status: 'active', createdById: actor.id })
        .onConflictDoNothing();
    }

    const allUsersRows = await db.select().from(users);
    const userByIdCode = new Map(allUsersRows.map((u) => [u.universityId, u.id]));

    const courseSeed = [
      {
        code: 'CS-301',
        title: 'Relational Database Systems',
        credits: 4,
        semester: 'Fall 2026',
        schedule: 'Mon / Wed · 10:00–11:30',
        room: 'Hall B-204',
        departmentId: deptByCode.get('CS') ?? null,
        teacherId: userByIdCode.get('FAC-2026-0101') ?? null,
      },
      {
        code: 'CS-320',
        title: 'Software Architecture & Security',
        credits: 3,
        semester: 'Fall 2026',
        schedule: 'Tue / Thu · 13:30–15:00',
        room: 'Eng. Lab 108',
        departmentId: deptByCode.get('CS') ?? null,
        teacherId: userByIdCode.get('FAC-2026-0101') ?? null,
      },
      {
        code: 'MATH-210',
        title: 'Linear Algebra & Probability',
        credits: 3,
        semester: 'Fall 2026',
        schedule: 'Mon / Wed · 14:00–15:30',
        room: 'Euler 102',
        departmentId: deptByCode.get('MATH') ?? null,
        teacherId: userByIdCode.get('FAC-2026-0102') ?? null,
      },
    ];

    for (const c of courseSeed) {
      await db.insert(courses).values(c).onConflictDoNothing();
    }

    const allCoursesRows = await db.select().from(courses);
    const courseByCode = new Map(allCoursesRows.map((c) => [c.code, c.id]));

    const enrollmentPairs: Array<[string, string]> = [
      ['CS-301', 'STU-2026-1001'],
      ['CS-301', 'STU-2026-1002'],
      ['CS-301', 'STU-2026-1003'],
      ['CS-301', 'STU-2026-1005'],
      ['CS-320', 'STU-2026-1001'],
      ['CS-320', 'STU-2026-1002'],
      ['CS-320', 'STU-2026-1004'],
      ['MATH-210', 'STU-2026-1001'],
      ['MATH-210', 'STU-2026-1003'],
      ['MATH-210', 'STU-2026-1004'],
      ['MATH-210', 'STU-2026-1005'],
    ];

    for (const [cCode, sCode] of enrollmentPairs) {
      const cid = courseByCode.get(cCode);
      const sid = userByIdCode.get(sCode);
      if (cid && sid) {
        await db
          .insert(enrollments)
          .values({ courseId: cid, studentId: sid })
          .onConflictDoNothing();
      }
    }

    const cs301 = courseByCode.get('CS-301');
    const fac1 = userByIdCode.get('FAC-2026-0101') ?? actor.id;
    const stu1 = userByIdCode.get('STU-2026-1001');
    const stu2 = userByIdCode.get('STU-2026-1002');
    const stu3 = userByIdCode.get('STU-2026-1003');
    const stu5 = userByIdCode.get('STU-2026-1005');

    if (cs301 && stu1 && stu2 && stu3 && stu5) {
      const attSeed: Array<{
        studentId: number;
        sessionDate: string;
        status: AttendanceStatus;
        remarks: string;
      }> = [
        { studentId: stu1, sessionDate: '2026-10-12', status: 'present', remarks: '' },
        { studentId: stu2, sessionDate: '2026-10-12', status: 'present', remarks: '' },
        { studentId: stu3, sessionDate: '2026-10-12', status: 'late', remarks: '10 min late' },
        { studentId: stu5, sessionDate: '2026-10-12', status: 'present', remarks: '' },
        { studentId: stu1, sessionDate: '2026-10-14', status: 'present', remarks: '' },
        { studentId: stu2, sessionDate: '2026-10-14', status: 'absent', remarks: 'Unexcused' },
        { studentId: stu3, sessionDate: '2026-10-14', status: 'present', remarks: '' },
        { studentId: stu5, sessionDate: '2026-10-14', status: 'excused', remarks: 'Medical note' },
      ];
      for (const a of attSeed) {
        await db
          .insert(attendance)
          .values({
            courseId: cs301,
            studentId: a.studentId,
            sessionDate: a.sessionDate,
            status: a.status,
            remarks: a.remarks,
            markedById: fac1,
          })
          .onConflictDoNothing();
      }

      const existingGrades = await db
        .select({ id: grades.id })
        .from(grades)
        .where(eq(grades.courseId, cs301))
        .limit(1);

      if (existingGrades.length === 0) {
        const gradeItems = [
          {
            studentId: stu1,
            assessmentTitle: 'Midterm Examination',
            category: 'exam' as GradeCategory,
            score: 94,
            maxScore: 100,
            remarks: 'Strong normalization analysis',
          },
          {
            studentId: stu2,
            assessmentTitle: 'Midterm Examination',
            category: 'exam' as GradeCategory,
            score: 86,
            maxScore: 100,
            remarks: 'Solid SQL indexing section',
          },
          {
            studentId: stu3,
            assessmentTitle: 'Midterm Examination',
            category: 'exam' as GradeCategory,
            score: 91,
            maxScore: 100,
            remarks: 'Clear relational algebra proofs',
          },
          {
            studentId: stu5,
            assessmentTitle: 'Midterm Examination',
            category: 'exam' as GradeCategory,
            score: 88,
            maxScore: 100,
            remarks: 'Well-structured schema design',
          },
        ];
        await bulkInsertGrades({ courseId: cs301, uploadedById: fac1, items: gradeItems });
      }
    }

    await logAudit({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'SEED_SAMPLE_DATA',
      targetSummary: 'Initialized sample departments, faculty, students, courses, attendance, and grades',
    });

    return { ok: true };
  } catch (error) {
    throw sanitizeDbError('seedSampleUniversityData', error);
  }
}
