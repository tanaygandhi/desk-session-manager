/**
 * Staff-facing wording for database errors from Settings / onboarding writes.
 *
 * These used to reach the screen raw: adding a second "PS5 1" said
 * "duplicate key value violates unique constraint ..." (QA 2026-09-29).
 */

type DbError = { code?: string; message?: string } | null | undefined;

export function friendlyWriteError(err: unknown, what: { thing: string; name?: string }): Error {
  const e = (err ?? {}) as NonNullable<DbError>;
  const code = String(e.code ?? "");
  const raw = String(e.message ?? err ?? "");
  const named = what.name ? ` named “${what.name}”` : "";

  if (code === "23505" || /duplicate key|already exists/i.test(raw))
    return new Error(`A ${what.thing}${named} already exists. Pick a different name.`);
  if (code === "23503" || /foreign key/i.test(raw))
    return new Error(`This ${what.thing} is still in use (for example in past sessions).`);
  if (code === "42501" || /permission denied|row-level security/i.test(raw))
    return new Error("You don't have permission to do that. Ask the owner.");
  if (/failed to fetch|network/i.test(raw))
    return new Error("No connection. Check your internet and try again.");
  return new Error(raw || "Something went wrong. Please try again.");
}
