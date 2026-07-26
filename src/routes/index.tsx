import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ComponentType } from "react";
import {
  Gamepad2,
  Monitor,
  Car,
  Moon,
  Sun,
  Clock,
  LogOut,
  User as UserIcon,
  LayoutGrid,
  History,
  Calendar,
  Coffee,
  BarChart3,
  Settings,
  Users,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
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
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

type NavKey = "stations" | "sessions" | "bookings" | "fnb" | "analytics" | "settings" | "staff";

interface NavItem {
  key: NavKey;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

const NAV_MAIN: NavItem[] = [
  { key: "stations", label: "Stations", icon: LayoutGrid },
  { key: "sessions", label: "Sessions", icon: History },
  { key: "bookings", label: "Bookings", icon: Calendar },
  { key: "fnb", label: "F&B", icon: Coffee },
  { key: "analytics", label: "Analytics", icon: BarChart3 },
];

const NAV_BOTTOM: NavItem[] = [
  { key: "settings", label: "Settings", icon: Settings },
  { key: "staff", label: "Staff", icon: Users },
];

const PLACEHOLDER_TITLES: Record<Exclude<NavKey, "stations">, string> = {
  sessions: "Session History",
  bookings: "Bookings",
  fnb: "F&B Orders",
  analytics: "Analytics",
  settings: "Settings",
  staff: "Staff",
};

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
  phone?: string;
  startedAt?: number; // ms timestamp
  billing?: string;
}

const RIG_PRICE: Record<string, number> = {
  "Rig 30 min": 130,
  "Rig 1 hr": 250,
  "Rig 1.5 hr": 375,
  "Rig 2 hr": 500,
};

function calcCharge(billing: string | undefined, startedAt: number | undefined, now: number): number {
  if (!billing || !startedAt) return 0;
  if (billing.startsWith("Rig ")) return RIG_PRICE[billing] ?? 0;
  const mins = Math.max(0, (now - startedAt) / 60000);
  if (billing === "Regular 60") return Math.max(1, Math.ceil(mins / 60)) * 250;
  if (billing === "Regular 30") return Math.max(1, Math.ceil(mins / 30)) * 130;
  if (billing === "Happy Hour") return Math.max(1, Math.ceil(mins / 60)) * 100;
  return 0;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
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
  { id: "11", name: "RIG-1", type: "Racing Rig", status: "Occupied", customer: "Vikram R", startedAt: minutesAgo(38), billing: "Rig 1 hr" },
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
  const [activeNav, setActiveNav] = useState<NavKey>("stations");
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const handleStart = (
    stationId: string,
    customer: string,
    phone: string,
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
              phone: phone || undefined,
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
              phone: undefined,
              startedAt: undefined,
              billing: undefined,
            }
          : s,
      ),
    );
    toast.success("Session ended", { description: `${stationName} is now available.` });
  };

  const handleBill = (
    stationId: string,
    stationName: string,
    amount: number,
    method: string,
  ) => {
    handleEnd(stationId, stationName);
    toast.success("Invoice generated", {
      description: `${stationName} · ₹${amount} · ${method}`,
    });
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

  const stationsView = (
    <>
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
    </>
  );

  const handleNavClick = (key: NavKey) => {
    setActiveNav(key);
    setMobileNavOpen(false);
  };

  return (
    <TooltipProvider delayDuration={200}>
      <div className="min-h-screen bg-background text-foreground">
        {/* Top nav */}
        <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur">
          <div className="flex items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="icon"
                className="md:hidden"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open menu"
              >
                <Menu className="h-4 w-4" />
              </Button>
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

        <div className="flex">
          {/* Desktop sidebar */}
          <aside
            className={cn(
              "sticky top-[57px] hidden h-[calc(100vh-57px)] shrink-0 border-r border-border bg-muted/30 transition-[width] duration-200 ease-out md:block",
              sidebarExpanded ? "w-[220px]" : "w-[60px]",
            )}
          >
            <SidebarNav
              expanded={sidebarExpanded}
              onToggle={() => setSidebarExpanded((v) => !v)}
              active={activeNav}
              onSelect={handleNavClick}
            />
          </aside>

          {/* Mobile sidebar via Sheet */}
          <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
            <SheetContent side="left" className="w-[240px] p-0">
              <SidebarNav
                expanded
                mobile
                active={activeNav}
                onSelect={handleNavClick}
              />
            </SheetContent>
          </Sheet>

          <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 sm:py-8">
            <div className="mx-auto max-w-7xl">
              {activeNav === "stations" ? (
                stationsView
              ) : (
                <PlaceholderView title={PLACEHOLDER_TITLES[activeNav]} />
              )}
            </div>
          </main>
        </div>


      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="sm:max-w-lg">
          {selected?.status === "Available" ? (
            <StartSessionForm
              station={selected}
              onCancel={() => setSelected(null)}
              onStart={handleStart}
            />
          ) : selected ? (
            <SessionDetails
              key={selected.id}
              station={selected}
              now={now}
              onClose={() => setSelected(null)}
              onCancelSession={() => {
                handleEnd(selected.id, selected.name);
                setSelected(null);
              }}
              onBill={(amount, method) => {
                handleBill(selected.id, selected.name, amount, method);
                setSelected(null);
              }}
            />
          ) : null}
        </DialogContent>
        </Dialog>
      </div>
    </TooltipProvider>
  );
}

