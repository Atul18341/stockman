import crypto from 'crypto';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';

const COOKIE_NAME = 'stockman_session';
const SESSION_DAYS = 7;

export type SessionUser = {
  id: number;
  name: string;
  role: string;
  businessId: number;
};

export type AuthResult =
  | { status: 'authenticated'; user: SessionUser }
  | { status: 'unauthenticated' }
  | { status: 'offline' };

function hashToken(token: string) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function createSession(userId: number) {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);

  await prisma.session.create({
    data: {
      tokenHash,
      userId,
      expiresAt,
    },
  });

  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    expires: expiresAt,
    path: '/',
  });
}

/**
 * Offline-tolerant session check for POS routes (/billing).
 * Distinguishes between missing/invalid sessions and PostgreSQL connection outages.
 */
export async function getCurrentUserSafe(): Promise<AuthResult> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(COOKIE_NAME)?.value;
  if (!rawToken) return { status: 'unauthenticated' };

  try {
    const tokenHash = hashToken(rawToken);
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: {
            id: true,
            username: true,
            role: true,
            businessId: true,
          },
        },
      },
    });

    if (!session) return { status: 'unauthenticated' };

    if (session.expiresAt < new Date()) {
      await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
      return { status: 'unauthenticated' };
    }

    return {
      status: 'authenticated',
      user: {
        id: session.user.id,
        name: session.user.username,
        role: session.user.role,
        businessId: session.user.businessId,
      },
    };
  } catch (err) {
    console.warn('Database unreachable during session lookup, falling back to offline mode:', err);
    return { status: 'offline' };
  }
}

/**
 * Strict online session check for Admin pages (/staff, /settings) and Server Actions.
 * Returns null if unauthenticated OR if PostgreSQL is unreachable.
 */
export async function getCurrentUser(): Promise<SessionUser | null> {
  const auth = await getCurrentUserSafe();
  return auth.status === 'authenticated' ? auth.user : null;
}

export async function destroySession() {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(COOKIE_NAME)?.value;

  if (rawToken) {
    const tokenHash = hashToken(rawToken);
    // Catch DB errors so local cookie logout still completes if offline
    await prisma.session.deleteMany({ where: { tokenHash } }).catch(() => {});
  }

  cookieStore.delete(COOKIE_NAME);
}