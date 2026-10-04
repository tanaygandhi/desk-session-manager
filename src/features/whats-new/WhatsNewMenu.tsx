import { useState } from "react";
import { Newspaper } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { track } from "@/lib/posthog";
import { WHATS_NEW_ENTRIES } from "./updates";
import { hasUnseenUpdates, markUpdatesSeen } from "./whats-new";

/**
 * Lives in the sidebar next to Settings, not the top header — it's a feed of
 * shipped changes staff can catch up on, not a real-time notification center.
 * A separate notifications icon (unread alerts, mentions, etc.) is planned
 * for the header later; keep the icon/framing here distinct from that.
 */
export function WhatsNewMenu({ expanded }: { expanded: boolean }) {
  const [unseen, setUnseen] = useState(hasUnseenUpdates);

  const trigger = (
    <button
      type="button"
      className={cn(
        "relative flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground",
        expanded ? "justify-start" : "justify-center",
      )}
      aria-label="What's new"
    >
      <Newspaper className="relative h-4 w-4 shrink-0" />
      {expanded && <span className="relative truncate">What's new</span>}
      {unseen && (
        <span
          className={cn(
            "h-1.5 w-1.5 shrink-0 rounded-full bg-primary",
            expanded ? "relative" : "absolute right-1.5 top-1.5",
          )}
        />
      )}
    </button>
  );

  return (
    <Popover
      onOpenChange={(open) => {
        if (!open) return;
        track("whats_new_opened");
        markUpdatesSeen();
        setUnseen(false);
      }}
    >
      {expanded ? (
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      ) : (
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>{trigger}</PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent side="right">What's new</TooltipContent>
        </Tooltip>
      )}
      <PopoverContent side="right" align="end" sideOffset={12} className="w-96 p-0">
        <div className="border-b border-border px-4 py-3">
          <div className="text-sm font-semibold">What's new</div>
          <p className="mt-0.5 text-xs text-muted-foreground">Recent updates to BYOB</p>
        </div>
        <ScrollArea className="h-96">
          <div className="divide-y divide-border">
            {WHATS_NEW_ENTRIES.map((entry, idx) => (
              <div key={entry.id} className={cn("px-4 py-3.5", idx === 0 && "bg-muted/40")}>
                <div className="flex items-baseline justify-between gap-2">
                  <div className="text-sm font-medium">{entry.title}</div>
                  <div className="shrink-0 text-xs text-muted-foreground">
                    {new Date(entry.date).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                    })}
                  </div>
                </div>
                <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-muted-foreground">
                  {entry.body}
                </p>
              </div>
            ))}
          </div>
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}
