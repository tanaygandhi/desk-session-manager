import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { track } from "@/lib/posthog";
import {
  recordComfortCheckInAnswered,
  recordComfortCheckInSkipped,
  type ComfortLevel,
} from "./comfort-checkin";

const OPTIONS: { value: ComfortLevel; label: string }[] = [
  { value: "beginner", label: "Still getting started" },
  { value: "comfortable", label: "Getting the hang of it" },
  { value: "proficient", label: "Running it like a pro" },
];

export function ComfortCheckInModal({
  open,
  onOpenChange,
  userId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
}) {
  const [selected, setSelected] = useState<ComfortLevel | null>(null);

  const close = () => {
    setSelected(null);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Welcome back! Let's check in on your setup.</DialogTitle>
          <DialogDescription>
            How comfortable do you feel running BYOB day-to-day? This helps us understand how BYOB
            is landing for teams like yours.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-2 py-2">
          {OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setSelected(opt.value)}
              className={cn(
                "rounded-full border px-4 py-2.5 text-left text-sm transition-colors",
                selected === opt.value
                  ? "border-foreground bg-foreground text-background"
                  : "border-border hover:bg-muted",
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            className="text-sm text-muted-foreground underline-offset-4 hover:underline"
            onClick={() => {
              track("comfort_checkin_skipped");
              recordComfortCheckInSkipped(userId);
              close();
            }}
          >
            I'll do this on my next login →
          </button>
          <Button
            disabled={!selected}
            onClick={() => {
              if (!selected) return;
              track("comfort_checkin_submitted", { comfort_level: selected });
              recordComfortCheckInAnswered(userId);
              close();
            }}
          >
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
