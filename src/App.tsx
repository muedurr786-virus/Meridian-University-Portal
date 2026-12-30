import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  LayoutDashboard,
  Users,
  BookOpen,
  ClipboardCheck,
  GraduationCap,
  FileText,
  UserCircle,
  LogOut,
  Menu,
  X,
  UserPlus,
  History,
} from 'lucide-react';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase.ts';
import { formatRoleLabel, type UserProfile } from './shared/types.ts';
import { AuthGate } from './components/AuthGate.tsx';
import { Avatar } from './components/Avatar.tsx';
import { AdminPortal, type AdminSection } from './components/AdminPortal.tsx';
import { TeacherPortal } from './components/TeacherPortal.tsx';
import { StudentPortal } from './components/StudentPortal.tsx';

type GateMode = 'loading' | 'signed_out' | 'needs_initial_admin' | 'unregistered' | 'inactive' | 'error' | 'authenticated';

type TeacherSection = 'dashboard' | 'attendance' | 'grades' | 'profile';
type StudentSection = 'dashboard' | 'profile';

interface NavItem {
  id: string;
  label: string;
  icon: typeof LayoutDashboard;
}

const ADMIN_NAV: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'users', label: 'ID Registry', icon: Users },
  { id: 'courses', label: 'Courses', icon: BookOpen },
  { id: 'records', label: 'Records', icon: FileText },
  { id: 'audit', label: 'Audit Log', icon: History },
  { id: 'profile', label: 'My Profile', icon: UserCircle },
];

const TEACHER_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'attendance', label: 'Attendance', icon: ClipboardCheck },
  { id: 'grades', label: 'Grades', icon: FileText },
  { id: 'profile', label: 'My Profile', icon: UserCircle },
];

const STUDENT_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'profile', label: 'My Profile', icon: UserCircle },
];

