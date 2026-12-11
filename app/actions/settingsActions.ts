'use server';

import { writeFile, mkdir } from 'fs/promises';
import path from 'path';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_IMAGE_EXT: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
};

async function saveUploadedFile(
  file: FormDataEntryValue | null,
  folder: string,
  prefix: string
): Promise<string | null> {
  if (!(file instanceof File) || file.size === 0) return null;

  const ext = ALLOWED_IMAGE_EXT[file.type];
  if (!ext) {
    throw new Error('Only PNG, JPG, and WebP images are allowed.');
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Image must be 2 MB or smaller.');
  }

  const bytes = await file.arrayBuffer();
  const buffer = Buffer.from(bytes);
  const fileName = `${prefix}_${Date.now()}${ext}`;
  const uploadDir = path.join(process.cwd(), 'public', 'uploads', folder);

  await mkdir(uploadDir, { recursive: true });
  await writeFile(path.join(uploadDir, fileName), buffer);

  return `/uploads/${folder}/${fileName}`;
}

function toNullableString(value: FormDataEntryValue | null, uppercase = false): string | null {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return null;
  return uppercase ? trimmed.toUpperCase() : trimmed;
}

export async function updateBusinessSettings(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin') {
    throw new Error('Unauthorized: Admin access required.');
  }

  const businessId = user.businessId;
  const name = String(formData.get('business_name') ?? '').trim();
  if (!name) {
    throw new Error('Business name is required.');
  }

  const [logoPath, sigPath] = await Promise.all([
    saveUploadedFile(formData.get('logo'), 'logos', `logo_${businessId}`),
    saveUploadedFile(formData.get('signature'), 'signatures', `sig_${businessId}`),
  ]);

  const terms = String(formData.get('terms') ?? '').trim();

  await prisma.business.update({
    where: { id: businessId },
    data: {
      name,
      phone: toNullableString(formData.get('business_phone')),
      gstin: toNullableString(formData.get('gstin'), true),
      address: toNullableString(formData.get('business_address')),
      upiId: toNullableString(formData.get('upi_id')),
      bankName: toNullableString(formData.get('bank_name')),
      accountNumber: toNullableString(formData.get('account_number')),
      ifscCode: toNullableString(formData.get('ifsc_code'), true),
      ...(formData.has('holder_name')
        ? { holderName: toNullableString(formData.get('holder_name')) }
        : {}),
      terms: terms || 'Goods once sold will not be taken back.',
      ...(logoPath ? { logoImage: logoPath } : {}),
      ...(sigPath ? { signatureImage: sigPath } : {}),
    },
  });

  revalidatePath('/settings');
  revalidatePath('/dashboard');
  revalidatePath('/billing');
}