import { Copy, Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { branchLabel } from "./api";
import { useBranches } from "./branches-context";
import { branchFill, branchInk } from "./colors";

/** Settings → Branches: every branch of the business, switch, add. */
export function BranchesTab() {
  const { branches, current, switchTo, openAddBranch } = useBranches();

  const copySlug = async (slug: string) => {
    try {
      await navigator.clipboard.writeText(slug);
      toast.success("Workspace ID copied");
    } catch {
      toast.error("Couldn't copy — select it and copy it yourself");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">Branches</h2>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            Each branch has its own stations, prices, staff, bills and invoice numbers. Switch
            between them from the coloured pill at the top. Name a branch in Settings → Business
            Profile while you&apos;re in it.
          </p>
        </div>
        <Button onClick={openAddBranch}>
          <Plus className="mr-1.5 h-4 w-4" />
          Add branch
        </Button>
      </div>

      {!branches ? (
        <p className="text-sm text-muted-foreground">Loading branches…</p>
      ) : branches.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Only the business owner can see and add branches.
        </p>
      ) : (
        <div className="grid gap-3">
          {branches.map((b) => {
            const isCurrent = b.id === current?.id;
            return (
              <Card key={b.id} className={isCurrent ? "border-foreground/30" : undefined}>
                <CardContent className="flex flex-wrap items-center gap-4 p-4">
                  <span
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-bold"
                    style={{ backgroundColor: branchFill(b.color), color: branchInk(b.color) }}
                    aria-hidden
                  >
                    {branchLabel(b).trim().charAt(0).toUpperCase() || "B"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-medium [overflow-wrap:anywhere]">
                        {branchLabel(b)}
                      </span>
                      {b.isHome && (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                          Main
                        </span>
                      )}
                      {isCurrent && (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                          You're here
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                      {b.branchName && `${b.name} · `}
                      {b.stations} {b.stations === 1 ? "station" : "stations"} · {b.liveSessions}{" "}
                      live
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span>Staff PIN Workspace ID:</span>
                      <code className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-foreground">
                        {b.slug}
                      </code>
                      <button
                        type="button"
                        onClick={() => void copySlug(b.slug)}
                        className="rounded-md p-1 hover:bg-muted"
                        aria-label={`Copy Workspace ID for ${branchLabel(b)}`}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  {!isCurrent && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        switchTo(b.id);
                        toast.success(`Now in ${branchLabel(b)}`);
                      }}
                    >
                      Switch
                    </Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
