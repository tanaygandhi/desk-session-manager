import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * stop-session (the charge of record) runs a copy of engine.ts, because the
 * edge function can only import files from its own folder. This keeps the
 * screen and the bill on the same math: edit engine.ts, then copy it over.
 */
describe("Updated Pricing engine copy", () => {
  it("supabase/functions/stop-session/pricing.ts is identical to engine.ts", () => {
    const root = resolve(__dirname, "../../..");
    const app = readFileSync(resolve(root, "src/features/pricing/engine.ts"), "utf8");
    const edge = readFileSync(resolve(root, "supabase/functions/stop-session/pricing.ts"), "utf8");
    expect(edge).toBe(app);
  });
});
