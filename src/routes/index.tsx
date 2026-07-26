import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  Gamepad2,
  Monitor,
  Car,
  Moon,
  Sun,
  Clock,
  LogOut,
  User as UserIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";

type BillingKey = "reg60" | "reg30" | "happy";
type RigSlotKey = "30" | "60" | "90" | "120";

const BILLING_LABELS: Record<BillingKey, string> = {
  reg60: "Regular 60",
  reg30: "Regular 30",
  happy: "Happy Hour",
};

const RIG_SLOTS: { key: RigSlotKey; label: string; price: string }[] = [
  { key: "30", label: "30 min", price: "₹130" },
  { key: "60", label: "1 hr", price: "₹250" },
  { key: "90", label: "1.5 hr", price: "₹375" },
  { key: "120", label: "2 hr", price: "₹500" },
];

function isHappyHourActive(d: Date = new Date()): boolean {
  const day = d.getDay(); // 0 Sun - 6 Sat
  const hour = d.getHours();
  return day >= 1 && day <= 5 && hour >= 10 && hour < 13;
}

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "GameDesk by WAGMI — Station Management" },
      {
        name: "description",
        content:
          "Real-time gaming cafe station management dashboard. Track PS5, PC, and Racing Rig sessions with live billing.",
      },
      { property: "og:title", content: "GameDesk by WAGMI" },
      {
        property: "og:description",
        content:
          "Real-time gaming cafe station management dashboard. Track PS5, PC, and Racing Rig sessions with live billing.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: RouteRoot,
});

function RouteRoot() {
  const [authed, setAuthed] = useState(false);
  if (!authed) return <LoginScreen onAuthed={() => setAuthed(true)} />;
  return <Dashboard onLogout={() => setAuthed(false)} />;
}

type DeviceType = "PS5" | "PC" | "Racing Rig";
type Status = "Available" | "Occupied";

interface Station {
  id: string;
  name: string;
  type: DeviceType;
  status: Status;
  customer?: string;
  startedAt?: number; // ms timestamp
  billing?: string;
}

function minutesAgo(mins: number): number {
  return Date.now() - mins * 60 * 1000;
}

const initialStations: Station[] = [
  { id: "1", name: "PS5-1", type: "PS5", status: "Occupied", customer: "Rahul M", startedAt: minutesAgo(45), billing: "Regular 60" },
  { id: "2", name: "PS5-2", type: "PS5", status: "Available" },
  { id: "3", name: "PS5-3", type: "PS5", status: "Occupied", customer: "Priya S", startedAt: minutesAgo(72), billing: "Regular 60" },
  { id: "4", name: "PS5-4", type: "PS5", status: "Available" },
  { id: "5", name: "PC-1", type: "PC", status: "Occupied", customer: "Arjun K", startedAt: minutesAgo(23), billing: "Regular 30" },
  { id: "6", name: "PC-2", type: "PC", status: "Available" },
  { id: "7", name: "PC-3", type: "PC", status: "Available" },
  { id: "8", name: "PC-4", type: "PC", status: "Occupied", customer: "Sneha D", startedAt: minutesAgo(125), billing: "Regular 60" },
  { id: "9", name: "PC-5", type: "PC", status: "Available" },
  { id: "10", name: "PC-6", type: "PC", status: "Available" },
  { id: "11", name: "RIG-1", type: "Racing Rig", status: "Occupied", customer: "Vikram R", startedAt: minutesAgo(38), billing: "Rig Slot 60" },
  { id: "12", name: "RIG-2", type: "Racing Rig", status: "Available" },
];

const FILTERS = ["All", "PS5", "PC", "Racing Rig", "Available", "Occupied"] as const;
type Filter = (typeof FILTERS)[number];

