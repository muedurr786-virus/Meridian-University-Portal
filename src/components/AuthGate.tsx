import { useState } from 'react';
import { ShieldCheck, ArrowRight, LogOut, GraduationCap } from 'lucide-react';

interface AuthGateProps {
  mode: 'signed_out' | 'needs_initial_admin' | 'unregistered' | 'inactive' | 'error';
  userEmail?: string;
  errorMessage?: string | null;
  busy?: boolean;
  onSignIn: () => void;
  onClaimAdmin: () => void;
  onSignOut: () => void;
  onRetry?: () => void;
}

const CAMPUS_HERO = '/src/assets/images/campus_quad_hero_1798619659152.jpg';

export function AuthGate({
  mode,
  userEmail,
  errorMessage,
  busy = false,
  onSignIn,
  onClaimAdmin,
  onSignOut,
  onRetry,
}: AuthGateProps) {
  const [imageError, setImageError] = useState(false);

  return (
    <div className="min-h-screen w-full bg-slate-50 lg:grid lg:grid-cols-12 items-stretch">
      {/* Left Brand / Sign-In Column */}
      <div className="flex flex-col justify-between bg-white px-6 py-10 sm:px-12 lg:col-span-5 lg:px-14 lg:py-12 border-r border-slate-200">
        <div className="flex items-center gap-2.5">
          <GraduationCap className="h-6 w-6 text-blue-700 shrink-0" aria-hidden="true" />
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Meridian University
          </span>
        </div>

        <div className="my-12 max-w-md w-full">
          {mode === 'signed_out' && (
            <>
              <p className="text-sm font-medium text-blue-700">Academic Portal</p>
              <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-[1.15] [text-wrap:balance]">
                One campus workspace for administration, faculty, and students.
              </h1>
              <p className="mt-4 text-base leading-relaxed text-slate-600">
                Sign in with your university Google account. Access is verified against official
                records issued exclusively by Admin Staff.
              </p>

              {errorMessage && (
                <div className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                  {errorMessage}
                </div>
              )}

              <button
                type="button"
                onClick={onSignIn}
                disabled={busy}
                className="mt-8 w-full flex items-center justify-center gap-3 rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <span>{busy ? 'Signing in…' : 'Sign in with Google'}</span>
                {!busy && <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />}
              </button>

              <div className="mt-10 grid grid-cols-3 gap-6 border-t border-slate-200 pt-6 text-xs text-slate-600">
                <div>
                  <p className="font-semibold text-slate-900">Admin Staff</p>
                  <p className="mt-1 leading-relaxed">Issue IDs, courses, and user access.</p>
                </div>
                <div>
                  <p className="font-semibold text-slate-900">Faculty</p>
                  <p className="mt-1 leading-relaxed">Mark attendance and upload grades.</p>
                </div>
                <div>
                  <p className="font-semibold text-slate-900">Students</p>
                  <p className="mt-1 leading-relaxed">View dashboard and manage profile.</p>
                </div>
              </div>
            </>
          )}

          {mode === 'needs_initial_admin' && (
            <>
              <div className="flex items-center gap-2 text-sm font-medium text-blue-700">
                <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Initial Setup</span>
              </div>
              <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900 leading-tight [text-wrap:balance]">
                Register the primary Administrator ID.
              </h1>
              <p className="mt-4 text-sm leading-relaxed text-slate-600">
                No administrator record exists yet. Claiming this workspace assigns ID{' '}
                <span className="font-mono font-medium text-slate-900">ADM-2026-0001</span> to{' '}
                <span className="font-medium text-slate-900">{userEmail}</span> and locks initial
                setup permanently.
              </p>

              {errorMessage && (
                <div className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                  {errorMessage}
                </div>
              )}

              <div className="mt-8 flex flex-col gap-3">
                <button
                  type="button"
                  onClick={onClaimAdmin}
                  disabled={busy}
                  className="w-full flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800 transition-colors cursor-pointer disabled:opacity-60"
                >
                  {busy ? 'Creating Administrator ID…' : 'Activate Administrator Account'}
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  disabled={busy}
                  className="w-full flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>Use a different account</span>
                </button>
              </div>
            </>
          )}

          {mode === 'unregistered' && (
            <>
              <p className="text-sm font-medium text-amber-700">University ID Required</p>
              <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900 leading-tight [text-wrap:balance]">
                No official ID is linked to this email yet.
              </h1>
              <p className="mt-4 text-sm leading-relaxed text-slate-600">
                Your signed-in account (
                <span className="font-medium text-slate-900">{userEmail}</span>) is not registered
                in Meridian University. Only Admin Staff can create and issue Student, Faculty, or
                Staff IDs. Share your email with the Registrar office to activate access.
              </p>

              <div className="mt-8 flex items-center gap-3">
                {onRetry && (
                  <button
                    type="button"
                    onClick={onRetry}
                    disabled={busy}
                    className="rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Check Access Again
                  </button>
                )}
                <button
                  type="button"
                  onClick={onSignOut}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Sign out
                </button>
              </div>
            </>
          )}

          {mode === 'inactive' && (
            <>
              <p className="text-sm font-medium text-red-700">Account Suspended</p>
              <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900 leading-tight">
                This university account is inactive.
              </h1>
              <p className="mt-4 text-sm leading-relaxed text-slate-600">
                Access for <span className="font-medium text-slate-900">{userEmail}</span> has been
                deactivated. Contact Admin Staff to restore your university status.
              </p>
              <button
                type="button"
                onClick={onSignOut}
                className="mt-8 rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Sign out
              </button>
            </>
          )}

          {mode === 'error' && (
            <>
              <p className="text-sm font-medium text-red-700">Connection Issue</p>
              <h1 className="mt-2 font-display text-2xl font-bold text-slate-900">
                Unable to verify your session.
              </h1>
              <p className="mt-3 text-sm text-slate-600">
                {errorMessage || 'Please try again in a moment.'}
              </p>
              <div className="mt-6 flex items-center gap-3">
                {onRetry && (
                  <button
                    type="button"
                    onClick={onRetry}
                    className="rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800 transition-colors cursor-pointer"
                  >
                    Try Again
                  </button>
                )}
                <button
                  type="button"
                  onClick={onSignOut}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Sign out
                </button>
              </div>
            </>
          )}
        </div>

        <p className="text-xs text-slate-500">
          Meridian University · Office of Academic Records
        </p>
      </div>

      {/* Right Campus Visual Column */}
      <div className="hidden lg:block lg:col-span-7 relative overflow-hidden bg-slate-900 min-h-screen">
        {!imageError ? (
          <img
            src={CAMPUS_HERO}
            alt="Meridian University quadrangle and limestone academic library"
            referrerPolicy="no-referrer"
            onError={() => setImageError(true)}
            className="h-full w-full object-cover object-center"
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-slate-800 via-slate-900 to-blue-950" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/25 to-transparent" />
        <div className="absolute bottom-12 left-12 right-12 max-w-xl text-white">
          <p className="text-xs font-medium tracking-wide text-slate-200">
            Fall 2026 · Academic Governance
          </p>
          <p className="mt-2 font-display text-2xl font-semibold leading-snug text-white [text-wrap:balance]">
            Structured identity issuance, verified classroom attendance, and transparent academic
            transcripts backed by relational storage.
          </p>
        </div>
      </div>
    </div>
  );
}
