// app/api/assets/signature/route.ts
import { NextResponse } from 'next/server';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
// import { getSession } from '@/lib/auth'; // <-- replace with your auth helper

const r2 = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID!,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
  },
});

export async function GET() {
  // 1. Verify the user is logged in before serving the Director signature
  // const session = await getSession();
  // if (!session) {
  //   return new NextResponse('Unauthorized', { status: 401 });
  // }

  try {
    const command = new GetObjectCommand({
      Bucket: process.env.R2_PRIVATE_BUCKET!,
      Key: 'invoice-signatures/lyss-signature.png',
    });

    const response = await r2.send(command);
    const bodyBytes = await response.Body?.transformToByteArray();

    if (!bodyBytes) {
      return new NextResponse('Signature not found', { status: 404 });
    }

    return new NextResponse(Buffer.from(bodyBytes), {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('Failed to fetch signature from R2:', error);
    return new NextResponse('Error loading signature', { status: 500 });
  }
}
