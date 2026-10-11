import { Lightbulb, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { motion } from "framer-motion";
import { WhatsNewMenu } from "@/features/whats-new/WhatsNewMenu";
import { openSuggestions } from "@/features/suggestions/store";
import {
  BOTTOM_NAV_HEIGHT,
  CUSTOMERS_NAV,
  type NavItem,
  type NavKey,
  REWARDS_NAV,
  SETTINGS_NAV,
} from "@/features/dashboard/nav-config";

export function MobileBottomNav({
  active,
  onSelect,
  items,
}: {
  active: NavKey;
  onSelect: (key: NavKey) => void;
  items: NavItem[];
}) {
  return (
    <nav
      style={{ height: BOTTOM_NAV_HEIGHT }}
      className="fixed inset-x-0 bottom-0 z-50 flex items-stretch border-t border-border bg-background/95 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm md:hidden"
    >
      {items.slice(0, 5).map((item) => {
        const Icon = item.icon;
        const isActive = active === item.key;
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => onSelect(item.key)}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              isActive ? "text-primary" : "text-muted-foreground",
            )}
          >
            <Icon className="h-5 w-5" aria-hidden />
            <span className="max-w-full truncate text-xs font-medium">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

export function SidebarNav({
  expanded,
  mobile = false,
  onToggle,
  active,
  onSelect,
  items,
  showRewards = true,
  showCustomers = true,
}: {
  expanded: boolean;
  mobile?: boolean;
  onToggle?: () => void;
  active: NavKey;
  onSelect: (key: NavKey) => void;
  items: NavItem[];
  /** Off when the venue's plan doesn't include them. */
  showRewards?: boolean;
  showCustomers?: boolean;
}) {
  return (
    <nav className="flex h-full flex-col py-3">
      {!mobile && onToggle && (
        <div className={cn("mb-2 flex px-2", expanded ? "justify-end" : "justify-center")}>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={onToggle}
            aria-label={expanded ? "Collapse sidebar" : "Expand sidebar"}
          >
            {expanded ? (
              <PanelLeftClose className="h-4 w-4" />
            ) : (
              <PanelLeftOpen className="h-4 w-4" />
            )}
          </Button>
        </div>
      )}

      <div className="flex-1 space-y-1 px-2">
        {items.map((item) => (
          <SidebarItem
            key={item.key}
            item={item}
            expanded={expanded}
            active={active === item.key}
            onClick={() => onSelect(item.key)}
          />
        ))}
        {showRewards && (
          <SidebarItem
            item={REWARDS_NAV}
            expanded={expanded}
            active={active === REWARDS_NAV.key}
            onClick={() => onSelect(REWARDS_NAV.key)}
          />
        )}
      </div>

      <div className="my-2 mx-2 border-t border-border" />

      <div className="space-y-1 px-2">
        {showCustomers && (
          <SidebarItem
            item={CUSTOMERS_NAV}
            expanded={expanded}
            active={active === CUSTOMERS_NAV.key}
            onClick={() => onSelect(CUSTOMERS_NAV.key)}
          />
        )}
        <WhatsNewMenu expanded={expanded} />
        <SidebarItem
          item={SUGGESTIONS_ITEM}
          expanded={expanded}
          active={false}
          onClick={openSuggestions}
        />
        <SidebarItem
          item={SETTINGS_NAV}
          expanded={expanded}
          active={active === SETTINGS_NAV.key}
          onClick={() => onSelect(SETTINGS_NAV.key)}
        />
      </div>
    </nav>
  );
}

/** Opens the suggestions box (not a screen). */
const SUGGESTIONS_ITEM = { label: "Suggestions", icon: Lightbulb };

function SidebarItem({
  item,
  expanded,
  active,
  onClick,
}: {
  item: Pick<NavItem, "label" | "icon">;
  expanded: boolean;
  active: boolean;
  onClick: () => void;
}) {
  const Icon = item.icon;
  const button = (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "relative flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors",
        expanded ? "justify-start" : "justify-center",
        active ? "text-primary" : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
      )}
      aria-label={item.label}
      aria-current={active ? "page" : undefined}
    >
      {active && (
        <motion.div
          layoutId="sidebar-active"
          className="absolute inset-0 rounded-lg bg-primary/10"
          transition={{ type: "spring", stiffness: 350, damping: 30 }}
        />
      )}
      <Icon className="relative h-4 w-4 shrink-0" />
      {expanded && <span className="relative truncate">{item.label}</span>}
    </button>
  );

  if (expanded) return button;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="right">{item.label}</TooltipContent>
    </Tooltip>
  );
}
