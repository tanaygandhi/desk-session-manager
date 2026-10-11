/**
 * Header button + dialog: who is signed in to this tenant right now, and who
 * was in the last 24 hours. Also registers this browser's own login and keeps
 * it alive with a heartbeat -- that is what makes "concurrent" measurable.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { Fragment, useEffect, useMemo, useState } from "react";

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

import {
  actionLabel,
  fetchLoginActivity,
  fetchRecentLogins,
  loginHeartbeat,
  loginKeyFor,
} from "./api";
import { describeDevice, relativeAge } from "./device";

const HEARTBEAT_MS = 60_000;

export function ConcurrentLogins({ userId }: { userId: string | undefined }) {
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const queryClient = useQueryClient();

  // Register this login and keep it alive. Failures are silent: this is
  // monitoring and must never get in the way of running the floor.
  useEffect(() => {
    if (!userId) return;
    const key = loginKeyFor(userId);
    const device = describeDevice(navigator.userAgent);
    // Re-read the list once this login is saved, on the first beat and on
    // coming back to the tab. The count used to load alongside those beats
    // and show 0 for up to a minute with one login (QA M6). The regular
    // minute beats don't need it: the list polls on its own.
    let rereadAfterBeat = true;
    const beat = () => {
      if (document.visibilityState === "hidden") return;
      const reread = rereadAfterBeat;
      rereadAfterBeat = false;
      loginHeartbeat(key, device)
        .then(() => {
          if (reread) void queryClient.invalidateQueries({ queryKey: ["recent-logins"] });
        })
        .catch((e) => console.warn("[logins] heartbeat failed:", e));
    };
    const onVisible = () => {
      rereadAfterBeat = true;
      beat();
    };
    beat();
    const t = window.setInterval(beat, HEARTBEAT_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [userId, queryClient]);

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
  const [openId, setOpenId] = useState<string | null>(null);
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
              <Fragment key={r.id}>
                <TableRow
                  className="cursor-pointer"
                  tabIndex={0}
                  aria-expanded={openId === r.id}
                  onClick={() => setOpenId(openId === r.id ? null : r.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setOpenId(openId === r.id ? null : r.id);
                    }
                  }}
                >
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
                {openId === r.id && (
                  <TableRow>
                    <TableCell colSpan={6} className="bg-muted/30">
                      <LoginActivity loginId={r.id} />
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

/** Audit entries recorded on one login (owners/managers; others see none). */
function LoginActivity({ loginId }: { loginId: string }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["login-activity", loginId],
    queryFn: () => fetchLoginActivity(loginId),
  });
  if (isLoading) return <div className="text-xs text-muted-foreground">Loading activity…</div>;
  if (isError) return <div className="text-xs text-destructive">Couldn't load activity.</div>;
  if (!data || data.length === 0)
    return (
      <div className="text-xs text-muted-foreground">
        No recorded actions on this login (only owners and managers can see them).
      </div>
    );
  return (
    <ul className="space-y-1 text-xs">
      {data.map((a) => (
        <li key={a.id} className="flex justify-between gap-4">
          <span>
            {actionLabel(a.action)}
            {a.candidates > 1 && (
              <span className="text-muted-foreground">
                {" "}
                (signed in on {a.candidates} devices at the time)
              </span>
            )}
          </span>
          <span className="whitespace-nowrap text-muted-foreground">
            {formatDateTime(a.createdAt)}
          </span>
        </li>
      ))}
    </ul>
  );
}
