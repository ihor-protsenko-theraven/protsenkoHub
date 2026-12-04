import { vi } from 'vitest';
import * as webPush from 'web-push';
import { EventReminderService } from './event-reminder.service';

vi.mock('web-push', () => ({ sendNotification: vi.fn().mockResolvedValue({ statusCode: 201 }) }));

describe('EventReminderService', () => {
  const env = { ...process.env };
  beforeEach(() => {
    process.env.VAPID_SUBJECT = 'mailto:admin@example.com';
    process.env.VAPID_PUBLIC_KEY = 'public';
    process.env.VAPID_PRIVATE_KEY = 'private';
    vi.clearAllMocks();
  });
  afterAll(() => { process.env = env; });

  function setup(claimed: number[]) {
    const createMany = vi.fn();
    for (const count of claimed) createMany.mockResolvedValueOnce({ count });
    const prisma = {
      pushSubscription: {
        findMany: vi.fn().mockResolvedValue([{ id: 'phone', householdId: 'h1', endpoint: 'https://fcm.googleapis.com/x', p256dh: 'k', auth: 'a' }]),
        deleteMany: vi.fn(),
      },
      event: {
        findMany: vi.fn().mockResolvedValue([{
          id: 'e1', householdId: 'h1', title: 'Педіатр', startsAt: new Date('2026-12-10T09:00:00.000Z'),
          household: { timezone: 'Europe/Kyiv' },
        }]),
      },
      eventReminderDelivery: { createMany, deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
    };
    return new EventReminderService(prisma as never);
  }

  it('sends the hour-before reminder once per device and schedules nothing after it', async () => {
    const now = new Date('2026-12-10T08:01:00.000Z');
    const service = setup([1, 0]);
    expect(await service.dispatch(now)).toEqual({ sent: 1, nextReminderAt: null });
    const [, body] = vi.mocked(webPush.sendNotification).mock.calls[0];
    expect(JSON.parse(body as string).notification.title).toBe('Через годину: Педіатр');
    expect(JSON.parse(body as string).notification.body).toBe('Початок о 11:00.');
    expect(await service.dispatch(now)).toEqual({ sent: 0, nextReminderAt: null });
    expect(webPush.sendNotification).toHaveBeenCalledTimes(1);
  });

  it('tells the worker when the next reminder is due', async () => {
    const service = setup([]);
    expect(await service.dispatch(new Date('2026-12-08T12:00:00.000Z')))
      .toEqual({ sent: 0, nextReminderAt: '2026-12-09T09:00:00.000Z' });
  });
});
