import { Injectable, Logger } from '@nestjs/common';
import { EventStatus } from '@prisma/client';
import * as webPush from 'web-push';
import { HOUSEHOLD } from '../config/household.config';
import { PrismaService } from '../prisma/prisma.service';
import { formatClock } from '../children/sleep/sleep-time';
import type { PushError } from '../children/sleep/sleep-reminder.model';
import { EVENT_REMINDER } from './event-reminder.config';
import { dueEventReminders, nextEventReminderAt } from './event-reminder-time';
import type { EventReminderMoment } from './event-reminder.model';

/**
 * Push-нагадування про події календаря за день і за годину. Викликається з того самого
 * dispatch, що й нагадування про сон, тож Worker будить сервер лише перед потрібним моментом.
 */
@Injectable()
export class EventReminderService {
  private readonly logger = new Logger(EventReminderService.name);

  constructor(private readonly prisma: PrismaService) {}

  async dispatch(now = new Date()): Promise<{ sent: number; nextReminderAt: string | null }> {
    const vapidDetails = vapidFromEnv();
    const subscriptions = await this.prisma.pushSubscription.findMany();
    if (!vapidDetails || !subscriptions.length) return { sent: 0, nextReminderAt: null };

    const householdIds = [...new Set(subscriptions.map((item) => item.householdId))];
    const events = await this.prisma.event.findMany({
      where: {
        householdId: { in: householdIds },
        status: EventStatus.OPEN,
        softDeletedAt: null,
        startsAt: { gt: now, lte: new Date(now.getTime() + EVENT_REMINDER.lookAheadMs) },
      },
      orderBy: { startsAt: 'asc' },
      take: EVENT_REMINDER.candidateLimit,
      select: { id: true, householdId: true, title: true, startsAt: true, household: { select: { timezone: true } } },
    });

    let sent = 0;
    for (const moment of dueEventReminders(events, now)) {
      const timeZone = events.find((event) => event.id === moment.event.id)?.household.timezone || HOUSEHOLD.defaultTimeZone;
      for (const device of subscriptions.filter((item) => item.householdId === moment.event.householdId)) {
        const claimed = await this.prisma.eventReminderDelivery.createMany({
          data: [{
            subscriptionId: device.id,
            eventId: moment.event.id,
            leadMinutes: moment.leadMinutes,
            startsAt: moment.event.startsAt,
          }],
          skipDuplicates: true,
        });
        if (!claimed.count) continue;
        try {
          await webPush.sendNotification(
            { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
            payload(moment, timeZone),
            { vapidDetails, TTL: EVENT_REMINDER.pushTtlSeconds, urgency: 'normal', timeout: EVENT_REMINDER.pushTimeoutMs },
          );
          sent += 1;
        } catch (error) {
          const status = (error as PushError).statusCode;
          if (status === 404 || status === 410) {
            await this.prisma.pushSubscription.deleteMany({ where: { id: device.id } });
          } else {
            // Тимчасова помилка: знімаємо позначку, щоб наступний виклик спробував знову.
            await this.prisma.eventReminderDelivery.deleteMany({
              where: { subscriptionId: device.id, eventId: moment.event.id, leadMinutes: moment.leadMinutes },
            });
            this.logger.warn(`Event push failed with status ${status ?? 'unknown'}`);
          }
        }
      }
    }

    await this.prisma.eventReminderDelivery
      .deleteMany({ where: { sentAt: { lt: new Date(now.getTime() - EVENT_REMINDER.deliveryRetentionMs) } } })
      .catch(() => undefined);
    return { sent, nextReminderAt: nextEventReminderAt(events, now)?.toISOString() ?? null };
  }
}

function payload(moment: EventReminderMoment, timeZone: string): string {
  const time = formatClock(moment.event.startsAt, timeZone);
  const isDayBefore = moment.leadMinutes >= 24 * 60;
  return JSON.stringify({
    notification: {
      title: `${isDayBefore ? EVENT_REMINDER.copy.dayTitle : EVENT_REMINDER.copy.hourTitle}: ${moment.event.title}`,
      body: isDayBefore ? `Завтра о ${time}.` : `Початок о ${time}.`,
      icon: '/icons/icon-192.png',
      tag: `event-${moment.event.id}-${moment.leadMinutes}`,
      data: {
        onActionClick: {
          default: { operation: 'navigateLastFocusedOrOpen', url: EVENT_REMINDER.publicPath },
        },
      },
    },
  });
}

function vapidFromEnv() {
  const subject = process.env.VAPID_SUBJECT;
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  return subject && publicKey && privateKey ? { subject, publicKey, privateKey } : null;
}
