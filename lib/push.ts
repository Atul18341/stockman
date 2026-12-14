import * as webpush from 'web-push';
import { prisma } from '@/lib/prisma';

let vapidConfigured = false;

function ensureVapid() {
  if (vapidConfigured) return true;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || 'mailto:admin@stockman.app';

  if (!publicKey || !privateKey) return false;
  webpush.setVapidDetails(subject, publicKey, privateKey);
  vapidConfigured = true;
  return true;
}

export type StockmanPushPayload = {
  title: string;
  body: string;
  url?: string;
  tag?: string;
};

export async function sendBusinessPush(
  businessId: number,
  payload: StockmanPushPayload,
  options?: { adminOnly?: boolean }
) {
  if (!ensureVapid()) return { sent: 0 };

  const subscriptions = await prisma.pushSubscription.findMany({
    where: {
      businessId,
      ...(options?.adminOnly ? { user: { role: 'admin' } } : {}),
    },
  });

  let sent = 0;

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          JSON.stringify(payload)
        );
        sent += 1;
      } catch (err: unknown) {
        const statusCode = (err as { statusCode?: number })?.statusCode;
        // Remove expired or unsubscribed browser endpoints
        if (statusCode === 404 || statusCode === 410) {
          await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => {});
        }
      }
    })
  );

  return { sent };
}