function SidebarNav({
  expanded,
  mobile = false,
  onToggle,
  active,
  onSelect,
}: {
  expanded: boolean;
  mobile?: boolean;
  onToggle?: () => void;
  active: NavKey;
  onSelect: (key: NavKey) => void;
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
        {NAV_MAIN.map((item) => (
          <SidebarItem
            key={item.key}
            item={item}
            expanded={expanded}
            active={active === item.key}
            onClick={() => onSelect(item.key)}
          />
        ))}
      </div>

      <div className="my-2 mx-2 border-t border-border" />

      <div className="space-y-1 px-2">
        {NAV_BOTTOM.map((item) => (
          <SidebarItem
            key={item.key}
            item={item}
            expanded={expanded}
            active={active === item.key}
            onClick={() => onSelect(item.key)}
          />
        ))}
      </div>
    </nav>
  );
}

function SidebarItem({
  item,
  expanded,
  active,
  onClick,
}: {
  item: NavItem;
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
        "flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors",
        expanded ? "justify-start" : "justify-center",
        active
          ? "bg-primary/10 text-primary"
          : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
      aria-label={item.label}
      aria-current={active ? "page" : undefined}
    >
      <Icon className="h-4 w-4 shrink-0" />
      {expanded && <span className="truncate">{item.label}</span>}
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

function PlaceholderView({ title }: { title: string }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">Coming Soon</p>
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
  onStart: (id: string, customer: string, phone: string, billingLabel: string, stationName: string) => void;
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
    onStart(station.id, name.trim(), phone.trim(), label, station.name);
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

type PayMethod = "Cash" | "UPI" | "Free";

function SessionDetails({
  station,
  now,
  onClose,
  onCancelSession,
  onBill,
}: {
  station: Station;
  now: number;
  onClose: () => void;
  onCancelSession: () => void;
  onBill: (amount: number, method: PayMethod) => void;
}) {
  const [view, setView] = useState<"details" | "bill">("details");
  const [method, setMethod] = useState<PayMethod>("Cash");
  const charge = calcCharge(station.billing, station.startedAt, now);
  const finalAmount = method === "Free" ? 0 : charge;

  return (
    <div className="relative overflow-hidden">
      {view === "details" ? (
        <div className="animate-fade-in">
          <DialogHeader>
            <div className="flex items-center gap-2">
              <DialogTitle>Session Details — {station.name}</DialogTitle>
              <Badge className="rounded-full border-transparent bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900 hover:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-300">
                In Progress
              </Badge>
            </div>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-x-6 gap-y-4 py-4">
            <InfoField label="Customer" value={station.customer ?? "—"} />
            <InfoField label="Phone" value={station.phone || "—"} />
            <InfoField
              label="Started"
              value={station.startedAt ? formatTime(station.startedAt) : "—"}
            />
            <InfoField
              label="Duration"
              value={
                station.startedAt ? formatElapsed(station.startedAt, now) : "—"
              }
              mono
            />
            <InfoField label="Billing" value={station.billing ?? "—"} />
            <InfoField label="Estimated charge" value={`₹${charge}`} />
          </div>

          <div className="border-t border-border pt-4">
            <div className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              F&B Orders
            </div>
            <div className="rounded-lg border border-dashed border-border py-6 text-center text-sm text-muted-foreground">
              No orders
            </div>
          </div>

          <DialogFooter className="mt-4 gap-2 sm:justify-between">
            <Button variant="ghost" onClick={onClose}>
              Swap Station
            </Button>
            <div className="flex gap-2">
              <Button
                variant="ghost"
                onClick={onCancelSession}
                className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                Cancel Session
              </Button>
              <Button onClick={() => setView("bill")}>Stop & Bill</Button>
            </div>
          </DialogFooter>
        </div>
      ) : (
        <div className="animate-fade-in">
          <DialogHeader>
            <DialogTitle>Stop & Bill — {station.name}</DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="rounded-lg border border-border bg-muted/40 p-4">
              <div className="grid grid-cols-2 gap-y-2 text-sm">
                <span className="text-muted-foreground">Duration</span>
                <span className="text-right font-mono tabular-nums">
                  {station.startedAt ? formatElapsed(station.startedAt, now) : "—"}
                </span>
                <span className="text-muted-foreground">Billing</span>
                <span className="text-right font-medium">{station.billing}</span>
                <span className="text-muted-foreground">Total</span>
                <span className="text-right text-lg font-semibold">
                  ₹{finalAmount}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Payment method</Label>
              <div className="flex gap-2">
                {(["Cash", "UPI", "Free"] as const).map((m) => {
                  const active = method === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMethod(m)}
                      className={cn(
                        "flex-1 rounded-full border px-4 py-2 text-sm font-medium transition-colors",
                        active
                          ? "border-foreground bg-foreground text-background"
                          : "border-border bg-background text-muted-foreground hover:border-foreground/40 hover:text-foreground",
                      )}
                    >
                      {m}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:justify-between">
            <Button variant="ghost" onClick={() => setView("details")}>
              Back
            </Button>
            <Button onClick={() => onBill(finalAmount, method)}>
              Confirm & Generate Invoice
            </Button>
          </DialogFooter>
        </div>
      )}
    </div>
  );
}

function InfoField({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="min-w-0">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">
        {label}
      </div>
      <div
        className={cn(
          "mt-1 truncate text-sm font-semibold text-foreground",
          mono && "font-mono tabular-nums",
        )}
      >
        {value}
      </div>
    </div>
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

function LoginScreen({ onAuthed }: { onAuthed: () => void }) {
  const [digits, setDigits] = useState<string[]>(["", "", "", ""]);
  const inputs = useRef<Array<HTMLInputElement | null>>([]);

  const setDigit = (i: number, v: string) => {
    const clean = v.replace(/\D/g, "").slice(-1);
    setDigits((prev) => {
      const next = [...prev];
      next[i] = clean;
      return next;
    });
    if (clean && i < 3) inputs.current[i + 1]?.focus();
  };

  const handleKey = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !digits[i] && i > 0) {
      inputs.current[i - 1]?.focus();
    }
  };

  const pinComplete = digits.every((d) => d !== "");

  const handleGoogle = () => {
    toast.success("Signed in with Google");
    onAuthed();
  };

  const handlePin = () => {
    if (!pinComplete) {
      toast.error("Enter a 4-digit PIN");
      return;
    }
    toast.success("Logged in");
    onAuthed();
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-muted/40 to-background px-4 py-10 flex items-center justify-center">
      <div className="w-full max-w-md animate-fade-in">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-xl bg-foreground text-background">
            <Gamepad2 className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">GameDesk</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Gaming Cafe Management, Simplified.
          </p>
        </div>

        <Card className="rounded-2xl border border-border p-6 shadow-sm sm:p-8">
          <button
            onClick={handleGoogle}
            className="flex w-full items-center justify-center gap-3 rounded-lg border border-border bg-white px-4 py-2.5 text-sm font-medium text-slate-800 shadow-sm transition-colors hover:bg-slate-50"
          >
            <GoogleGlyph />
            <span>Sign in with Google</span>
          </button>

          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-border" />
            <span className="text-xs uppercase tracking-widest text-muted-foreground">
              or
            </span>
            <div className="h-px flex-1 bg-border" />
          </div>

          <div className="space-y-3">
            <Label className="text-sm">Staff PIN Login</Label>
            <div className="flex gap-2">
              {digits.map((d, i) => (
                <input
                  key={i}
                  ref={(el) => {
                    inputs.current[i] = el;
                  }}
                  value={d ? "•" : ""}
                  onChange={(e) => {
                    const raw = e.target.value.replace("•", "");
                    setDigit(i, raw);
                  }}
                  onKeyDown={(e) => handleKey(i, e)}
                  onFocus={(e) => e.target.select()}
                  inputMode="numeric"
                  maxLength={1}
                  aria-label={`PIN digit ${i + 1}`}
                  className="h-14 w-full rounded-lg border border-border bg-background text-center text-2xl font-semibold tabular-nums outline-none transition-colors focus:border-foreground/60 focus:ring-2 focus:ring-foreground/10"
                />
              ))}
            </div>
            <Button className="mt-2 w-full" onClick={handlePin}>
              Login
            </Button>
          </div>
        </Card>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Don't have an account? Contact your cafe admin
        </p>
      </div>
    </div>
  );
}

function GoogleGlyph() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.8 32.3 29.3 35.5 24 35.5c-6.4 0-11.5-5.1-11.5-11.5S17.6 12.5 24 12.5c2.9 0 5.6 1.1 7.6 2.9l5.7-5.7C33.6 6.3 29 4.5 24 4.5 13.2 4.5 4.5 13.2 4.5 24S13.2 43.5 24 43.5 43.5 34.8 43.5 24c0-1.2-.1-2.3-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.6 19 12.5 24 12.5c2.9 0 5.6 1.1 7.6 2.9l5.7-5.7C33.6 6.3 29 4.5 24 4.5 16.3 4.5 9.7 8.9 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 43.5c5 0 9.5-1.7 12.9-4.6l-6-5.1c-2 1.4-4.4 2.2-6.9 2.2-5.3 0-9.8-3.2-11.3-7.9l-6.6 5.1C9.6 39 16.2 43.5 24 43.5z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.1-4 5.5l6 5.1c-.4.4 6.7-4.9 6.7-14.6 0-1.2-.1-2.3-.4-3.5z" />
    </svg>
  );
}
