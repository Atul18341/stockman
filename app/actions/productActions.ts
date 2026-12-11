'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';

export type ProductRecord = {
  id: number;
  name: string;
  barcode: string | null;
  price: number;
  gstRate: number;
  quantity: number;
};

type ProductActionResult =
  | { ok: true; product: ProductRecord }
  | { ok: false; error: string };

type DeleteActionResult =
  | { ok: true; deletedId: number }
  | { ok: false; error: string };

const ALLOWED_GST_RATES = new Set([0, 3, 5, 12, 18, 28]);

function getPrismaErrorCode(err: unknown): string | null {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    return typeof code === 'string' ? code : null;
  }
  return null;
}

async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin') {
    return null;
  }
  return user;
}

function normalizeBarcode(raw: string | null | undefined): string | null {
  const cleaned = String(raw ?? '').trim();
  return cleaned.length > 0 ? cleaned : null;
}

function validateProductInput(input: {
  name: string;
  price: number;
  gstRate: number;
  quantity: number;
}): string | null {
  if (!input.name || input.name.length < 2) {
    return 'Product name must be at least 2 characters.';
  }
  if (!Number.isFinite(input.price) || input.price < 0) {
    return 'Price must be a valid non-negative number.';
  }
  if (!ALLOWED_GST_RATES.has(input.gstRate)) {
    return 'Invalid GST rate selected.';
  }
  if (!Number.isInteger(input.quantity) || input.quantity < 0) {
    return 'Stock quantity must be a whole number (0 or higher).';
  }
  return null;
}

export async function createProductAction(input: {
  name: string;
  barcode?: string | null;
  price: number;
  gstRate: number;
  quantity: number;
}): Promise<ProductActionResult> {
  const user = await requireAdmin();
  if (!user) return { ok: false, error: 'Unauthorized: Admin access required.' };

  const name = input.name.trim();
  const barcode = normalizeBarcode(input.barcode);
  const validationError = validateProductInput({
    name,
    price: input.price,
    gstRate: input.gstRate,
    quantity: input.quantity,
  });
  if (validationError) return { ok: false, error: validationError };

  try {
    const product = await prisma.product.create({
      data: {
        businessId: user.businessId,
        name,
        barcode,
        price: input.price,
        gstRate: input.gstRate,
        quantity: input.quantity,
      },
      select: {
        id: true,
        name: true,
        barcode: true,
        price: true,
        gstRate: true,
        quantity: true,
      },
    });

    revalidatePath('/products');
    revalidatePath('/billing');
    return { ok: true, product };
  } catch (err) {
    if (getPrismaErrorCode(err) === 'P2002') {
      return { ok: false, error: 'A product with this barcode already exists in your inventory.' };
    }
    console.error('Create product error:', err);
    return { ok: false, error: 'Failed to create product. Please try again.' };
  }
}

export async function updateProductAction(input: {
  id: number;
  name: string;
  barcode?: string | null;
  price: number;
  gstRate: number;
  quantity: number;
}): Promise<ProductActionResult> {
  const user = await requireAdmin();
  if (!user) return { ok: false, error: 'Unauthorized: Admin access required.' };

  const name = input.name.trim();
  const barcode = normalizeBarcode(input.barcode);
  const validationError = validateProductInput({
    name,
    price: input.price,
    gstRate: input.gstRate,
    quantity: input.quantity,
  });
  if (validationError) return { ok: false, error: validationError };

  try {
    const existing = await prisma.product.findFirst({
      where: { id: input.id, businessId: user.businessId },
      select: { id: true },
    });
    if (!existing) {
      return { ok: false, error: 'Product not found.' };
    }

    const product = await prisma.product.update({
      where: { id: existing.id },
      data: {
        name,
        barcode,
        price: input.price,
        gstRate: input.gstRate,
        quantity: input.quantity,
      },
      select: {
        id: true,
        name: true,
        barcode: true,
        price: true,
        gstRate: true,
        quantity: true,
      },
    });

    revalidatePath('/products');
    revalidatePath('/billing');
    return { ok: true, product };
  } catch (err) {
    if (getPrismaErrorCode(err) === 'P2002') {
      return { ok: false, error: 'Another product already uses this barcode.' };
    }
    console.error('Update product error:', err);
    return { ok: false, error: 'Failed to update product.' };
  }
}

export async function restockProductAction(
  productId: number,
  addQty: number
): Promise<ProductActionResult> {
  const user = await requireAdmin();
  if (!user) return { ok: false, error: 'Unauthorized: Admin access required.' };

  if (!Number.isInteger(addQty) || addQty === 0) {
    return { ok: false, error: 'Enter a non-zero whole number to adjust stock.' };
  }

  try {
    const existing = await prisma.product.findFirst({
      where: { id: productId, businessId: user.businessId },
      select: { id: true, quantity: true },
    });
    if (!existing) return { ok: false, error: 'Product not found.' };

    const nextQty = Math.max(0, existing.quantity + addQty);
    const product = await prisma.product.update({
      where: { id: existing.id },
      data: { quantity: nextQty },
      select: {
        id: true,
        name: true,
        barcode: true,
        price: true,
        gstRate: true,
        quantity: true,
      },
    });

    revalidatePath('/products');
    revalidatePath('/billing');
    return { ok: true, product };
  } catch (err) {
    console.error('Restock error:', err);
    return { ok: false, error: 'Failed to update stock quantity.' };
  }
}

export async function deleteProductAction(productId: number): Promise<DeleteActionResult> {
  const user = await requireAdmin();
  if (!user) return { ok: false, error: 'Unauthorized: Admin access required.' };

  try {
    const existing = await prisma.product.findFirst({
      where: { id: productId, businessId: user.businessId },
      select: { id: true },
    });
    if (!existing) return { ok: false, error: 'Product not found.' };

    await prisma.product.delete({ where: { id: existing.id } });

    revalidatePath('/products');
    revalidatePath('/billing');
    return { ok: true, deletedId: existing.id };
  } catch (err) {
    if (getPrismaErrorCode(err) === 'P2003') {
      return {
        ok: false,
        error: 'This product appears on past invoices and cannot be deleted. Set its stock to 0 instead.',
      };
    }
    console.error('Delete product error:', err);
    return { ok: false, error: 'Failed to delete product.' };
  }
}