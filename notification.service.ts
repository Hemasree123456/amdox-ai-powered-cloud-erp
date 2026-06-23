import { prisma } from '../../config/prisma';
import { NotificationChannel } from '@prisma/client';

interface QueueNotificationParams {
  tenantId: string;
  userId?: string;
  channel: NotificationChannel;
  eventType: string;
  payload: Record<string, unknown>;
}

/**
 * Simplified notification dispatch. In production this would push
 * onto a BullMQ queue consumed by dedicated workers (email via SES,
 * SMS via Twilio, webhook via signed HMAC POST). Here we simulate
 * the async dispatch with immediate "delivery" and the same retry
 * bookkeeping shape, so the data model and API are real even though
 * the transport is mocked.
 */
export async function queueNotification(params: QueueNotificationParams) {
  const notification = await prisma.notification.create({
    data: {
      tenantId: params.tenantId,
      userId: params.userId,
      channel: params.channel,
      eventType: params.eventType,
      payload: params.payload,
      status: 'PENDING',
    },
  });

  // Simulate dispatch attempt
  try {
    await simulateDelivery(notification.channel, params.payload);
    return prisma.notification.update({
      where: { id: notification.id },
      data: { status: 'SENT', sentAt: new Date() },
    });
  } catch {
    return retryNotification(notification.id);
  }
}

async function simulateDelivery(channel: NotificationChannel, payload: Record<string, unknown>) {
  // Placeholder for real SES/Twilio/webhook integration.
  console.log(`[notification] Dispatching via ${channel}:`, JSON.stringify(payload));
  return true;
}

export async function retryNotification(notificationId: string, attempt = 1): Promise<unknown> {
  const MAX_RETRIES = 3;
  if (attempt > MAX_RETRIES) {
    return prisma.notification.update({
      where: { id: notificationId },
      data: { status: 'FAILED', retries: attempt },
    });
  }

  const notification = await prisma.notification.findUnique({ where: { id: notificationId } });
  if (!notification) return null;

  try {
    await simulateDelivery(notification.channel, notification.payload as Record<string, unknown>);
    return prisma.notification.update({
      where: { id: notificationId },
      data: { status: 'SENT', sentAt: new Date(), retries: attempt },
    });
  } catch {
    return retryNotification(notificationId, attempt + 1);
  }
}
