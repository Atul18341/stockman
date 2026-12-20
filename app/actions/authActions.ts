'use server';

import argon2 from 'argon2';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { createSession, destroySession } from '@/lib/session';

// Valid Argon2id hash generated once so dummy verification takes real CPU time
const DUMMY_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$9k3x8mP2qL7vR1nT4wY6zA$8H2jK5mN9pQ3rS7tV1wX4yZ6bC8dF0gH2jK4lM6nP8q';

const WINDOW_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;
const USERNAME_REGEX = /^[a-zA-Z0-9_.-]{3,32}$/;

export type RegisterState = {
  error?: string;
  values?: {
    businessName: string;
    username: string;
  };
} | null;

async function isRateLimited(identifier: string): Promise<boolean> {
  const now = BigInt(Date.now());
  const threshold = BigInt(Date.now() - WINDOW_MS);

  const rows = await prisma.$queryRaw<{ requestCount: number }[]>`
    INSERT INTO "RateLimit" ("identifier", "requestCount", "windowStart")
    VALUES (${identifier}, 1, ${now})
    ON CONFLICT ("identifier") DO UPDATE
    SET
      "requestCount" = CASE
        WHEN "RateLimit"."windowStart" < ${threshold} THEN 1
        ELSE "RateLimit"."requestCount" + 1
      END,
      "windowStart" = CASE
        WHEN "RateLimit"."windowStart" < ${threshold} THEN ${now}
        ELSE "RateLimit"."windowStart"
      END
    RETURNING "requestCount";
  `;

  return (rows[0]?.requestCount ?? 1) > MAX_ATTEMPTS;
}

export async function loginAction(
  _prevState: { error?: string } | null,
  formData: FormData
) {
  const username = String(formData.get('username') || '').trim();
  const password = String(formData.get('password') || '');

  if (!username || !password) {
    return { error: 'Username and password are required.' };
  }

  let redirectTo: string | null = null;

  try {
    if (await isRateLimited(`login_${username.toLowerCase()}`)) {
      return { error: 'Too many login attempts. Try again in 1 minute.' };
    }

    const user = await prisma.user.findUnique({
      where: { username },
    });

    if (!user) {
      await argon2.verify(DUMMY_HASH, password).catch(() => {});
      return { error: 'Invalid username or password.' };
    }

    const isValid = await argon2.verify(user.password, password);
    if (!isValid) {
      return { error: 'Invalid username or password.' };
    }

    await createSession(user.id);
    redirectTo = user.role === 'admin' ? '/dashboard' : '/billing';
  } catch (err: any) {
    console.error('REAL PRISMA ERROR (loginAction):', {
      message: err?.message,
      code: err?.code,
      meta: err?.meta,
      cause: err?.cause,
      stack: err?.stack,
    });
    return { error: 'Database connection error. Please try again.' };
  }

  redirect(redirectTo);
}

export async function registerBusinessAction(
  _prevState: RegisterState,
  formData: FormData
): Promise<RegisterState> {
  const businessName = String(formData.get('businessName') || '').trim();
  const username = String(formData.get('username') || '').trim();
  const password = String(formData.get('password') || '');
  const confirmPassword = String(formData.get('confirmPassword') || '');

  const values = { businessName, username };

  if (businessName.length < 2 || businessName.length > 100) {
    return { error: 'Business / Shop name must be between 2 and 100 characters.', values };
  }

  if (!USERNAME_REGEX.test(username)) {
    return {
      error: 'Username must be 3–32 characters using only letters, numbers, underscores, dots, or hyphens.',
      values,
    };
  }

  if (password.length < 6) {
    return { error: 'Password must be at least 6 characters long.', values };
  }

  if (password !== confirmPassword) {
    return { error: 'Passwords do not match.', values };
  }

  try {
    if (await isRateLimited(`register_${username.toLowerCase()}`)) {
      return { error: 'Too many registration attempts. Please try again in 1 minute.', values };
    }

    const existingUser = await prisma.user.findUnique({
      where: { username },
      select: { id: true },
    });

    if (existingUser) {
      return { error: 'That username is already taken. Please choose another.', values };
    }

    const hashedPassword = await argon2.hash(password);

    const created = await prisma.$transaction(async (tx) => {
      const business = await tx.business.create({
        data: {
          name: businessName,
          phone: null,
          gstin: null,
          address: null,
        },
      });

      return tx.user.create({
        data: {
          username,
          password: hashedPassword,
          role: 'admin',
          businessId: business.id,
        },
      });
    });

    await createSession(created.id);
  } catch (err: any) {
    console.error('REAL PRISMA ERROR (registerBusinessAction):', {
      message: err?.message,
      code: err?.code,
      meta: err?.meta,
      cause: err?.cause,
      stack: err?.stack,
    });
    return {
      error: 'Unable to create your account right now. Check your internet connection and try again.',
      values,
    };
  }

  redirect('/dashboard');
}

export async function logoutAction() {
  await destroySession();
  redirect('/login');
}