export default function App() {
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [gateMode, setGateMode] = useState<GateMode>('loading');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Navigation state per role
  const [adminSection, setAdminSection] = useState<AdminSection>('overview');
  const [teacherSection, setTeacherSection] = useState<TeacherSection>('dashboard');
  const [studentSection, setStudentSection] = useState<StudentSection>('dashboard');
  const [openCreateUserSignal, setOpenCreateUserSignal] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Inline toast notification
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const notify = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const verifySession = async (user: FirebaseUser | null) => {
    if (!user) {
      setProfile(null);
      setGateMode('signed_out');
      return;
    }
    setAuthError(null);
    try {
      const res = await authFetch('/api/auth/me');
      const data = await res.json();
      if (res.ok && data.status === 'needs_initial_admin') {
        setProfile(null);
        setGateMode('needs_initial_admin');
        return;
      }
      if (res.ok && data.status === 'authenticated' && data.user) {
        setProfile(data.user);
        setGateMode('authenticated');
        return;
      }
      if (res.status === 403) {
        setProfile(null);
        if (data.code === 'INACTIVE_ACCOUNT') {
          setGateMode('inactive');
        } else {
          setGateMode('unregistered');
        }
        return;
      }
      throw new Error(data.error || 'Could not verify university session.');
    } catch (err) {
      setProfile(null);
      setAuthError(err instanceof Error ? err.message : 'Unable to reach university server.');
      setGateMode('error');
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      verifySession(user);
    });
    return () => unsub();
  }, []);

  const handleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg =
        err instanceof Error && err.message.includes('popup-closed')
          ? 'Sign-in window was closed before completing.'
          : 'Google sign-in could not be completed. Please try again.';
      setAuthError(msg);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleClaimAdmin = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await authFetch('/api/auth/claim-admin', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to activate administrator account.');
      setProfile(data.user);
      setAdminSection('overview');
      setGateMode('authenticated');
      notify('success', `Administrator ID ${data.user.universityId} activated.`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to claim admin account.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await logOut();
    setProfile(null);
    setGateMode('signed_out');
    setMobileMenuOpen(false);
    setAdminSection('overview');
    setTeacherSection('dashboard');
    setStudentSection('dashboard');
  };

  if (gateMode === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center">
          <GraduationCap className="mx-auto h-8 w-8 text-blue-700" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium text-slate-600">Loading Meridian University…</p>
        </div>
      </div>
    );
  }

  if (gateMode !== 'authenticated' || !profile) {
    return (
      <AuthGate
        mode={gateMode === 'authenticated' ? 'signed_out' : gateMode}
        userEmail={fbUser?.email ?? undefined}
        errorMessage={authError}
        busy={authBusy}
        onSignIn={handleSignIn}
        onClaimAdmin={handleClaimAdmin}
        onSignOut={handleSignOut}
        onRetry={() => verifySession(fbUser)}
      />
    );
  }

  const navItems =
    profile.role === 'admin'
      ? ADMIN_NAV
      : profile.role === 'teacher'
        ? TEACHER_NAV
        : STUDENT_NAV;

  const activeNavId =
    profile.role === 'admin'
      ? adminSection
      : profile.role === 'teacher'
        ? teacherSection
        : studentSection;

  const activeNavLabel = navItems.find((n) => n.id === activeNavId)?.label ?? 'Dashboard';

  const handleSelectNav = (id: string) => {
    if (profile.role === 'admin') setAdminSection(id as AdminSection);
    if (profile.role === 'teacher') setTeacherSection(id as TeacherSection);
    if (profile.role === 'student') setStudentSection(id as StudentSection);
    setMobileMenuOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white">
      <div>
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-200 px-6">
          <GraduationCap className="h-5 w-5 text-blue-700 shrink-0" aria-hidden="true" />
          <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Meridian
          </span>
        </div>

        <nav className="mt-4 space-y-1 px-3" aria-label="Portal navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeNavId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${active ? 'text-blue-700' : 'text-slate-400'}`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate-200 p-4">
        <div className="flex items-center gap-3">
          <Avatar src={profile.avatarUrl} name={profile.fullName} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-slate-900">{profile.fullName}</p>
            <p className="truncate text-xs text-slate-500 font-mono tabular-nums">
              {profile.universityId} · {formatRoleLabel(profile.role)}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="mt-3 w-full flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-64 max-w-[85vw] h-full border-r border-slate-200 shadow-xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-3 top-4 rounded-md p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden rounded-md p-2 text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 whitespace-nowrap hidden sm:inline">
                {formatRoleLabel(profile.role)}
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-semibold text-slate-900 truncate">
                {activeNavLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {profile.role === 'admin' && (
              <button
                type="button"
                onClick={() => {
                  setAdminSection('users');
                  setOpenCreateUserSignal((n) => n + 1);
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Issue ID</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-8 sm:py-8 max-w-7xl w-full mx-auto">
          {toast && (
            <div
              role="status"
              className={`mb-6 flex items-center justify-between gap-4 rounded-lg border px-4 py-3 text-sm ${
                toast.type === 'success'
                  ? 'border-green-200 bg-green-50 text-green-800'
                  : 'border-red-200 bg-red-50 text-red-800'
              }`}
            >
              <span>{toast.message}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="Dismiss message"
                className="rounded p-0.5 hover:bg-black/5 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {profile.role === 'admin' && (
            <AdminPortal
              activeSection={adminSection}
              profile={profile}
              openCreateUserSignal={openCreateUserSignal}
              onProfileUpdated={setProfile}
              onAccountDeleted={handleSignOut}
              onNotify={notify}
              onNavigate={setAdminSection}
            />
          )}

          {profile.role === 'teacher' && (
            <TeacherPortal
              activeSection={teacherSection}
              profile={profile}
              onProfileUpdated={setProfile}
              onAccountDeleted={handleSignOut}
              onNotify={notify}
            />
          )}

          {profile.role === 'student' && (
            <StudentPortal
              activeSection={studentSection}
              profile={profile}
              onProfileUpdated={setProfile}
              onAccountDeleted={handleSignOut}
              onNotify={notify}
            />
          )}
        </main>
      </div>
    </div>
  );
}
