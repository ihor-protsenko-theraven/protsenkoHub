export interface EventReminderCandidate {
  id: string;
  householdId: string;
  title: string;
  startsAt: Date;
}

export interface EventReminderMoment {
  event: EventReminderCandidate;
  leadMinutes: number;
}
