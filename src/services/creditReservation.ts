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
//
// Reservations are SCOPED. A daily provider cap and a per-campaign budget are
// different ceilings that a single spend can be subject to at once, so they
// count separately: scope DAILY keys on the usage date, scope CAMPAIGN on the
// campaign id.

import { prisma } from "@/lib/prisma";
import type { ConnectorTool } from "@/lib/constants";

/** Local calendar date. Daily caps are a business-day concept, not UTC. */
export function usageDateFor(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export type ReservationScope = "DAILY" | "CAMPAIGN";

export type ReservationResult =
  | { ok: true; reservationId: string; slot: number; remaining: number; reused: boolean }
  | { ok: false; error: string; used: number; limit: number };

/** Prisma's unique-constraint violation. */
function isUniqueViolation(e: unknown): boolean {
  return typeof e === "object" && e !== null && "code" in e && (e as { code: string }).code === "P2002";
}

export interface ReserveParams {
  tool: ConnectorTool;
  action?: string;
  limit: number;
  subjectId?: string | null;
  scope?: ReservationScope;
  /** Defaults to the usage date for DAILY. Required for CAMPAIGN. */
  scopeKey?: string;
  /** Units this call expects to consume. Settled against the real figure. */
  estimatedUnits?: number;
  campaignId?: string | null;
  runId?: string | null;
  /**
   * Makes the reservation repeatable. A retry presenting the same key gets the
   * ORIGINAL reservation back rather than a second slot — which is what stops a
   * re-run of a failed scheduler tick from spending the budget twice.
   */
  idempotencyKey?: string | null;
  now?: Date;
}

/**
 * Reserve capacity BEFORE the external call runs.
 *
 * Concurrency is handled by racing for a slot number under a unique constraint:
 * two requests that both compute slot N will both try to insert it, and exactly
 * one wins. The loser retries with the next slot until it either wins one or
 * hits the cap. This needs no transaction isolation guarantees beyond the unique
 * index, so it behaves the same on SQLite and PostgreSQL.
 */
export async function reserveCredit(params: ReserveParams): Promise<ReservationResult> {
  const action = params.action ?? "default";
  const usageDate = usageDateFor(params.now);
  const scope: ReservationScope = params.scope ?? "DAILY";
  const scopeKey = params.scopeKey ?? (scope === "DAILY" ? usageDate : "");
  const estimatedUnits = Math.max(1, params.estimatedUnits ?? 1);

  if (scope === "CAMPAIGN" && !scopeKey) {
    return { ok: false, error: "A campaign-scoped reservation needs a campaign id.", used: 0, limit: params.limit };
  }

  // An idempotent retry must not consume a second slot. Checked before the cap:
  // a retry of an already-reserved call is not new spend, so a full budget must
  // not refuse work that was already paid for.
  if (params.idempotencyKey) {
    const existing = await prisma.creditReservation.findUnique({ where: { idempotencyKey: params.idempotencyKey } });
    if (existing) {
      return { ok: true, reservationId: existing.id, slot: existing.slot, remaining: Math.max(0, params.limit - existing.slot - 1), reused: true };
    }
  }

  if (params.limit <= 0) {
    return { ok: false, error: `${params.tool} ${scope.toLowerCase()} limit is 0.`, used: 0, limit: params.limit };
  }

  const scopeWhere = { tool: params.tool, action, scope, scopeKey };
  // What the cap counts: committed spend. A RELEASED row is a call that failed
  // and gave its budget back, so it must not count against the limit.
  const committedWhere = { ...scopeWhere, status: { in: ["RESERVED", "CONSUMED"] } };

  // Bounded retries: at most one attempt per slot up to the cap, plus a little
  // headroom for contention. Without a bound, heavy contention could spin.
  const maxAttempts = params.limit + 5;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    // Two different counts, and conflating them was a real bug. The slot number
    // must be monotonic over EVERY row ever written in this scope, because a
    // released row still occupies its slot under the unique constraint. Deriving
    // the slot from the committed count instead meant that after one failed
    // call released slot 0, the next reservation computed slot 0 again, collided
    // with the released row, and retried the same number until it gave up with
    // "could not reserve under contention" — while the budget was almost
    // entirely unspent. Firecrawl surfaced it immediately: page scrapes fail
    // often, so the second scrape of every run was refused.
    const [committed, everWritten] = await Promise.all([
      prisma.creditReservation.count({ where: committedWhere }),
      prisma.creditReservation.count({ where: scopeWhere }),
    ]);
    if (committed >= params.limit) {
      return { ok: false, error: `${params.tool} ${scope.toLowerCase()} limit reached (${committed}/${params.limit}).`, used: committed, limit: params.limit };
    }

    // `+ attempt` so a genuine collision advances instead of retrying the same
    // number, which is what makes the bounded loop terminate usefully.
    const slot = everWritten + attempt;
    try {
      const reservation = await prisma.creditReservation.create({
        data: {
          tool: params.tool,
          action,
          usageDate,
          scope,
          scopeKey,
          slot,
          subjectId: params.subjectId ?? null,
          estimatedUnits,
          campaignId: params.campaignId ?? null,
          runId: params.runId ?? null,
          idempotencyKey: params.idempotencyKey ?? null,
        },
      });
      return { ok: true, reservationId: reservation.id, slot, remaining: params.limit - committed - 1, reused: false };
    } catch (e) {
      // Someone else took this slot, or won the race on the idempotency key.
      if (!isUniqueViolation(e)) throw e;
      if (params.idempotencyKey) {
        const winner = await prisma.creditReservation.findUnique({ where: { idempotencyKey: params.idempotencyKey } });
        if (winner) {
          return { ok: true, reservationId: winner.id, slot: winner.slot, remaining: Math.max(0, params.limit - winner.slot - 1), reused: true };
        }
      }
      continue;
    }
  }

  const committed = await prisma.creditReservation.count({ where: committedWhere });
  return { ok: false, error: `Could not reserve a ${params.tool} credit under contention.`, used: committed, limit: params.limit };
}

/** Mark a reservation as actually spent, recording what it really cost. */
export async function consumeReservation(reservationId: string, actualUnits?: number): Promise<void> {
  await prisma.creditReservation.update({
    where: { id: reservationId },
    data: { status: "CONSUMED", settledAt: new Date(), actualUnits: actualUnits ?? undefined },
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
    data: { status: "RELEASED", settledAt: new Date(), actualUnits: 0 },
  });
}

/** Run `fn` holding a reservation, releasing it if the call fails. */
export async function withCredit<T>(
  params: ReserveParams,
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

/** Units currently committed against a cap — reserved plus already consumed. */
export async function reservationUsage(tool: ConnectorTool, opts?: { scope?: ReservationScope; scopeKey?: string; now?: Date }): Promise<number> {
  const scope = opts?.scope ?? "DAILY";
  return prisma.creditReservation.count({
    where: {
      tool,
      scope,
      scopeKey: opts?.scopeKey ?? (scope === "DAILY" ? usageDateFor(opts?.now) : undefined),
      status: { in: ["RESERVED", "CONSUMED"] },
    },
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
