import "server-only";
import { cache } from "react";
import type postgres from "postgres";
import { db } from "../db";
import type { EventState } from "../event";

export const DRAWN_STATES: readonly EventState[] = ["generated", "locked"];

/** Unlocked read of the event state, live generation and banner for read-only paths; one query per request. */
export const peekEvent = cache(async (): Promise<{ state: EventState; generationId: string | null; announcement: string }> => {
  const [row] = await db()<{ state: EventState; generation_id: string | null; announcement: string }[]>`
    SELECT s.state, s.announcement, g.id AS generation_id
    FROM event_settings s LEFT JOIN generations g ON g.status = 'active'`;
  return { state: row.state, generationId: row.generation_id, announcement: row.announcement };
});

/** Current state plus the live generation, holding a share lock on the settings row. */
export async function lockedEventState(tx: postgres.TransactionSql): Promise<{ state: EventState; generationId: string | null }> {
  const [row] = await tx<{ state: EventState; generation_id: string | null }[]>`
    SELECT s.state, g.id AS generation_id
    FROM event_settings s LEFT JOIN generations g ON g.status = 'active'
    FOR SHARE OF s`;
  return { state: row.state, generationId: row.generation_id };
}
