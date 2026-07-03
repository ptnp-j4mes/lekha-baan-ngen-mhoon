import { runReminder, markOverdue, retryFailed } from "./routes/jobs";
import { purgeExpiredSlips } from "./services/retention";
import { prisma } from "./lib/prisma";
import { logger } from "./lib/logger";

// In-process scheduler. Reminder sends are idempotent (guarded by *_sent_at columns),
// mark-overdue and retry are idempotent too — so over-running a tick is harmless.
// Each org picks its own reminder/deadline hour; only matching orgs fire this tick.
// ponytail: naive hour-match on a 15-min interval; swap for croner if you need exact-minute firing.
const bangkokHour = () =>
  Number(new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Bangkok", hour12: false }).slice(0, 2));

// Leader lease so only one instance runs the tick when scaled out. A tick atomically claims
// the lease row for slightly less than the tick interval; a crashed leader's lease just expires.
const LEASE_ID = "scheduler_tick";
const LEASE_MS = 14 * 60_000; // < 15-min tick so the leader can always renew its own lease

async function claimLease(): Promise<boolean> {
  const now = new Date();
  const leaseUntil = new Date(now.getTime() + LEASE_MS);
  const claimed = await prisma.jobLock.updateMany({
    where: { id: LEASE_ID, leaseUntil: { lt: now } },
    data: { leaseUntil },
  });
  if (claimed.count > 0) return true;
  try {
    await prisma.jobLock.create({ data: { id: LEASE_ID, leaseUntil } });
    return true;
  } catch {
    return false; // row exists with a live lease -> another instance is the leader
  }
}

async function tick() {
  try {
    if (!(await claimLease())) {
      logger.info("scheduler tick skipped: another instance holds the lease");
      return;
    }
    const h = bangkokHour();
    await markOverdue();
    await runReminder("morningSentAt", "daily_reminder", { hour: h, hourField: "reminderHour" });
    await runReminder("beforeDeadlineSentAt", "before_deadline_reminder", { hour: h, hourField: "deadlineHour" });
    await retryFailed();
    await purgeExpiredSlips();
  } catch (e) {
    logger.error({ err: e }, "scheduler tick failed");
  }
}

export function startScheduler() {
  tick(); // boot tick: mark overdue + retry immediately
  setInterval(tick, 15 * 60_000);
  logger.info("scheduler started (15-min tick; per-org reminder/deadline hours, Asia/Bangkok)");
}
