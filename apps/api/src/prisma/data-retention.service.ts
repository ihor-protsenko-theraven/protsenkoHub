import { Injectable, Logger } from '@nestjs/common';
import { DATA_RETENTION } from './data-retention.config';
import { PrismaService } from './prisma.service';

/**
 * Прибирає записи, які більше нічого не дають, щоб база Neon не росла.
 * Виклик іде разом із наявним запитом Worker'а, тому не будить сервер окремо.
 */
@Injectable()
export class DataRetentionService {
  private readonly logger = new Logger(DataRetentionService.name);
  private lastRunAt = 0;

  constructor(private readonly prisma: PrismaService) {}

  async pruneIfDue(now = new Date()): Promise<void> {
    if (now.getTime() - this.lastRunAt < DATA_RETENTION.minIntervalMs) return;
    this.lastRunAt = now.getTime();
    const sessionCutoff = new Date(
      now.getTime() - DATA_RETENTION.mobileSessionGraceMs,
    );
    const invitationCutoff = new Date(
      now.getTime() - DATA_RETENTION.invitationGraceMs,
    );
    try {
      await this.prisma.mobileSession.deleteMany({
        where: {
          OR: [
            { expiresAt: { lt: sessionCutoff } },
            { revokedAt: { lt: sessionCutoff } },
          ],
        },
      });
      await this.prisma.householdInvitation.deleteMany({
        where: {
          OR: [
            { expiresAt: { lt: invitationCutoff } },
            { acceptedAt: { lt: invitationCutoff } },
            { revokedAt: { lt: invitationCutoff } },
          ],
        },
      });
    } catch {
      this.logger.warn(
        'Data retention cleanup failed; it will retry on the next run.',
      );
      this.lastRunAt = 0;
    }
  }
}
