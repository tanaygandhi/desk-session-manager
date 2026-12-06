import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { WAGMI_CARDS } from "./wagmi-rate-card";

/**
 * Corrections made after the cut-over, each in its own migration (an applied
 * migration is never edited).
 */
const LATER: Record<string, object> = {
  // 20261206_wagmi_projector_min_hour.sql
  "PS5 on projector": { minMinutes: 60 },
};

/** The cut-over SQL plus later corrections give exactly the prices in wagmi-rate-card.ts. */
describe("WAGMI cut-over migration", () => {
  const sql = readFileSync(
    resolve(__dirname, "../../../supabase/migrations/20261206_wagmi_updated_pricing.sql"),
    "utf8",
  );

  it.each(WAGMI_CARDS.map((c) => [c.label, c] as const))(
    "%s has the approved prices",
    (label, c) => {
      const row = sql.split("\n").find((l) => l.trimStart().startsWith(`('${label}',`));
      expect(row, `no row for ${label}`).toBeTruthy();
      const json = row!.match(/'(\{.*\})'::jsonb/)?.[1];
      expect({ ...JSON.parse(json!), ...LATER[label] }).toEqual(c.pricing);
      expect(row).toContain(`ARRAY[${c.deviceTypes.map((d) => `'${d}'`).join(", ")}]`);
    },
  );

  it("the projector correction sets the 1-hour minimum", () => {
    const fix = readFileSync(
      resolve(__dirname, "../../../supabase/migrations/20261206_wagmi_projector_min_hour.sql"),
      "utf8",
    );
    expect(fix).toContain(`'{"minMinutes": 60}'::jsonb`);
    expect(fix).toContain("label = 'PS5 on projector'");
  });
});
