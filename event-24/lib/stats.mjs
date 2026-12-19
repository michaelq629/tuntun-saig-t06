import { SCHEDULER_TICK_MS } from './reminders.mjs';
import { dateInputText } from './china-time.mjs';

const REMINDER_KINDS = ['confirm', 'waitlist', 'promoted', 't24', 't2', 'thanks', 'cancelled'];

function sumSeats(list) {
  return list.reduce((sum, item) => sum + item.partySize, 0);
}

function signupsByDay(registrations) {
  const days = {};
  for (const item of registrations) {
    const day = dateInputText(item.createdAt);
    days[day] = (days[day] ?? 0) + item.partySize;
  }
  return Object.entries(days).sort(([a], [b]) => a.localeCompare(b)).map(([day, seats]) => ({ day, seats }));
}

export function eventStats(event) {
  if (event.purgedAt && event.stats) return event.stats;
  const registrations = event.registrations;
  const byStatus = (status) => registrations.filter((item) => item.status === status);
  const confirmed = byStatus('confirmed');
  const checkedIn = confirmed.filter((item) => item.checkedInAt);
  const sentByKind = Object.fromEntries(REMINDER_KINDS.map((kind) => [kind, event.outbox.filter((item) => item.kind === kind).length]));
  const sent = event.outbox.length;
  const onTime = event.outbox.filter((item) => item.lateMs <= SCHEDULER_TICK_MS).length;
  return {
    parties: registrations.length,
    confirmedParties: confirmed.length,
    confirmedSeats: sumSeats(confirmed),
    waitlistParties: byStatus('waitlist').length,
    waitlistSeats: sumSeats(byStatus('waitlist')),
    peakWaitlist: event.peakWaitlist ?? 0,
    cancelledParties: byStatus('cancelled').length,
    promotedParties: registrations.filter((item) => item.promotedAt).length,
    checkedInParties: checkedIn.length,
    checkedInSeats: sumSeats(checkedIn),
    sentByKind,
    sent,
    onTime,
    skippedLate: event.reminders.filter((item) => item.status === 'skipped').length,
    signupsByDay: signupsByDay(registrations.filter((item) => item.status !== 'cancelled')),
  };
}
