import { useEffect, useState } from "react";
import { ArrowRight, Monitor } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useNow } from "@/lib/use-now";
import { type RateCard } from "@/features/settings/settings-tabs";
import { transferBlockReason } from "@/features/stations/transfer";

export interface TransferStation {
  id: string;
  name: string;
  type: string;
  status: string;
  customer?: string;
  startedAt?: number;
  /** The venue's own type name, which rate cards are set for. */
  deviceTypeName?: string;
  /** The running session's rate label. */
  billing?: string;
}

function elapsedLabel(startedAt: number | undefined, now: number): string {
  if (!startedAt) return "—";
  const mins = Math.max(0, Math.floor((now - startedAt) / 60000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}

export function TransferStationModal({
  open,
  onOpenChange,
  stations,
  rateCards,
  onTransfer,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  stations: TransferStation[];
  rateCards: RateCard[];
  /** Resolves once the server has answered; the parent closes the dialog on success. */
  onTransfer: (fromId: string, toId: string, reason: string) => Promise<void>;
}) {
  const now = useNow();
  const [fromId, setFromId] = useState<string | null>(null);
  const [toId, setToId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [moving, setMoving] = useState(false);

  useEffect(() => {
    if (!open) {
      setFromId(null);
      setToId(null);
      setReason("");
    }
  }, [open]);

  const occupied = stations.filter((s) => s.status === "Occupied");
  const available = stations.filter((s) => s.status === "Available");
  const from = occupied.find((s) => s.id === fromId) ?? null;
  const blockedFor = (s: TransferStation) =>
    from ? transferBlockReason(from, s, rateCards) : null;
  const to = available.find((s) => s.id === toId && !blockedFor(s)) ?? null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Transfer Station</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Select session to move
            </p>
            <div className="space-y-2">
              {occupied.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setFromId(s.id)}
                  className={cn(
                    "flex w-full items-center justify-between rounded-xl border p-3 text-left transition-colors",
                    fromId === s.id
                      ? "border-primary bg-primary/5"
                      : "border-border/50 hover:bg-muted/50",
                  )}
                >
                  <div>
                    <p className="text-sm font-semibold">{s.name}</p>
                    <p className="text-xs text-muted-foreground">{s.customer ?? "Walk-in"}</p>
                  </div>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {elapsedLabel(s.startedAt, now)}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Select destination
            </p>
            {available.length === 0 ? (
              <p className="text-sm text-muted-foreground">No available stations.</p>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {available.map((s) => {
                  const blocked = blockedFor(s);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      disabled={!!blocked}
                      onClick={() => setToId(s.id)}
                      className={cn(
                        "rounded-xl border p-3 text-left transition-colors",
                        blocked
                          ? "cursor-not-allowed border-dashed border-border/50 opacity-60"
                          : toId === s.id
                            ? "border-primary bg-primary/5"
                            : "border-border/50 hover:bg-muted/50",
                      )}
                    >
                      <div className="flex items-center gap-1.5">
                        <Monitor className="h-3.5 w-3.5 text-muted-foreground" />
                        <span className="text-sm font-semibold">{s.name}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {blocked ?? s.deviceTypeName ?? s.type}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="transfer-reason">Reason (optional)</Label>
            <Input
              id="transfer-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. controller issue"
            />
          </div>

          <div className="rounded-xl border border-border/40 bg-muted/40 p-3 text-sm">
            <div className="flex items-center gap-2 font-medium">
              <span>{from?.name ?? "—"}</span>
              <ArrowRight className="h-4 w-4 text-muted-foreground" />
              <span>{to?.name ?? "—"}</span>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={!from || !to || moving}
            onClick={async () => {
              if (!from || !to) return;
              setMoving(true);
              try {
                await onTransfer(from.id, to.id, reason.trim());
              } finally {
                setMoving(false);
              }
            }}
          >
            {moving ? "Transferring…" : "Transfer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
