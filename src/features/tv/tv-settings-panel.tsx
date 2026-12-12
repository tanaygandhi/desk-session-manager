import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { CheckCircle2, Loader2, MoreHorizontal, Plus, Tv } from "lucide-react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/features/auth/auth-provider";
import { resolvePublicOrigin } from "@/lib/public-origin";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";

import { linkTv, removeTv, setTvCountdown } from "./api";
import { TV_APP_URL, tvAppShortLink } from "./app-link";
import {
  COUNTDOWN_CHOICES,
  countdownLabel,
  isPairCode,
  normalizePairCode,
  seenAgo,
  tvStatus,
} from "./time-left";
import { useStationTvs } from "./use-station-tvs";

/** e.g. desk-session-manager.lovable.app/tv (this deploy's public address). */
const TV_APP_SHORT_LINK = tvAppShortLink(
  resolvePublicOrigin(import.meta.env.VITE_PUBLIC_APP_ORIGIN),
);

interface PanelStation {
  id: string;
  name: string;
}

/**
 * Settings → Stations → TV timers. A TV running BYOB TV shows a 6-character
 * code (and a QR code that opens this screen with the code filled in); an
 * owner or manager links it to a station here. Staff see the status only.
 */
export function TvSettingsPanel({ stations }: { stations: PanelStation[] }) {
  const { profile } = useAuth();
  const canManage = profile?.role === "owner" || profile?.role === "manager";
  const [adding, setAdding] = useState<{ code: string; stationId: string } | null>(null);
  const [removing, setRemoving] = useState<PanelStation | null>(null);
  // Faster while the Add dialog waits for the TV to check in.
  const { tvs, reload } = useStationTvs(adding ? 3_000 : 30_000);
  const now = useNow();
  const linked = stations.filter((s) => tvs[s.id]);

  // Scanned the TV's QR code: /?view=settings&tab=stations&tv=K7P4QX.
  const search = useSearch({ from: "/" });
  const navigate = useNavigate();
  const handledCode = useRef(false);
  useEffect(() => {
    if (!search.tv || handledCode.current || !profile) return;
    handledCode.current = true;
    if (canManage) setAdding({ code: search.tv.toUpperCase(), stationId: "" });
    else toast.info("Ask an owner or manager to add this TV.");
    void navigate({ to: "/", search: { view: "settings", tab: "stations" }, replace: true });
  }, [search.tv, profile, canManage, navigate]);

  const openAdd = (stationId = "") => setAdding({ code: "", stationId });

  return (
    <section aria-labelledby="tv-timers" className="mt-8">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 id="tv-timers" className="text-base font-semibold tracking-tight">
            TV timers
          </h3>
          <p className="mt-0.5 max-w-prose text-sm text-muted-foreground">
            A station's TV shows the booked time, a 5-minute alert, and locks when time is up.
          </p>
        </div>
        {canManage && linked.length > 0 && (
          <Button size="sm" variant="outline" onClick={() => openAdd()}>
            <Plus className="mr-1.5 h-4 w-4" />
            Add a TV
          </Button>
        )}
      </div>

      {linked.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border px-4 py-5">
          <ol className="max-w-prose list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
            <li>
              On the station's Android TV or Google TV, open the Downloader app and type{" "}
              <span className="font-mono font-medium text-foreground">{TV_APP_SHORT_LINK}</span> to
              install BYOB TV.{" "}
              <a className="underline underline-offset-2 hover:text-foreground" href={TV_APP_URL}>
                Download it here
              </a>{" "}
              for a USB stick instead.
            </li>
            <li>Open it. The TV shows a 6-character code and a QR code.</li>
            <li>Scan the QR code with your phone, or press Add a TV here and type the code.</li>
          </ol>
          {canManage ? (
            <Button size="sm" className="mt-4" onClick={() => openAdd()}>
              <Tv className="mr-1.5 h-4 w-4" />
              Add a TV
            </Button>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">An owner or manager can add TVs.</p>
          )}
        </div>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
          {linked.map((s) => {
            const tv = tvs[s.id];
            const status = tvStatus(tv.last_seen_at, now);
            return (
              <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <span className="min-w-[7rem] font-medium">{s.name}</span>
                <span
                  className={cn(
                    "flex items-center gap-1.5 text-sm",
                    status === "online"
                      ? "text-emerald-700 dark:text-emerald-400"
                      : status === "offline"
                        ? "text-amber-700 dark:text-amber-400"
                        : "text-muted-foreground",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "h-2 w-2 rounded-full",
                      status === "online"
                        ? "bg-emerald-500"
                        : status === "offline"
                          ? "bg-amber-500"
                          : "bg-muted-foreground/40",
                    )}
                  />
                  {status === "online"
                    ? "Online"
                    : status === "offline"
                      ? `Offline · seen ${seenAgo(tv.last_seen_at!, now)}`
                      : "Waiting for the TV"}
                </span>
                <span className="ml-auto flex items-center gap-1">
                  {canManage ? (
                    <Select
                      value={String(tv.countdown_seconds)}
                      onValueChange={(v) =>
                        void setTvCountdown(s.id, Number(v)).then(reload, (err: Error) =>
                          toast.error("Couldn't save", { description: err.message }),
                        )
                      }
                    >
                      <SelectTrigger
                        className="h-8 w-auto gap-2 border-none text-sm shadow-none"
                        aria-label={`Countdown on ${s.name}'s TV`}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {COUNTDOWN_CHOICES.map((c) => (
                          <SelectItem key={c} value={String(c)}>
                            {countdownLabel(c)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <span className="text-sm text-muted-foreground">
                      {countdownLabel(tv.countdown_seconds)}
                    </span>
                  )}
                  {canManage && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          aria-label={`${s.name} TV options`}
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => openAdd(s.id)}>
                          Replace with another TV
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="text-destructive focus:text-destructive"
                          onSelect={() => setRemoving(s)}
                        >
                          Remove TV
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {adding && (
        <AddTvDialog
          key={adding.code + adding.stationId}
          initial={adding}
          stations={stations}
          tvs={tvs}
          now={now}
          onLinked={reload}
          onClose={() => setAdding(null)}
        />
      )}

      <AlertDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove the TV from {removing?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              The TV stops showing session time and goes back to showing a code. Billing isn't
              affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                const s = removing;
                if (!s) return;
                void removeTv(s.id).then(
                  () => {
                    toast.success(`TV removed from ${s.name}`);
                    void reload();
                  },
                  (err: Error) =>
                    toast.error("Couldn't remove the TV", { description: err.message }),
                );
              }}
            >
              Remove TV
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function AddTvDialog({
  initial,
  stations,
  tvs,
  now,
  onLinked,
  onClose,
}: {
  initial: { code: string; stationId: string };
  stations: PanelStation[];
  tvs: Record<string, { last_seen_at: string | null }>;
  now: number;
  onLinked: () => Promise<void>;
  onClose: () => void;
}) {
  const [code, setCode] = useState(initial.code);
  const [stationId, setStationId] = useState(initial.stationId);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<PanelStation | null>(null);
  const clean = normalizePairCode(code);
  const replacing = !!stationId && !!tvs[stationId];

  const submit = async () => {
    if (!isPairCode(clean)) return setError("Type the 6 letters and numbers shown on the TV.");
    const station = stations.find((s) => s.id === stationId);
    if (!station) return setError("Pick the station this TV belongs to.");
    setBusy(true);
    setError(null);
    try {
      await linkTv(clean, station.id);
      await onLinked();
      setDone(station);
    } catch (err) {
      setError((err as Error)?.message || "Couldn't link the TV. Try again.");
    } finally {
      setBusy(false);
    }
  };

  // After linking, the TV checks in within a few seconds.
  const live = done && tvStatus(tvs[done.id]?.last_seen_at, now) === "online";

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        {done ? (
          <>
            <DialogHeader>
              <DialogTitle>TV linked to {done.name}</DialogTitle>
              <DialogDescription>
                Next, on the TV: switch on “display over other apps” for BYOB TV when it asks.
              </DialogDescription>
            </DialogHeader>
            <div
              role="status"
              className={cn(
                "flex items-center gap-2 rounded-lg px-3 py-3 text-sm font-medium",
                live
                  ? "bg-emerald-50 text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {live ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
              ) : (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
              )}
              {live ? `The TV is showing ${done.name}` : "Waiting for the TV to connect…"}
            </div>
            <DialogFooter>
              <Button
                variant="ghost"
                onClick={() => {
                  setDone(null);
                  setCode("");
                  setStationId("");
                }}
              >
                Add another TV
              </Button>
              <Button onClick={onClose}>Done</Button>
            </DialogFooter>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <DialogHeader>
              <DialogTitle>Add a TV</DialogTitle>
              <DialogDescription>
                Open BYOB TV on the TV. Type the code it shows and pick its station.
              </DialogDescription>
            </DialogHeader>
            <div className="mt-4 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="tv-code">Code on the TV</Label>
                <Input
                  id="tv-code"
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value.toUpperCase());
                    setError(null);
                  }}
                  autoFocus={!initial.code}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  maxLength={9}
                  placeholder="K7P 4QX"
                  className="h-12 font-mono text-xl tracking-[0.2em]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tv-station">Station</Label>
                <Select
                  value={stationId}
                  onValueChange={(v) => {
                    setStationId(v);
                    setError(null);
                  }}
                >
                  <SelectTrigger id="tv-station" className="h-11">
                    <SelectValue placeholder="Pick a station" />
                  </SelectTrigger>
                  <SelectContent>
                    {stations.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                        {tvs[s.id] ? " · has a TV" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {replacing && (
                  <p className="text-xs text-muted-foreground">
                    This replaces the station's current TV. That TV goes back to showing a code.
                  </p>
                )}
              </div>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>
            <DialogFooter className="mt-6">
              <Button type="button" variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden />}
                {replacing ? "Replace TV" : "Link TV"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
