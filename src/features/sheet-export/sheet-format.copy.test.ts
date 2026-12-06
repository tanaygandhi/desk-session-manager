import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The analytics-sheet edge function (which fills the Google Sheet) runs a copy
 * of sheet-format.ts, because an edge function can only import files from its
 * own folder. This keeps Fill sheet and Download CSV on the same rules: edit
 * sheet-format.ts, then copy it over.
 */
describe("sheet format copy", () => {
  it("supabase/functions/analytics-sheet/sheet-format.ts is identical to sheet-format.ts", () => {
    const root = resolve(__dirname, "../../..");
    const app = readFileSync(resolve(root, "src/features/sheet-export/sheet-format.ts"), "utf8");
    const edge = readFileSync(
      resolve(root, "supabase/functions/analytics-sheet/sheet-format.ts"),
      "utf8",
    );
    expect(edge).toBe(app);
  });
});
