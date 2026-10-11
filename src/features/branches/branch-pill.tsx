import { Check, ChevronDown, Plus, Settings2 } from "lucide-react";
import { type CSSProperties } from "react";
import { toast } from "sonner";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { branchLabel } from "./api";
import { useBranches } from "./branches-context";
import { branchFill, branchInk, shortBranchName } from "./colors";

const neon = (color: string) =>
  ({
    "--branch": branchFill(color),
    backgroundColor: branchFill(color),
    color: branchInk(color),
  }) as CSSProperties;

/**
 * The branch switcher in the header: a pill filled with the branch's neon
 * colour (glowing in dark mode) so the branch you're billing in is never in
 * doubt. Hidden for PIN staff, who always work in one branch.
 */
export function BranchPill({ onManage }: { onManage: () => void }) {
  const { branches, current, switchTo, openAddBranch } = useBranches();
  if (!branches || branches.length === 0 || !current) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Branch: ${branchLabel(current)}. Switch branch`}
          data-testid="branch-pill"
          style={neon(current.color)}
          className="inline-flex h-8 min-w-[5.5rem] max-w-[11rem] items-center gap-1.5 rounded-full pl-2.5 pr-2 text-sm font-semibold outline-none ring-offset-background transition-shadow focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 branch-glow sm:min-w-[7.5rem] sm:max-w-[16rem]"
        >
          <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-current opacity-80" />
          <span className="truncate sm:hidden">
            {shortBranchName(branchLabel(current), branches.map(branchLabel))}
          </span>
          <span className="hidden truncate sm:inline">{branchLabel(current)}</span>
          <ChevronDown aria-hidden className="h-3.5 w-3.5 shrink-0" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">
          Your branches
        </DropdownMenuLabel>
        {branches.map((b) => (
          <DropdownMenuItem
            key={b.id}
            className="gap-3 py-2"
            onSelect={() => {
              if (b.id === current.id) return;
              switchTo(b.id);
              toast.success(`Now in ${branchLabel(b)}`);
            }}
          >
            <span
              aria-hidden
              className="h-5 w-5 shrink-0 rounded-full"
              style={{ backgroundColor: branchFill(b.color) }}
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{branchLabel(b)}</span>
              {/* Wraps instead of cutting off ("8 stations · 5 liv…"). */}
              <span className="block text-xs text-muted-foreground [overflow-wrap:anywhere]">
                {b.branchName && `${b.name} · `}
                {b.stations} {b.stations === 1 ? "station" : "stations"} · {b.liveSessions} live
                {b.isHome && " · main"}
              </span>
            </span>
            {b.id === current.id && <Check aria-hidden className="h-4 w-4 shrink-0" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="gap-3" onSelect={openAddBranch}>
          <Plus aria-hidden className="h-4 w-4" />
          Add branch
        </DropdownMenuItem>
        <DropdownMenuItem className="gap-3" onSelect={onManage}>
          <Settings2 aria-hidden className="h-4 w-4" />
          Manage branches
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * A strip in the branch colour across the very top of the app, so staff see
 * which branch they're billing in even when the pill is off-screen. Only once
 * there's more than one branch.
 */
export function BranchStrip({ className }: { className?: string }) {
  const { branches, current } = useBranches();
  if (!current || !branches || branches.length < 2) return null;
  return (
    <div
      aria-hidden
      data-testid="branch-strip"
      className={cn("h-1 w-full", className)}
      style={{ backgroundColor: branchFill(current.color) }}
    />
  );
}