function formatElapsed(startedAt: number, now: number): string {
  const diffMs = Math.max(0, now - startedAt);
  const totalMin = Math.floor(diffMs / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  const s = Math.floor((diffMs % 60000) / 1000);
  if (h > 0) return `${h}h ${m.toString().padStart(2, "0")}m ${s.toString().padStart(2, "0")}s`;
  return `${m}m ${s.toString().padStart(2, "0")}s`;
}

function typeAccent(type: DeviceType) {
  switch (type) {
    case "PS5":
      return {
        icon: Gamepad2,
        dotClass: "bg-station-ps5-accent",
        ringClass: "ring-station-ps5-accent/20",
        tintClass:
          "bg-station-ps5-accent/10 text-station-ps5-accent dark:text-station-ps5-accent/80",
        bgClass: "bg-gradient-to-br from-station-ps5-from to-station-ps5-to",
        borderClass: "border-l-4 border-l-station-ps5-accent",
        label: "PS5",
      };
    case "PC":
      return {
        icon: Monitor,
        dotClass: "bg-station-pc-accent",
        ringClass: "ring-station-pc-accent/20",
        tintClass:
          "bg-station-pc-accent/10 text-station-pc-accent dark:text-station-pc-accent/80",
        bgClass: "bg-gradient-to-br from-station-pc-from to-station-pc-to",
        borderClass: "border-l-4 border-l-station-pc-accent",
        label: "PC",
      };
    case "Racing Rig":
      return {
        icon: Car,
        dotClass: "bg-station-rig-accent",
        ringClass: "ring-station-rig-accent/20",
        tintClass:
          "bg-station-rig-accent/10 text-station-rig-accent dark:text-station-rig-accent/80",
        bgClass: "bg-gradient-to-br from-station-rig-from to-station-rig-to",
        borderClass: "border-l-4 border-l-station-rig-accent",
        label: "Rig",
      };
  }
}

function Dashboard({ onLogout }: { onLogout: () => void }) {
  const [stations, setStations] = useState<Station[]>(initialStations);
  const [filter, setFilter] = useState<Filter>("All");
  const [dark, setDark] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [selected, setSelected] = useState<Station | null>(null);

  const handleStart = (
    stationId: string,
    customer: string,
    billingLabel: string,
    stationName: string,
  ) => {
    setStations((prev) =>
      prev.map((s) =>
        s.id === stationId
          ? {
              ...s,
              status: "Occupied",
              customer,
              startedAt: Date.now(),
              billing: billingLabel,
            }
          : s,
      ),
    );
    setSelected(null);
    toast.success("Session started", {
      description: `${stationName} · ${customer} · ${billingLabel}`,
    });
  };

  const handleEnd = (stationId: string, stationName: string) => {
    setStations((prev) =>
      prev.map((s) =>
        s.id === stationId
          ? {
              ...s,
              status: "Available",
              customer: undefined,
              startedAt: undefined,
              billing: undefined,
            }
          : s,
      ),
    );
    toast.success("Session ended", { description: `${stationName} is now available.` });
  };

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (dark) root.classList.add("dark");
    else root.classList.remove("dark");
  }, [dark]);

  const filtered = useMemo(() => {
    return stations.filter((s) => {
      if (filter === "All") return true;
      if (filter === "Available" || filter === "Occupied") return s.status === filter;
      return s.type === filter;
    });
  }, [stations, filter]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Top nav */}
      <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2">
            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-foreground text-background">
              <Gamepad2 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-base font-semibold tracking-tight">GameDesk</div>
              <div className="text-[10px] uppercase tracking-widest text-muted-foreground">
                by WAGMI
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setDark((d) => !d)}
              aria-label="Toggle dark mode"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            <Avatar className="h-8 w-8">
              <AvatarFallback className="text-xs">WG</AvatarFallback>
            </Avatar>
            <Button
              variant="ghost"
              size="icon"
              onClick={onLogout}
              aria-label="Log out"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight">Stations</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {stations.filter((s) => s.status === "Occupied").length} of {stations.length} in use
          </p>
        </div>

        {/* Filter bar */}
        <div className="mb-6 flex flex-wrap gap-2">
          {FILTERS.map((f) => {
            const active = filter === f;
            return (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={cn(
                  "rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
                  active
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-background text-muted-foreground hover:border-foreground/40 hover:text-foreground",
                )}
              >
                {f}
              </button>
            );
          })}
        </div>

        {/* Grid */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {filtered.map((s) => (
            <StationCard
              key={s.id}
              station={s}
              now={now}
              onClick={() => setSelected(s)}
              onEnd={() => handleEnd(s.id, s.name)}
            />
          ))}
        </div>

        {filtered.length === 0 && (
          <div className="mt-12 text-center text-sm text-muted-foreground">
            No stations match this filter.
          </div>
        )}
      </main>

      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="sm:max-w-lg">
          {selected?.status === "Available" ? (
            <StartSessionForm
              station={selected}
              onCancel={() => setSelected(null)}
              onStart={handleStart}
            />
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Session Details — {selected?.name}</DialogTitle>
              </DialogHeader>
              <div className="py-8 text-center text-sm text-muted-foreground">
                {selected?.customer} · {selected?.billing}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setSelected(null)}>
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StartSessionForm({
  station,
  onCancel,
  onStart,
}: {
  station: Station;
  onCancel: () => void;
  onStart: (id: string, customer: string, billingLabel: string, stationName: string) => void;
}) {
  const isRig = station.type === "Racing Rig";
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [billing, setBilling] = useState<BillingKey>("reg60");
  const [rigSlot, setRigSlot] = useState<RigSlotKey | null>(null);
  const [errors, setErrors] = useState<{ name?: string; slot?: string }>({});
  const happyActive = useMemo(() => isHappyHourActive(), []);

  const submit = () => {
    const next: typeof errors = {};
    if (!name.trim()) next.name = "Customer name is required";
    if (isRig && !rigSlot) next.slot = "Select a slot";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    let label: string;
    if (isRig) {
      const slot = RIG_SLOTS.find((s) => s.key === rigSlot)!;
      label = `Rig ${slot.label}`;
    } else {
      label = BILLING_LABELS[billing];
    }
    onStart(station.id, name.trim(), label, station.name);
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Start Session — {station.name}</DialogTitle>
      </DialogHeader>

      <div className="space-y-5 py-2">
        <div className="space-y-1.5">
          <Label htmlFor="customer-name">
            Customer name <span className="text-destructive">*</span>
          </Label>
          <Input
            id="customer-name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (errors.name) setErrors((p) => ({ ...p, name: undefined }));
            }}
            placeholder="e.g. Rahul M"
            autoFocus
          />
          {errors.name && (
            <p className="text-xs text-destructive">{errors.name}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="customer-phone">
            Phone <span className="text-muted-foreground">(optional)</span>
          </Label>
          <Input
            id="customer-phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+91 …"
            inputMode="tel"
          />
        </div>

        {isRig ? (
          <div className="space-y-2">
            <Label>Select Slot</Label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {RIG_SLOTS.map((slot) => {
                const active = rigSlot === slot.key;
                return (
                  <button
                    key={slot.key}
                    type="button"
                    onClick={() => {
                      setRigSlot(slot.key);
                      if (errors.slot)
                        setErrors((p) => ({ ...p, slot: undefined }));
                    }}
                    className={cn(
                      "flex flex-col items-center justify-center rounded-lg border px-2 py-3 text-xs font-medium transition-colors",
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-foreground hover:border-foreground/40",
                    )}
                  >
                    <span>{slot.label}</span>
                    <span
                      className={cn(
                        "mt-0.5 text-[11px]",
                        active
                          ? "text-primary-foreground/80"
                          : "text-muted-foreground",
                      )}
                    >
                      {slot.price}
                    </span>
                  </button>
                );
              })}
            </div>
            {errors.slot && (
              <p className="text-xs text-destructive">{errors.slot}</p>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <Label>Billing type</Label>
            <RadioGroup
              value={billing}
              onValueChange={(v) => setBilling(v as BillingKey)}
              className="gap-2"
            >
              <label
                htmlFor="bill-reg60"
                className="flex cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2.5 text-sm hover:border-foreground/30"
              >
                <RadioGroupItem id="bill-reg60" value="reg60" />
                <span>Regular (60 min blocks)</span>
              </label>
              <label
                htmlFor="bill-reg30"
                className="flex cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2.5 text-sm hover:border-foreground/30"
              >
                <RadioGroupItem id="bill-reg30" value="reg30" />
                <span>Regular (30 min blocks)</span>
              </label>
              <label
                htmlFor="bill-happy"
                className="flex cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2.5 text-sm hover:border-foreground/30"
              >
                <RadioGroupItem id="bill-happy" value="happy" />
                <span>Happy Hour</span>
                {happyActive && (
                  <Badge className="ml-auto rounded-full border-transparent bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-900 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300">
                    Active
                  </Badge>
                )}
              </label>
            </RadioGroup>
          </div>
        )}
      </div>

      <DialogFooter>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button onClick={submit}>Start Session</Button>
      </DialogFooter>
    </>
  );
}

function StationCard({
  station,
  now,
  onClick,
  onEnd,
}: {
  station: Station;
  now: number;
  onClick: () => void;
  onEnd: () => void;
}) {
  const accent = typeAccent(station.type);
  const Icon = accent.icon;
  const occupied = station.status === "Occupied";

  return (
    <Card
      onClick={onClick}
      className={cn(
        "group relative cursor-pointer overflow-hidden rounded-xl border border-border p-5 shadow-sm transition-all",
        "hover:-translate-y-0.5 hover:shadow-md hover:border-foreground/20",
        accent.bgClass,
        accent.borderClass,
      )}
    >
      <span
        className={cn("absolute inset-x-0 top-0 h-1", accent.dotClass)}
        aria-hidden
      />
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={cn(
              "grid h-9 w-9 shrink-0 place-items-center rounded-lg",
              accent.tintClass,
            )}
          >
            <Icon className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-base font-semibold tracking-tight">
              {station.name}
            </div>
            <div className="text-xs text-muted-foreground">{accent.label}</div>
          </div>
        </div>
        <Badge
          variant="outline"
          className={cn(
            "shrink-0 rounded-full border-transparent px-2.5 py-0.5 text-xs font-medium",
            occupied
              ? "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300"
              : "bg-emerald-100 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-300",
          )}
        >
          <span
            className={cn(
              "mr-1.5 inline-block h-1.5 w-1.5 rounded-full",
              occupied ? "bg-amber-500" : "bg-emerald-500",
            )}
          />
          {station.status}
        </Badge>
      </div>

      {occupied && station.startedAt ? (
        <div className="mt-5 space-y-2.5">
          <div className="flex items-center gap-2 text-sm">
            <UserIcon className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="truncate font-medium">{station.customer}</span>
          </div>
          <div className="flex items-center gap-2 text-sm tabular-nums">
            <Clock className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="font-mono text-foreground">
              {formatElapsed(station.startedAt, now)}
            </span>
          </div>
          <div className="pt-1">
            <span className="inline-flex rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
              {station.billing}
            </span>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="mt-1 w-full text-xs"
            onClick={(e) => {
              e.stopPropagation();
              onEnd();
            }}
          >
            End Session
          </Button>
        </div>
      ) : (
        <div className="mt-5 flex h-[92px] items-center justify-center rounded-lg border border-dashed border-border text-xs text-muted-foreground">
          Tap to start session
        </div>
      )}
    </Card>
  );
}
