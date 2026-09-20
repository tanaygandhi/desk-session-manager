/**
 * Header button + dialog: who is signed in to this tenant right now, and who
 * was in the last 24 hours. Also registers this browser's own login and keeps
 * it alive with a heartbeat -- that is what makes "concurrent" measurable.
 */
import { useQuery } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDateTime } from "@/lib/time";

import { fetchRecentLogins, loginHeartbeat, loginKeyFor } from "./api";
import { describeDevice, relativeAge } from "./device";

const HEARTBEAT_MS = 60_000;

export function ConcurrentLogins({ userId }: { userId: string | undefined }) {
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // Register this login and keep it alive. Failures are silent: this is
  // monitoring and must never get in the way of running the floor.
  useEffect(() => {
    if (!userId) return;
    const key = loginKeyFor(userId);
    const device = describeDevice(navigator.userAgent);
    const beat = () => {
      if (document.visibilityState === "hidden") return;
      loginHeartbeat(key, device).catch((e) => console.warn("[logins] heartbeat failed:", e));
    };
    beat();
    const t = window.setInterval(beat, HEARTBEAT_MS);
    document.addEventListener("visibilitychange", beat);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", beat);
    };
  }, [userId]);

  const {
    data: rows = [],
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["recent-logins"],
    queryFn: fetchRecentLogins,
    enabled: !!userId,
    refetchInterval: open ? 15_000 : HEARTBEAT_MS,
  });

  useEffect(() => {
    if (!open) return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(t);
  }, [open]);

  const online = useMemo(() => rows.filter((r) => r.online), [rows]);
  const earlier = useMemo(() => rows.filter((r) => !r.online), [rows]);

  if (!userId) return null;

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="gap-1.5 px-2"
        onClick={() => setOpen(true)}
        aria-label={`Concurrent logins: ${online.length} online`}
      >
        <Users className="h-4 w-4" />
        <span className="hidden text-xs font-semibold uppercase tracking-wide sm:inline">
          Concurrent logins
        </span>
        <Badge
          variant={online.length > 1 ? "default" : "secondary"}
          className="px-1.5 py-0 text-xs"
        >
          {online.length}
        </Badge>
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Concurrent logins</DialogTitle>
            <DialogDescription>
              Who is signed in to this business right now. A login counts as online while it has
              been active in the last 3 minutes. Times are IST.
            </DialogDescription>
          </DialogHeader>

          {isError && (
            <div className="text-sm text-destructive">Couldn't load logins. Try again shortly.</div>
          )}
          {isLoading && <div className="text-sm text-muted-foreground">Loading…</div>}

          {!isLoading && !isError && (
            <div className="max-h-[60vh] space-y-5 overflow-y-auto">
              <LoginTable
                title={`Online now (${online.length})`}
                rows={online}
                now={now}
                empty="Nobody is online."
              />
              {earlier.length > 0 && (
                <LoginTable title="Earlier in the last 24 hours" rows={earlier} now={now} />
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function LoginTable({
  title,
  rows,
  now,
  empty,
}: {
  title: string;
  rows: Awaited<ReturnType<typeof fetchRecentLogins>>;
  now: number;
  empty?: string;
}) {
  return (
    <div>
      <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </div>
      {rows.length === 0 ? (
        <div className="text-sm text-muted-foreground">{empty}</div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Device</TableHead>
              <TableHead>Signed in</TableHead>
              <TableHead>Last active</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-medium">{r.name}</TableCell>
                <TableCell className="capitalize">{r.role || "—"}</TableCell>
                <TableCell>{r.device}</TableCell>
                <TableCell className="whitespace-nowrap">{formatDateTime(r.startedAt)}</TableCell>
                <TableCell className="whitespace-nowrap">
                  {relativeAge(new Date(r.lastSeenAt).getTime(), now)}
                </TableCell>
                <TableCell>
                  {r.online ? (
                    <Badge>Online</Badge>
                  ) : r.endedAt ? (
                    <Badge variant="secondary">Signed out</Badge>
                  ) : (
                    <Badge variant="outline">Idle</Badge>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
