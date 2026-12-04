import { Module } from '@nestjs/common';
import { CalendarController } from './calendar.controller';
import { CalendarService } from './calendar.service';
import { EventReminderService } from './event-reminder.service';

@Module({
  controllers: [CalendarController],
  providers: [CalendarService, EventReminderService],
  exports: [CalendarService, EventReminderService],
})
export class CalendarModule {}
