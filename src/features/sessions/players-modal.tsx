import { useState } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { type Player } from "@/features/sessions/guests";
import { type Station } from "@/features/stations/model";

export function PlayersModal({
  station,
  maxPlayers = Number.POSITIVE_INFINITY,
  players,
  onAdd,
  onRemove,
  onDone,
}: {
  station: Station;
  /** Most people this session's rate allows (primary included). */
  maxPlayers?: number;
  players: Player[];
  onAdd: (p: Player) => void;
  onRemove: (index: number) => void;
  onDone: () => void;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");

  const full = 1 + players.length >= maxPlayers;

  const add = () => {
    if (full) return;
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error("Enter a guest name");
      return;
    }
    onAdd({ name: trimmed, phone: phone.trim() || undefined, isPrimary: false });
    setName("");
    setPhone("");
  };

  return (
    <div>
      <DialogHeader>
        <DialogTitle>Guests — {station.name}</DialogTitle>
        {Number.isFinite(maxPlayers) &&
          (maxPlayers === 1 ? (
            // QA M4: "Add" looked dead on single-person rates; say why and where to change it.
            <p className="text-xs text-muted-foreground">
              {station.billing ?? "This rate"} is for one person. To bill guests, turn on
              Multi-guest pricing for it in Settings → Rate Cards.
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">
              {1 + players.length} of {maxPlayers} people on this rate
              {full ? " — limit reached" : ""}
            </p>
          ))}
      </DialogHeader>

      <div className="mt-4 space-y-3">
        <div className="space-y-1.5 text-sm">
          <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
            <span>
              1. {station.customer ?? "Guest 1"}{" "}
              <span className="text-xs text-muted-foreground">(primary)</span>
            </span>
          </div>
          {players.map((p, i) => (
            <div
              key={`${p.name}-${i}`}
              className="flex items-center justify-between rounded-lg border border-border px-3 py-2"
            >
              <span className="min-w-0 truncate">
                {i + 2}. {p.name}
                {p.phone ? (
                  <span className="ml-1 text-xs text-muted-foreground">{p.phone}</span>
                ) : null}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground hover:text-destructive"
                aria-label={`Remove ${p.name}`}
                onClick={() => onRemove(i)}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Guest name"
            className="flex-1"
          />
          <Button type="button" onClick={add} disabled={full}>
            Add
          </Button>
        </div>
        <Input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="Phone (optional)"
        />

        <Button type="button" variant="outline" className="w-full" onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}
