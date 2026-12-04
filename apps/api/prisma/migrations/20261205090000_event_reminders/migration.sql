-- CreateTable
CREATE TABLE "EventReminderDelivery" (
    "id" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "leadMinutes" INTEGER NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventReminderDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EventReminderDelivery_subscriptionId_eventId_leadMinutes_st_key" ON "EventReminderDelivery"("subscriptionId", "eventId", "leadMinutes", "startsAt");

-- CreateIndex
CREATE INDEX "EventReminderDelivery_sentAt_idx" ON "EventReminderDelivery"("sentAt");

-- AddForeignKey
ALTER TABLE "EventReminderDelivery" ADD CONSTRAINT "EventReminderDelivery_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "PushSubscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventReminderDelivery" ADD CONSTRAINT "EventReminderDelivery_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
