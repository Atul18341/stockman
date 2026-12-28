'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';
import { uploadImageToR2, deleteImageFromR2 } from '@/lib/r2';

function getOptionalText(formData: FormData, key: string): string | null {
  const raw = formData.get(key);
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function getUploadedFile(formData: FormData, key: string): File | null {
  const entry = formData.get(key);
  if (entry instanceof File && entry.size > 0) {
    return entry;
  }
  return null;
}

export async function updateBusinessSettings(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin') {
    throw new Error('Unauthorized: Admin access required.');
  }

  const name = getOptionalText(formData, 'business_name');
  if (!name || name.length < 2) {
    throw new Error('Business name must be at least 2 characters.');
  }

  const phone = getOptionalText(formData, 'business_phone');
  const address = getOptionalText(formData, 'business_address');
  const gstin = getOptionalText(formData, 'gstin')?.toUpperCase() ?? null;
  const upiId = getOptionalText(formData, 'upi_id');
  const bankName = getOptionalText(formData, 'bank_name');
  const accountNumber = getOptionalText(formData, 'account_number');
  const ifscCode = getOptionalText(formData, 'ifsc_code')?.toUpperCase() ?? null;
  const terms = getOptionalText(formData, 'terms') ?? '';

  const logoFile = getUploadedFile(formData, 'logo');
  const signatureFile = getUploadedFile(formData, 'signature');

  const current = await prisma.business.findUnique({
    where: { id: user.businessId },
    select: { logoImage: true, signatureImage: true },
  });

  if (!current) {
    throw new Error('Business profile not found.');
  }

  let nextLogoUrl = current.logoImage;
  let nextSignatureUrl = current.signatureImage;

  if (logoFile) {
    nextLogoUrl = await uploadImageToR2(logoFile, 'logos', user.businessId);
    if (current.logoImage && current.logoImage !== nextLogoUrl) {
      await deleteImageFromR2(current.logoImage);
    }
  }

  if (signatureFile) {
    nextSignatureUrl = await uploadImageToR2(signatureFile, 'signatures', user.businessId);
    if (current.signatureImage && current.signatureImage !== nextSignatureUrl) {
      await deleteImageFromR2(current.signatureImage);
    }
  }

  await prisma.business.update({
    where: { id: user.businessId },
    data: {
      name,
      phone,
      address,
      gstin,
      upiId,
      bankName,
      accountNumber,
      ifscCode,
      terms,
      logoImage: nextLogoUrl,
      signatureImage: nextSignatureUrl,
    },
  });

  revalidatePath('/settings');
  revalidatePath('/billing');
}
