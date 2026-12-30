export type UserRole = 'admin' | 'teacher' | 'student';
export type UserStatus = 'active' | 'inactive';
export type AttendanceStatus = 'present' | 'absent' | 'late' | 'excused';
export type GradeCategory = 'exam' | 'assignment' | 'quiz' | 'lab' | 'project';

export interface DepartmentRecord {
  id: number;
  code: string;
  name: string;
  description: string;
  createdAt: string;
  userCount?: number;
  courseCount?: number;
}

export interface UserProfile {
  id: number;
  uid: string | null;
  universityId: string;
  email: string;
  role: UserRole;
  fullName: string;
  departmentId: number | null;
  departmentName?: string | null;
  departmentCode?: string | null;
  program: string;
  academicYear: string;
  phone: string;
  address: string;
  dateOfBirth: string;
  emergencyContact: string;
  officeRoom: string;
  bio: string;
  avatarUrl: string;
  status: UserStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CourseRecord {
  id: number;
  code: string;
  title: string;
  credits: number;
  semester: string;
  schedule: string;
  room: string;
  departmentId: number | null;
  departmentCode?: string | null;
  departmentName?: string | null;
  teacherId: number | null;
  teacherName?: string | null;
  teacherUniversityId?: string | null;
  enrollmentCount?: number;
}

export interface AttendanceRecord {
  id: number;
  courseId: number;
  courseCode?: string;
  courseTitle?: string;
  studentId: number;
  studentName?: string;
  studentUniversityId?: string;
  sessionDate: string;
  status: AttendanceStatus;
  remarks: string;
  markedByName?: string | null;
  updatedAt: string;
}

export interface GradeRecord {
  id: number;
  courseId: number;
  courseCode?: string;
  courseTitle?: string;
  credits?: number;
  studentId: number;
  studentName?: string;
  studentUniversityId?: string;
  assessmentTitle: string;
  category: GradeCategory;
  score: number;
  maxScore: number;
  letterGrade: string;
  gradePoints: number;
  remarks: string;
  uploadedByName?: string | null;
  uploadedAt: string;
  updatedAt: string;
}

export interface AuditLogRecord {
  id: number;
  actorId: number | null;
  actorName: string;
  actorRole: string;
  action: string;
  targetSummary: string;
  createdAt: string;
}

export interface AdminDashboardData {
  stats: {
    totalStudents: number;
    totalTeachers: number;
    totalAdmins: number;
    totalDepartments: number;
    totalCourses: number;
    attendanceRate: number;
    averageGpa: number;
    totalGradesUploaded: number;
  };
  departmentBreakdown: Array<{
    id: number;
    code: string;
    name: string;
    students: number;
    teachers: number;
    courses: number;
  }>;
  recentLogs: AuditLogRecord[];
}

export interface TeacherCourseSummary extends CourseRecord {
  enrolledStudents: Array<{
    id: number;
    universityId: string;
    fullName: string;
    email: string;
    program: string;
    academicYear: string;
    attendanceRate: number;
    averagePercent: number | null;
  }>;
  totalSessions: number;
  attendanceRate: number;
  gradesCount: number;
}

export interface StudentDashboardData {
  profile: UserProfile;
  summary: {
    enrolledCourses: number;
    totalCredits: number;
    attendanceRate: number;
    presentCount: number;
    lateCount: number;
    absentCount: number;
    excusedCount: number;
    gpa: number | null;
    gradedItems: number;
  };
  courses: Array<{
    id: number;
    code: string;
    title: string;
    credits: number;
    semester: string;
    schedule: string;
    room: string;
    teacherName: string | null;
    attendanceRate: number;
    attendedSessions: number;
    totalSessions: number;
    averagePercent: number | null;
    letterGrade: string | null;
  }>;
  attendance: AttendanceRecord[];
  grades: GradeRecord[];
}

export interface LetterGradeResult {
  letter: string;
  points: number;
  percent: number;
}

export function computeLetterGrade(score: number, maxScore: number): LetterGradeResult {
  const safeMax = maxScore > 0 ? maxScore : 100;
  const percent = Math.max(0, Math.min(100, (score / safeMax) * 100));
  if (percent >= 93) return { letter: 'A', points: 4.0, percent };
  if (percent >= 90) return { letter: 'A-', points: 3.7, percent };
  if (percent >= 87) return { letter: 'B+', points: 3.3, percent };
  if (percent >= 83) return { letter: 'B', points: 3.0, percent };
  if (percent >= 80) return { letter: 'B-', points: 2.7, percent };
  if (percent >= 77) return { letter: 'C+', points: 2.3, percent };
  if (percent >= 73) return { letter: 'C', points: 2.0, percent };
  if (percent >= 70) return { letter: 'C-', points: 1.7, percent };
  if (percent >= 65) return { letter: 'D', points: 1.0, percent };
  return { letter: 'F', points: 0.0, percent };
}

export function formatRoleLabel(role: string): string {
  if (role === 'admin') return 'Admin Staff';
  if (role === 'teacher') return 'Faculty';
  if (role === 'student') return 'Student';
  return role;
}
