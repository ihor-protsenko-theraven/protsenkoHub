import { vi } from 'vitest';
import { DataRetentionService } from './data-retention.service';

describe('DataRetentionService', () => {
  function setup() {
    const prisma = {
      mobileSession: { deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
      householdInvitation: {
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
    };
    return { prisma, service: new DataRetentionService(prisma as never) };
  }

  it('removes only records past the 30-day grace period', async () => {
    const { prisma, service } = setup();
    const now = new Date('2026-12-02T12:00:00.000Z');
    await service.pruneIfDue(now);
    const cutoff = new Date('2026-11-02T12:00:00.000Z');
    expect(prisma.mobileSession.deleteMany).toHaveBeenCalledWith({
      where: {
        OR: [{ expiresAt: { lt: cutoff } }, { revokedAt: { lt: cutoff } }],
      },
    });
    expect(prisma.householdInvitation.deleteMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { expiresAt: { lt: cutoff } },
          { acceptedAt: { lt: cutoff } },
          { revokedAt: { lt: cutoff } },
        ],
      },
    });
  });

  it('runs at most once a day and retries after a failure', async () => {
    const { prisma, service } = setup();
    const start = new Date('2026-12-02T12:00:00.000Z');
    prisma.mobileSession.deleteMany.mockRejectedValueOnce(new Error('offline'));
    await service.pruneIfDue(start);
    await service.pruneIfDue(new Date(start.getTime() + 60_000));
    await service.pruneIfDue(new Date(start.getTime() + 2 * 60_000));
    expect(prisma.mobileSession.deleteMany).toHaveBeenCalledTimes(2);
  });
});
