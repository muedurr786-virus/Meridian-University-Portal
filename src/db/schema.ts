import { relations } from 'drizzle-orm';
import {
  integer,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const departments = pgTable('departments', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').unique(),
  universityId: text('university_id').notNull().unique(),
  email: text('email').notNull().unique(),
  role: text('role').notNull(), // 'admin' | 'teacher' | 'student'
  fullName: text('full_name').notNull(),
  departmentId: integer('department_id').references(() => departments.id, {
    onDelete: 'set null',
  }),
  program: text('program').notNull().default(''),
  academicYear: text('academic_year').notNull().default(''),
  phone: text('phone').notNull().default(''),
  address: text('address').notNull().default(''),
  dateOfBirth: text('date_of_birth').notNull().default(''),
  emergencyContact: text('emergency_contact').notNull().default(''),
  officeRoom: text('office_room').notNull().default(''),
  bio: text('bio').notNull().default(''),
  avatarUrl: text('avatar_url').notNull().default(''),
  status: text('status').notNull().default('active'), // 'active' | 'inactive'
  createdById: integer('created_by_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const courses = pgTable('courses', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  title: text('title').notNull(),
  credits: integer('credits').notNull().default(3),
  semester: text('semester').notNull(),
  schedule: text('schedule').notNull().default(''),
  room: text('room').notNull().default(''),
  departmentId: integer('department_id').references(() => departments.id, {
    onDelete: 'set null',
  }),
  teacherId: integer('teacher_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const enrollments = pgTable(
  'enrollments',
  {
    id: serial('id').primaryKey(),
    courseId: integer('course_id')
      .references(() => courses.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    enrolledAt: timestamp('enrolled_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('enrollments_course_student_idx').on(table.courseId, table.studentId),
  ],
);

export const attendance = pgTable(
  'attendance',
  {
    id: serial('id').primaryKey(),
    courseId: integer('course_id')
      .references(() => courses.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    sessionDate: text('session_date').notNull(), // YYYY-MM-DD
    status: text('status').notNull(), // 'present' | 'absent' | 'late' | 'excused'
    remarks: text('remarks').notNull().default(''),
    markedById: integer('marked_by_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('attendance_course_student_date_idx').on(
      table.courseId,
      table.studentId,
      table.sessionDate,
    ),
  ],
);

export const grades = pgTable('grades', {
  id: serial('id').primaryKey(),
  courseId: integer('course_id')
    .references(() => courses.id, { onDelete: 'cascade' })
    .notNull(),
  studentId: integer('student_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  assessmentTitle: text('assessment_title').notNull(),
  category: text('category').notNull().default('exam'), // 'exam' | 'assignment' | 'quiz' | 'lab' | 'project'
  score: real('score').notNull(),
  maxScore: real('max_score').notNull().default(100),
  letterGrade: text('letter_grade').notNull(),
  gradePoints: real('grade_points').notNull(),
  remarks: text('remarks').notNull().default(''),
  uploadedById: integer('uploaded_by_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  uploadedAt: timestamp('uploaded_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorId: integer('actor_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  actorName: text('actor_name').notNull(),
  actorRole: text('actor_role').notNull(),
  action: text('action').notNull(),
  targetSummary: text('target_summary').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const departmentsRelations = relations(departments, ({ many }) => ({
  users: many(users),
  courses: many(courses),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  department: one(departments, {
    fields: [users.departmentId],
    references: [departments.id],
  }),
  taughtCourses: many(courses),
  enrollments: many(enrollments),
}));

export const coursesRelations = relations(courses, ({ one, many }) => ({
  department: one(departments, {
    fields: [courses.departmentId],
    references: [departments.id],
  }),
  teacher: one(users, {
    fields: [courses.teacherId],
    references: [users.id],
  }),
  enrollments: many(enrollments),
  attendance: many(attendance),
  grades: many(grades),
}));
