import { useState } from "react";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { track } from "@/lib/posthog";
import { WHATS_NEW_ENTRIES } from "./updates";
import { hasUnseenUpdates, markUpdatesSeen } from "./whats-new";

export function WhatsNewMenu() {
  const [unseen, setUnseen] = useState(hasUnseenUpdates);

  return (
    <Popover
      onOpenChange={(open) => {
        if (!open) return;
        track("whats_new_opened");
        markUpdatesSeen();
        setUnseen(false);
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label="What's new">
          <Bell className="h-4 w-4" />
          {unseen && (
            <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-destructive" />
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="border-b border-border px-4 py-3">
          <div className="text-sm font-semibold">What's new</div>
        </div>
        <ScrollArea className="max-h-80">
          <div className="divide-y divide-border">
            {WHATS_NEW_ENTRIES.map((entry, idx) => (
              <div key={entry.id} className={cn("px-4 py-3", idx === 0 && "bg-muted/40")}>
                <div className="flex items-baseline justify-between gap-2">
                  <div className="text-sm font-medium">{entry.title}</div>
                  <div className="shrink-0 text-xs text-muted-foreground">
                    {new Date(entry.date).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                    })}
                  </div>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{entry.body}</p>
              </div>
            ))}
          </div>
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}
