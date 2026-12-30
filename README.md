# Meridian University Portal

A full-stack, role-based University Management System built with **React**, **TypeScript**, **Vite**, **Express**, **Drizzle ORM**, **PostgreSQL**, and **Firebase Authentication**.

## Role-Based Access Control

- **Admin Staff (`admin`)**: The only role permitted to issue University IDs (`ADM`, `FAC`, `STU`), manage user accounts, create departments and courses, assign instructors, manage student enrollments, review academic records, and view the audit log.
- **Faculty (`teacher`)**: Manage attendance sessions and upload grades (manually or via CSV) for their assigned courses, and manage their own profile details.
- **Students (`student`)**: View their personal dashboard (enrolled courses, attendance history, uploaded grades, and GPA) and edit or delete their own profile details.

---

## Running Locally in Visual Studio Code

### 1. Prerequisites

- [Visual Studio Code](https://code.visualstudio.com/)
- [Node.js](https://nodejs.org/) v20 or newer
- [PostgreSQL](https://www.postgresql.org/) running locally (or a hosted PostgreSQL database)

### 2. Open the Project & Install Dependencies

1. Open the project folder in VS Code (`File → Open Folder...`).
2. Open the integrated terminal (`Terminal → New Terminal`, or press `` Ctrl + ` `` / `` Cmd + ` ``).
3. Install dependencies:

```bash
npm install
```

### 3. Configure Environment Variables

Create a `.env` file in the project root with your PostgreSQL connection details (never commit `.env` to version control):

```env
SQL_HOST=localhost
SQL_DB_NAME=university_db
SQL_USER=postgres
SQL_PASSWORD=your_password
SQL_ADMIN_USER=postgres
SQL_ADMIN_PASSWORD=your_password
PORT=3000
```

Create an empty PostgreSQL database matching `SQL_DB_NAME` before continuing:

```sql
CREATE DATABASE university_db;
```

> **Note on SSL:** `src/db/drizzle.config.ts` is configured with `ssl: false` for local PostgreSQL / Unix socket connections. If you connect to a remote PostgreSQL provider that requires SSL, enable SSL in `src/db/index.ts` and `src/db/drizzle.config.ts`.

### 4. Push the Database Schema

Create all tables (`departments`, `users`, `courses`, `enrollments`, `attendance`, `grades`, and `audit_logs`) in PostgreSQL:

```bash
npx drizzle-kit push --config=src/db/drizzle.config.ts
```

### 5. Allow `localhost` for Google Sign-In

`firebase-applet-config.json` is included in the project root. In your Firebase Console:

1. Go to **Authentication → Settings → Authorized domains**.
2. Confirm that `localhost` is listed so Google Sign-In popups work locally.

### 6. Start the Development Server

```bash
npm run dev
```

Open **http://localhost:3000** in your browser.

---

## First-Run Setup

1. On the first launch (when no Admin account exists in PostgreSQL yet), sign in with Google to claim the initial administrator ID (`ADM-2026-0001`). Initial setup locks permanently once claimed.
2. From the Admin **Overview**, you can optionally click **Load Sample Data** to populate sample departments, faculty, students, courses, attendance sessions, and grades.
3. To give another person access, go to **ID Registry → Issue University ID** and enter their Google email address. When they sign in, their account binds automatically to that issued ID and role.

---

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Starts the Express API and Vite development server on port `3000`. |
| `npm run build` | Builds the production frontend bundle into `dist/`. |
| `npm start` | Runs the Express server (`server.ts`). Set `NODE_ENV=production` to serve `dist/`. |
| `npm run lint` | Runs TypeScript type-checking (`tsc --noEmit`). |
