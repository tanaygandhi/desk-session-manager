/**
 * Settings > Staff: the amount above which "Cancel Session (no charge)"
 * needs an owner or manager PIN (tenants.void_pin_above, design step 3).
 * Empty = never ask. The server enforces it (void_session); this only sets it.
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fetchTenant, saveVoidPinLimit } from "@/features/settings/api";
import { parseVoidPinLimit, voidPinLimitError } from "@/features/stations/void-rules";
import { formatMoney, useCurrency } from "@/lib/currency";

export function VoidPinLimitCard({ hasApprover }: { hasApprover: boolean }) {
  const cur = useCurrency();
  const [saved, setSaved] = useState<number | null>(null);
  const [value, setValue] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetchTenant()
      .then((t) => {
        const v = t?.void_pin_above;
        const limit = v == null ? null : Number(v);
        setSaved(limit);
        setValue(limit == null ? "" : String(limit));
      })
      .catch((err: unknown) =>
        console.warn("[Supabase] PIN limit load failed:", (err as Error)?.message),
      )
      .finally(() => setLoaded(true));
  }, []);

  const error = voidPinLimitError(value);
  const next = parseVoidPinLimit(value);
  const changed = loaded && !error && next !== saved;

  const save = async () => {
    if (!changed) return;
    setBusy(true);
    try {
      await saveVoidPinLimit(next);
      setSaved(next);
      toast.success(
        next == null
          ? "Cancels no longer need a PIN"
          : `Cancels over ${formatMoney(next, cur)} now need an owner or manager PIN`,
      );
    } catch (err) {
      toast.error("Couldn't save", { description: (err as Error)?.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="mt-6 rounded-xl">
      <CardContent className="space-y-3 p-4">
        <div>
          <h3 className="font-semibold">PIN for cancelling a session</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            When staff cancel a session with no charge and it's worth more than this, an owner or
            manager has to enter their PIN. Leave it empty to never ask. Owners and managers signed
            in themselves are never asked.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1.5">
            <Label htmlFor="void-pin-limit">Ask for a PIN above ({cur.trim()})</Label>
            <Input
              id="void-pin-limit"
              type="number"
              inputMode="decimal"
              min={0}
              step="1"
              className="w-40"
              placeholder="Never ask"
              value={value}
              disabled={!loaded}
              onChange={(e) => setValue(e.target.value)}
              aria-invalid={!!error}
            />
          </div>
          <Button size="sm" onClick={() => void save()} disabled={!changed || busy}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {!error && next != null && !hasApprover && (
          <p className="text-sm text-amber-700 dark:text-amber-400">
            No active owner or manager has a PIN yet, so staff couldn't get a big cancel approved.
            Give an owner or manager a PIN above first.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
