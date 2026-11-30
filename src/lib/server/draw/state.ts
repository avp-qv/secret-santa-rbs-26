import "server-only";
import type postgres from "postgres";
import type { EventState } from "../event";

export const DRAWN_STATES: readonly EventState[] = ["generated", "locked"];

/** Current state plus the live generation, holding a share lock on the settings row. */
export async function lockedEventState(tx: postgres.TransactionSql): Promise<{ state: EventState; generationId: string | null }> {
  const [row] = await tx<{ state: EventState; generation_id: string | null }[]>`
    SELECT s.state, g.id AS generation_id
    FROM event_settings s LEFT JOIN generations g ON g.status = 'active'
    FOR SHARE OF s`;
  return { state: row.state, generationId: row.generation_id };
}
