'use server';

import argon2 from 'argon2';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';

async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin') {
    throw new Error('Forbidden: Admin access required.');
  }
  return user;
}

export async function createStaff(formData: FormData) {
  const admin = await requireAdmin();

  const username = String(formData.get('username') || '').trim();
  const password = String(formData.get('password') || '');
  const role = String(formData.get('role') || 'cashier') === 'admin' ? 'admin' : 'cashier';

  if (!username || password.length < 6) {
    return { error: 'Username is required and password must be at least 6 characters.' };
  }

  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing) {
    return { error: 'That username is already taken.' };
  }

  const hashedPassword = await argon2.hash(password);

  await prisma.user.create({
    data: {
      username,
      password: hashedPassword,
      role,
      businessId: admin.businessId,
    },
  });

  revalidatePath('/staff');
  return { success: true };
}

export async function deleteStaff(staffId: number) {
  const admin = await requireAdmin();

  if (staffId === admin.id) {
    return { error: 'You cannot delete your own account.' };
  }

  // Cascade delete on User -> Session automatically logs out deleted Cashiers
  await prisma.user.deleteMany({
    where: {
      id: staffId,
      businessId: admin.businessId,
    },
  });

  revalidatePath('/staff');
  return { success: true };
}