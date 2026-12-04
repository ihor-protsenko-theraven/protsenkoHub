import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Post,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { CurrentUser } from '../../common/current-user.decorator';
import type { AuthUser } from '../../common/types';
import {
  PushEndpointDto,
  PushSubscriptionDto,
} from './dto/push-subscription.dto';
import { EventReminderService } from '../../calendar/event-reminder.service';
import { DataRetentionService } from '../../prisma/data-retention.service';
import { SleepReminderService } from './sleep-reminder.service';
import { isSleepReminderSchedulerLinked } from './sleep-reminder-time';

@Controller('sleep-reminders')
export class SleepReminderController {
  constructor(
    private readonly reminders: SleepReminderService,
    private readonly retention: DataRetentionService,
    private readonly events: EventReminderService,
  ) {}

  @Get('config')
  @UseGuards(JwtAuthGuard)
  configuration() {
    return this.reminders.configuration();
  }

  @Post('subscribe')
  @UseGuards(JwtAuthGuard)
  subscribe(@CurrentUser() user: AuthUser, @Body() dto: PushSubscriptionDto) {
    return this.reminders.subscribe(user, dto);
  }

  @Post('unsubscribe')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  unsubscribe(@CurrentUser() user: AuthUser, @Body() dto: PushEndpointDto) {
    return this.reminders.unsubscribe(user, dto.endpoint);
  }

  @Get('dispatch')
  @Header('Cache-Control', 'no-store')
  async dispatch(@Headers('authorization') authorization?: string) {
    const secret = process.env.CRON_SECRET;
    const actual = authorization ?? '';
    const expected = secret ? `Bearer ${secret}` : '';
    if (
      !secret ||
      actual.length !== expected.length ||
      !timingSafeEqual(Buffer.from(actual), Buffer.from(expected))
    ) {
      throw new UnauthorizedException();
    }
    const sleep = await this.reminders.dispatch();
    // Подія не має зламати нагадування про сон: її помилка лише пишеться в лог.
    const events = await this.events.dispatch().catch(() => ({ sent: 0, nextReminderAt: null }));
    await this.retention.pruneIfDue();
    // Worker прокидається до найближчого нагадування — про сон чи про подію.
    const nextReminderAt = [sleep.nextReminderAt, events.nextReminderAt]
      .filter((value): value is string => value !== null)
      .sort()[0] ?? null;
    return {
      sent: sleep.sent + events.sent,
      nextReminderAt,
      // Worker рідше перевіряє розклад, коли API сам повідомляє про зміни.
      schedulerLinked: isSleepReminderSchedulerLinked(),
    };
  }
}
