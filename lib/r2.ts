import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import crypto from 'crypto';

const ALLOWED_IMAGE_TYPES = new Map<string, string>([
  ['image/png', 'png'],
  ['image/jpeg', 'jpg'],
  ['image/webp', 'webp'],
]);

const MAX_FILE_SIZE_BYTES = 1 * 1024 * 1024; // 2 MB

function getR2Config() {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucketName = process.env.R2_BUCKET_NAME;
  const publicUrl = process.env.R2_PUBLIC_URL?.replace(/\/+$/, '');

  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName || !publicUrl) {
    throw new Error('Missing Cloudflare R2 environment variables.');
  }

  return { accountId, accessKeyId, secretAccessKey, bucketName, publicUrl };
}

function createR2Client() {
  const { accountId, accessKeyId, secretAccessKey } = getR2Config();
  return new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });
}

export async function uploadImageToR2(
  file: File,
  folder: 'logos' | 'signatures',
  businessId: number
): Promise<string> {
  const ext = ALLOWED_IMAGE_TYPES.get(file.type);
  if (!ext) {
    throw new Error('Only PNG, JPG, and WebP images are supported.');
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error('Image must be 1 MB or smaller.');
  }

  const { bucketName, publicUrl } = getR2Config();
  const client = createR2Client();

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const key = `businesses/${businessId}/${folder}/${Date.now()}-${crypto.randomUUID()}.${ext}`;

  await client.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      Body: buffer,
      ContentType: file.type,
      CacheControl: 'public, max-age=31536000, immutable',
    })
  );

  return `${publicUrl}/${key}`;
}

export async function deleteImageFromR2(fileUrl?: string | null): Promise<void> {
  if (!fileUrl) return;
  const publicUrl = process.env.R2_PUBLIC_URL?.replace(/\/+$/, '');
  if (!publicUrl || !fileUrl.startsWith(`${publicUrl}/`)) return;

  try {
    const { bucketName } = getR2Config();
    const client = createR2Client();
    const key = fileUrl.slice(publicUrl.length + 1);

    await client.send(
      new DeleteObjectCommand({
        Bucket: bucketName,
        Key: key,
      })
    );
  } catch (err) {
    // Non-fatal: log and continue so settings update never fails on cleanup
    console.warn('Failed to delete previous R2 asset:', err);
  }
}