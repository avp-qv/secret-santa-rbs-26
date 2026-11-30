import "server-only";
import { unstable_rethrow } from "next/navigation";
import { logUnexpected, UserError } from "./errors";

/**
 * `values` echoes back what the user typed when an action fails. React resets
 * a form after its action runs, so forms use these as default values to avoid
 * wiping the user's input on a validation error. Never include passwords.
 */
export type ActionState = { error?: string; success?: string; values?: Record<string, string> };

export type KeepFields = { form: FormData; fields: string[] };

/**
 * Runs a server action body and turns failures into a displayable state:
 * UserError messages are shown as-is, anything else becomes a generic message
 * with a reference id (and is logged without details). Next.js control-flow
 * errors such as redirect() pass through.
 */
export async function runAction<T extends ActionState>(
  where: string,
  body: () => Promise<T | void>,
  keep?: KeepFields,
): Promise<T | ActionState> {
  try {
    return (await body()) ?? {};
  } catch (err) {
    unstable_rethrow(err);
    const values = keep ? keptValues(keep) : undefined;
    if (err instanceof UserError) return { error: err.message, values };
    const ref = logUnexpected(where, err);
    return { error: `Something went wrong. Please try again (ref ${ref}).`, values };
  }
}

function keptValues({ form, fields }: KeepFields): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of fields) {
    const v = form.get(f);
    if (typeof v === "string") out[f] = v.slice(0, 20_000);
  }
  return out;
}
