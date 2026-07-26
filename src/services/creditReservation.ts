// Atomic credit reservation and scheduler locking.
//
// Both fix the same class of bug: check-then-act. `checkDailyLimit` counted
// today's usage and returned "allowed", but nothing was recorded until the
// external call finished — so two concurrent requests read the same count and
// both proceeded. A cap of 5 could spend 6, 7 or more depending on timing. The
// scheduler had the identical shape: `lastRunAt` is written when a run
// FINISHES, so two overlapping cron ticks both saw a campaign as due.
//
// The fix in both cases is to make the decision itself a write, guarded by a
// unique constraint, so the database serialises concurrent attempts.

import { prisma } from "@/lib/prisma";
import type { ConnectorTool } from "@/lib/constants";

/** Local calendar date. Daily caps are a business-day concept, not UTC. */
export function usageDateFor(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export type ReservationResult =
  | { ok: true; reservationId: string; slot: number; remaining: number }
  | { ok: false; error: string; used: number; limit: number };

/** Prisma's unique-constraint violation. */
function isUniqueViolation(e: unknown): boolean {
  return typeof e === "object" && e !== null && "code" in e && (e as { code: string }).code === "P2002";
}

/**
 * Reserve one unit of a daily credit budget BEFORE the external call runs.
 *
 * Concurrency is handled by racing for a slot number under a unique constraint:
 * two requests that both compute slot N will both try to insert it, and exactly
 * one wins. The loser retries with the next slot until it either wins one or
 * hits the cap. This needs no transaction isolation guarantees beyond the unique
 * index, so it behaves the same on SQLite and PostgreSQL.
 */
export async function reserveCredit(params: {
  tool: ConnectorTool;
  action?: string;
  limit: number;
  subjectId?: string | null;
  now?: Date;
}): Promise<ReservationResult> {
  const action = params.action ?? "default";
  const usageDate = usageDateFor(params.now);

  if (params.limit <= 0) {
    return { ok: false, error: `${params.tool} daily limit is 0.`, used: 0, limit: params.limit };
  }

  // Bounded retries: at most one attempt per slot up to the cap, plus a little
  // headroom for contention. Without a bound, heavy contention could spin.
  const maxAttempts = params.limit + 5;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const used = await prisma.creditReservation.count({
      where: { tool: params.tool, action, usageDate, status: { in: ["RESERVED", "CONSUMED"] } },
    });
    if (used >= params.limit) {
      return { ok: false, error: `${params.tool} daily limit reached (${used}/${params.limit}).`, used, limit: params.limit };
    }

    const slot = used;
    try {
      const reservation = await prisma.creditReservation.create({
        data: { tool: params.tool, action, usageDate, slot, subjectId: params.subjectId ?? null },
      });
      return { ok: true, reservationId: reservation.id, slot, remaining: params.limit - used - 1 };
    } catch (e) {
      // Someone else took this slot. Recount and try the next one.
      if (isUniqueViolation(e)) continue;
      throw e;
    }
  }

  const used = await prisma.creditReservation.count({
    where: { tool: params.tool, action, usageDate, status: { in: ["RESERVED", "CONSUMED"] } },
  });
  return { ok: false, error: `Could not reserve a ${params.tool} credit under contention.`, used, limit: params.limit };
}

/** Mark a reservation as actually spent. */
export async function consumeReservation(reservationId: string): Promise<void> {
  await prisma.creditReservation.update({
    where: { id: reservationId },
    data: { status: "CONSUMED", settledAt: new Date() },
  });
}

/**
 * Return an unspent reservation to the pool.
 *
 * Called when the external request fails, so a network error does not burn a
 * day's budget. Released rows are excluded from the count but kept for audit.
 */
export async function releaseReservation(reservationId: string): Promise<void> {
  await prisma.creditReservation.update({
    where: { id: reservationId },
    data: { status: "RELEASED", settledAt: new Date() },
  });
}

/** Run `fn` holding a reservation, releasing it if the call fails. */
export async function withCredit<T>(
  params: { tool: ConnectorTool; action?: string; limit: number; subjectId?: string | null },
  fn: () => Promise<{ ok: boolean } & T>
): Promise<({ ok: false; error: string } & Partial<T>) | ({ ok: boolean } & T)> {
  const reservation = await reserveCredit(params);
  if (!reservation.ok) return { ok: false, error: reservation.error } as { ok: false; error: string } & Partial<T>;

  try {
    const result = await fn();
    if (result.ok) await consumeReservation(reservation.reservationId);
    else await releaseReservation(reservation.reservationId);
    return result;
  } catch (e) {
    await releaseReservation(reservation.reservationId);
    throw e;
  }
}

export async function reservationUsage(tool: ConnectorTool, action = "default", now = new Date()): Promise<number> {
  return prisma.creditReservation.count({
    where: { tool, action, usageDate: usageDateFor(now), status: { in: ["RESERVED", "CONSUMED"] } },
  });
}

// ------------------------------------------------------------------ locks

export const DEFAULT_LOCK_TTL_SECONDS = 15 * 60;

/**
 * Acquire a named advisory lock.
 *
 * The lock row's primary key is the lock name, so a second acquirer collides and
 * is refused. An expired lock is stolen rather than respected, because a process
 * that crashed mid-run must not wedge the scheduler permanently.
 */
export async function acquireLock(
  name: string,
  holder: string,
  ttlSeconds = DEFAULT_LOCK_TTL_SECONDS,
  now = new Date()
): Promise<{ ok: true } | { ok: false; heldBy: string; expiresAt: Date }> {
  const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);

  try {
    await prisma.schedulerLock.create({ data: { name, holder, acquiredAt: now, expiresAt } });
    return { ok: true };
  } catch (e) {
    if (!isUniqueViolation(e)) throw e;
  }

  // Someone holds it. Steal only if their lease has genuinely expired — the
  // updateMany's where-clause makes that check-and-take a single atomic write,
  // so two processes cannot both steal the same expired lock.
  const stolen = await prisma.schedulerLock.updateMany({
    where: { name, expiresAt: { lt: now } },
    data: { holder, acquiredAt: now, expiresAt },
  });
  if (stolen.count > 0) return { ok: true };

  const current = await prisma.schedulerLock.findUnique({ where: { name } });
  return { ok: false, heldBy: current?.holder ?? "unknown", expiresAt: current?.expiresAt ?? now };
}

export async function releaseLock(name: string, holder: string): Promise<void> {
  // Scoped to the holder so a process that lost its lease to a steal cannot
  // release the new holder's lock on its way out.
  await prisma.schedulerLock.deleteMany({ where: { name, holder } });
}

/** Run `fn` under a named lock; returns null if the lock was unavailable. */
export async function withLock<T>(
  name: string,
  holder: string,
  fn: () => Promise<T>,
  ttlSeconds = DEFAULT_LOCK_TTL_SECONDS
): Promise<T | null> {
  const lock = await acquireLock(name, holder, ttlSeconds);
  if (!lock.ok) return null;
  try {
    return await fn();
  } finally {
    await releaseLock(name, holder);
  }
}
