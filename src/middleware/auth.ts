import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq, sql } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import type { UserRole } from '../shared/types.ts';

export interface AppUserContext {
  id: number;
  uid: string | null;
  universityId: string;
  email: string;
  role: UserRole;
  fullName: string;
  status: string;
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  appUser?: AppUserContext;
}

export const requireFirebaseAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token is missing.' });
    return;
  }

  try {
    req.firebaseUser = await adminAuth.verifyIdToken(token);
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
};

export type ResolveUserResult =
  | { ok: true; user: AppUserContext }
  | { ok: false; status: number; code: string; error: string };

export async function resolveAndBindUniversityUser(
  uid: string,
  email: string,
): Promise<ResolveUserResult> {
  const normalizedEmail = email.trim().toLowerCase();

  let found = await db
    .select({
      id: users.id,
      uid: users.uid,
      universityId: users.universityId,
      email: users.email,
      role: users.role,
      fullName: users.fullName,
      status: users.status,
    })
    .from(users)
    .where(eq(users.uid, uid))
    .limit(1);

  // If not yet bound by UID, bind by pre-registered admin-issued email (case-insensitive)
  if (found.length === 0 && normalizedEmail) {
    const byEmail = await db
      .select({
        id: users.id,
        uid: users.uid,
        universityId: users.universityId,
        email: users.email,
        role: users.role,
        fullName: users.fullName,
        status: users.status,
      })
      .from(users)
      .where(sql`lower(${users.email}) = ${normalizedEmail}`)
      .limit(1);

    if (byEmail.length > 0) {
      const record = byEmail[0];
      if (record.uid && record.uid !== uid) {
        return {
          ok: false,
          status: 403,
          code: 'EMAIL_ALREADY_BOUND',
          error: 'This university email is already linked to another sign-in account.',
        };
      }
      const [updated] = await db
        .update(users)
        .set({ uid, updatedAt: new Date() })
        .where(eq(users.id, record.id))
        .returning({
          id: users.id,
          uid: users.uid,
          universityId: users.universityId,
          email: users.email,
          role: users.role,
          fullName: users.fullName,
          status: users.status,
        });
      found = [updated];
    }
  }

  if (found.length === 0) {
    return {
      ok: false,
      status: 403,
      code: 'UNREGISTERED_ACCOUNT',
      error: 'No university ID has been issued for this account. Contact Admin Staff.',
    };
  }

  const activeUser = found[0];
  if (activeUser.status !== 'active') {
    return {
      ok: false,
      status: 403,
      code: 'INACTIVE_ACCOUNT',
      error: 'This university account has been deactivated. Contact Admin Staff.',
    };
  }

  return {
    ok: true,
    user: {
      id: activeUser.id,
      uid: activeUser.uid,
      universityId: activeUser.universityId,
      email: activeUser.email,
      role: activeUser.role as UserRole,
      fullName: activeUser.fullName,
      status: activeUser.status,
    },
  };
}

export const requireUniversityUser = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  if (!req.firebaseUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  try {
    const result = await resolveAndBindUniversityUser(
      req.firebaseUser.uid,
      req.firebaseUser.email ?? '',
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    req.appUser = result.user;
    next();
  } catch (error) {
    console.error('Failed to resolve university user:', error);
    res.status(500).json({ error: 'Unable to verify university access right now.' });
  }
};

export const requireRole = (...allowedRoles: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.appUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.appUser.role)) {
      res.status(403).json({
        error: `Access denied. This action requires ${allowedRoles.join(' or ')} permissions.`,
      });
      return;
    }
    next();
  };
};
