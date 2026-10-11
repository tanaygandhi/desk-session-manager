import { useEffect, useState, type ComponentType } from "react";
import {
  Gamepad2,
  LayoutGrid,
  Settings,
  Receipt,
  Scissors,
  Building2,
  Heart,
  Wrench,
  Check,
} from "lucide-react";
import { toast } from "sonner";
import { DEFAULT_CAFE_PROFILE } from "@/components/settings-tabs";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/features/auth/auth-provider";
import { provisionTenant } from "@/features/onboarding/provision";
import { StationSetupStep } from "@/features/onboarding/station-setup";
import * as settingsApi from "@/features/settings/api";
import { type Service } from "@/features/services/types";
import { Dashboard } from "@/features/dashboard/dashboard";
import { type Station } from "@/features/stations/model";
import { ownerStepError, type OwnerField } from "./validate";
import { branchLabel, createBranch } from "@/features/branches/api";
import { setActiveBranch } from "@/features/branches/active-branch";
import { useBranches } from "@/features/branches/branches-context";

// ============ Onboarding Wizard ============

type BizKey = "gaming" | "barber" | "coworking" | "spa" | "repair" | "other";

interface BizType {
  key: BizKey;
  title: string;
  desc: string;
  icon: ComponentType<{ className?: string }>;
  accent: string; // tailwind text color
  ring: string; // tailwind ring color
  billingMode: "time" | "service" | "custom";
  tagline: string;
  stations: { name: string; type: string }[];
  types: string[];
}

const BIZ_TYPES: BizType[] = [
  {
    key: "gaming",
    title: "Gaming Cafe",
    desc: "PCs, consoles, racing rigs — bill by time",
    icon: Gamepad2,
    accent: "text-blue-500",
    ring: "ring-blue-500/40",
    billingMode: "time",
    tagline: "Manage your stations, sessions, and billing — all in one place",
    stations: [
      { name: "PS5-1", type: "PS5" },
      { name: "PS5-2", type: "PS5" },
      { name: "PC-1", type: "PC" },
      { name: "PC-2", type: "PC" },
      { name: "PC-3", type: "PC" },
      { name: "RIG-1", type: "Racing Rig" },
    ],
    types: ["PS5", "PC", "Racing Rig"],
  },
  {
    key: "barber",
    title: "Barbershop / Salon",
    desc: "Chairs and stations — bill by service",
    icon: Scissors,
    accent: "text-pink-500",
    ring: "ring-pink-500/40",
    billingMode: "service",
    tagline: "Track chairs, services, and stylists — bill in seconds",
    stations: [
      { name: "Chair 1", type: "Chair" },
      { name: "Chair 2", type: "Chair" },
      { name: "Chair 3", type: "Chair" },
      { name: "Chair 4", type: "Chair" },
    ],
    types: ["Chair"],
  },
  {
    key: "coworking",
    title: "Coworking Space",
    desc: "Desks, meeting rooms — bill by time",
    icon: Building2,
    accent: "text-emerald-500",
    ring: "ring-emerald-500/40",
    billingMode: "time",
    tagline: "Hot desks, meeting rooms, and members — one clean dashboard",
    stations: [
      { name: "Desk 1", type: "Desk" },
      { name: "Desk 2", type: "Desk" },
      { name: "Desk 3", type: "Desk" },
      { name: "Meeting Room 1", type: "Meeting Room" },
    ],
    types: ["Desk", "Meeting Room"],
  },
  {
    key: "spa",
    title: "Spa / Wellness",
    desc: "Treatment rooms — bill by service",
    icon: Heart,
    accent: "text-rose-500",
    ring: "ring-rose-500/40",
    billingMode: "service",
    tagline: "Rooms, therapists, and treatments — booking made simple",
    stations: [
      { name: "Room 1", type: "Treatment Room" },
      { name: "Room 2", type: "Treatment Room" },
      { name: "Room 3", type: "Treatment Room" },
    ],
    types: ["Treatment Room"],
  },
  {
    key: "repair",
    title: "Repair Shop",
    desc: "Service bays — bill by service",
    icon: Wrench,
    accent: "text-amber-500",
    ring: "ring-amber-500/40",
    billingMode: "service",
    tagline: "Bays, jobs, and invoices — from intake to pickup",
    stations: [
      { name: "Bay 1", type: "Service Bay" },
      { name: "Bay 2", type: "Service Bay" },
      { name: "Bay 3", type: "Service Bay" },
    ],
    types: ["Service Bay"],
  },
  {
    key: "other",
    title: "Other",
    desc: "Custom station-based business",
    icon: LayoutGrid,
    accent: "text-violet-500",
    ring: "ring-violet-500/40",
    billingMode: "custom",
    tagline: "Build billing your way — flexible stations for any business",
    stations: [
      { name: "Station 1", type: "Station" },
      { name: "Station 2", type: "Station" },
      { name: "Station 3", type: "Station" },
    ],
    types: ["Station"],
  },
];

// India only for now (2026-09-29): the app runs on India time and +91 phones.
const WIZ_COUNTRIES = [
  {
    code: "IN",
    label: "India",
    currency: "INR",
    taxRate: "18",
    taxLabel: "GST",
  },
] as const;

/** tenants.currency holds the symbol the app prints (default "₹"). */
const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: "₹",
  USD: "$",
  GBP: "£",
  AED: "AED",
  SGD: "S$",
  AUD: "A$",
  CAD: "C$",
  EUR: "€",
  JPY: "¥",
  BRL: "R$",
};

const WIZ_STEPS = [
  { n: 1, label: "You" },
  { n: 2, label: "Business" },
  { n: 3, label: "Customize" },
  { n: 4, label: "Stations" },
  { n: 5, label: "Done" },
];

/** "Add branch" (Settings → Branches): the same flow, step 1 picks the setup. */
const BRANCH_STEPS = [
  { n: 1, label: "Setup" },
  { n: 2, label: "Branch" },
  { n: 3, label: "Customize" },
  { n: 4, label: "Stations" },
  { n: 5, label: "Done" },
];

const isBizKey = (v: string | null | undefined): v is BizKey => BIZ_TYPES.some((b) => b.key === v);

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function initialsOf(value: string): string {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
}

export function OnboardingWizard({
  onDone,
  mode = "owner",
  onCancel,
}: {
  onDone: () => void;
  /** "branch": adding a branch to an existing business (owner already known). */
  mode?: "owner" | "branch";
  onCancel?: () => void;
}) {
  const [step, setStep] = useState(1);
  const branchMode = mode === "branch";
  const steps = branchMode ? BRANCH_STEPS : WIZ_STEPS;

  // Branch mode — step 1: duplicate an existing branch's setup, or start fresh.
  const { branches, current: currentBranch, refresh: refreshBranches } = useBranches();
  const [setupChoice, setSetupChoice] = useState<"copy" | "fresh">("copy");
  const [copyFrom, setCopyFrom] = useState<string>(currentBranch?.id ?? "");
  const source = branches?.find((b) => b.id === copyFrom) ?? currentBranch ?? null;
  const copying = branchMode && setupChoice === "copy" && Boolean(source);
  const [createdSlug, setCreatedSlug] = useState("");

  // Step 1 — owner
  const [ownerName, setOwnerName] = useState("");
  const [email, setEmail] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [authProvider, setAuthProvider] = useState<string>("email");
  const [phone, setPhone] = useState("");
  // Step 1 problem, shown under the field it belongs to.
  const [ownerError, setOwnerErrorState] = useState<{ field: OwnerField; message: string } | null>(
    null,
  );
  const clearOwnerError = (field: OwnerField) =>
    setOwnerErrorState((e) => (e?.field === field ? null : e));
  // Google sign-ups never saw the sign-up form's Terms checkbox, yet creating
  // the business records terms_accepted_at -- so they accept here, first.
  const [termsAccepted, setTermsAccepted] = useState(false);
  const needsTerms = authProvider !== "email";

  // Step 2 — business
  const [bizKey, setBizKey] = useState<BizKey | null>(null);
  const [bizName, setBizName] = useState("");
  const [nameError, setNameError] = useState("");

  // Step 3 — customization (defaults: India)
  const [country, setCountry] = useState("IN");
  const [currency, setCurrency] = useState("INR");
  const [taxRate, setTaxRate] = useState("18");
  const [taxLabel, setTaxLabel] = useState("GST");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [creating, setCreating] = useState(false);
  const { user: authUser, refreshProfile } = useAuth();

  const biz = bizKey ? BIZ_TYPES.find((b) => b.key === bizKey)! : null;

  const countryInfo = WIZ_COUNTRIES.find((c) => c.code === country) ?? WIZ_COUNTRIES[0];
  const pct = (step / steps.length) * 100;
  const firstName = ownerName.trim().split(/\s+/)[0] || "there";

  // Prefill identity from the signed-in Google account when available.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data } = await supabase.auth.getUser();
        const user = data?.user;
        if (cancelled || !user) return;
        const meta = (user.user_metadata ?? {}) as Record<string, string>;
        if (meta.full_name || meta.name) setOwnerName(meta.full_name || meta.name);
        if (user.email) setEmail(user.email);
        if (meta.avatar_url || meta.picture) setAvatarUrl(meta.avatar_url || meta.picture);
        setAuthProvider(user.app_metadata?.provider ?? "email");
      } catch (err) {
        console.warn("[Supabase] Onboarding profile prefill failed:", (err as Error)?.message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const applyCountry = (code: string) => {
    const info = WIZ_COUNTRIES.find((c) => c.code === code) ?? WIZ_COUNTRIES[0];
    setCountry(info.code);
    setCurrency(info.currency);
    setTaxRate(info.taxRate);
    setTaxLabel(info.taxLabel);
  };

  const goNext = () => {
    if (step === 1 && branchMode) {
      // A copy keeps the source's business type (its stations and prices are for it).
      if (copying && source)
        setBizKey(isBizKey(source.businessType) ? source.businessType : "other");
      setStep(2);
      return;
    }
    if (step === 1) {
      const problem = ownerStepError({ name: ownerName, phone, needsTerms, termsAccepted });
      setOwnerErrorState(problem);
      if (problem) return;
      setStep(2);
      return;
    }
    if (step === 2) {
      if (!bizKey) return;
      if (!bizName.trim()) {
        setNameError(branchMode ? "Branch name is required" : "Business name is required");
        return;
      }
      setNameError("");
      if (!slugTouched) setSlug(slugify(bizName));
      setStep(3);
      return;
    }
    if (step === 3) {
      void (branchMode ? createNewBranch() : createBusiness());
    }
  };

  const goBack = () => {
    if (step === 1 && branchMode) onCancel?.();
    else setStep((s) => Math.max(1, s - 1));
  };

  /**
   * Branch mode: creates the branch (copying the chosen branch's setup, or the
   * starter setup), then moves this tab into it so the station step and the
   * rest of the app work on the new branch.
   */
  const createNewBranch = async () => {
    if (creating) return;
    setCreating(true);
    try {
      const id = await createBranch({
        name: bizName.trim(),
        businessType: bizKey ?? "other",
        billingMode: biz?.billingMode === "service" ? "service" : "time",
        copyFrom: copying && source ? source.id : null,
      });
      // The list must know the new branch before this tab moves into it.
      await refreshBranches();
      setActiveBranch(id);
      // A copy already has the source's tax and currency; a fresh branch takes step 3's.
      if (!copying) await saveWizardSettings();
      try {
        setCreatedSlug(String((await settingsApi.fetchTenant())?.slug ?? ""));
      } catch {
        // only shown on the summary
      }
      setStep(4);
    } catch (err) {
      console.error("[Branches] Adding a branch failed:", err);
      toast.error("Couldn't add the branch", {
        description: (err as Error)?.message ?? "Please try again.",
      });
    } finally {
      setCreating(false);
    }
  };

  /** Creates the tenant + seeds defaults, then advances to the success step. */
  const createBusiness = async () => {
    if (creating) return;
    setCreating(true);
    try {
      if (authUser?.id) {
        await provisionTenant({
          userId: authUser.id,
          businessName: bizName.trim(),
          businessType: bizKey ?? "other",
          // The country used to be saved as the city ("India").
          city: null,
          billingMode: biz?.billingMode === "service" ? "service" : "time",
        });
        await saveOwnerName(authUser.id);
        await refreshProfile();
        await saveWizardSettings();
      }
      setStep(4);
    } catch (err) {
      console.error("[Onboarding] Business setup failed:", err);
      // The RPC may have actually succeeded server-side (e.g. on a slow/timeout
      // response) — re-fetch the profile and check whether a tenant_id now
      // exists. If it does, treat this as success instead of leaving the user
      // stuck on an error screen with an already-created business.
      let recovered = false;
      if (authUser?.id) {
        try {
          const profile = await refreshProfile();
          if (profile?.tenant_id) {
            recovered = true;
            setStep(4);
          }
        } catch {
          // refresh itself failed — fall through to the error toast below
        }
      }
      if (!recovered) {
        toast.error("Couldn't set up your business", {
          description: (err as Error)?.message ?? "Please try again.",
        });
      }
    } finally {
      setCreating(false);
    }
  };

  /**
   * Step 1's "Your name" (QA 2026-09-29): it was collected and never saved, so
   * the avatar and Staff page kept the sign-up / Google name. Saved on the
   * profile (Staff page) and the login account (avatar, account menu). The
   * business already exists by now, so a failure here only logs.
   */
  const saveOwnerName = async (userId: string) => {
    const name = ownerName.trim();
    if (!name) return;
    const [profileRes, accountRes] = await Promise.all([
      supabase.from("profiles").update({ display_name: name }).eq("id", userId),
      supabase.auth.updateUser({ data: { full_name: name } }),
    ]);
    if (profileRes.error || accountRes.error)
      console.warn(
        "[Onboarding] Saving the owner's name failed:",
        profileRes.error?.message ?? accountRes.error?.message,
      );
  };

  /**
   * Save what steps 1 and 3 ask for (audit H4). Currency, tax rate/label and the
   * owner's phone used to be collected and dropped, so every venue billed in ₹
   * at 18% GST whatever it chose. The business already exists by now, so a
   * failure here only warns.
   */
  const saveWizardSettings = async () => {
    try {
      const tenant = await settingsApi.fetchTenant();
      if (!tenant) return;
      const rate = Math.max(0, Number(taxRate) || 0);
      await settingsApi.saveTenantProfile({
        ...settingsApi.tenantToProfile(tenant, DEFAULT_CAFE_PROFILE),
        currency: CURRENCY_SYMBOLS[currency] ?? currency,
        taxEnabled: rate > 0,
        taxRate: rate,
        taxLabel: taxLabel.trim() || "Tax",
        contactPhone: phone ? `+91 ${phone}` : "",
      });
    } catch (err) {
      console.warn("[Onboarding] Saving tax/currency failed:", (err as Error)?.message);
      toast.warning("Your business is set up, but tax and currency weren't saved", {
        description: "Please set them in Settings → Business Profile.",
      });
    }
  };

  const skipCustomize = () => {
    applyCountry("IN");
    if (!slugTouched) setSlug(slugify(bizName));
    void (branchMode ? createNewBranch() : createBusiness());
  };

  const finish = () => {
    if (branchMode)
      toast.success(`${bizName} is ready`, { description: "You're now in this branch." });
    else
      toast.success(`Welcome to BYOB, ${bizName}!`, {
        description: `${countryInfo.label} · ₹ ${currency} · India time`,
      });
    onDone();
  };

  return (
    <div className="min-h-screen w-full bg-gradient-to-b from-muted/30 to-background px-4 py-8 sm:py-12">
      <div className="mx-auto w-full max-w-[720px]">
        {/* Brand */}
        <div className="mb-8 flex items-center gap-2">
          <div className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-primary-foreground">
            <Receipt className="h-4 w-4" />
          </div>
          <div className="text-lg font-bold tracking-tight">BYOB</div>
          {branchMode && (
            <>
              <span className="text-sm text-muted-foreground">· Add a branch</span>
              {step < 4 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="ml-auto text-muted-foreground"
                  onClick={onCancel}
                >
                  Cancel
                </Button>
              )}
            </>
          )}
        </div>

        {/* Numbered step indicator */}
        <div className="mb-3 flex items-center justify-between">
          {steps.map((s, i) => {
            const done = step > s.n;
            const active = step === s.n;
            return (
              <div key={s.n} className="flex flex-1 items-center gap-2 last:flex-none">
                <div className="flex items-center gap-2">
                  <div
                    className={cn(
                      "grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-semibold transition-colors",
                      done || active
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {done ? <Check className="h-3.5 w-3.5" /> : s.n}
                  </div>
                  <span
                    className={cn(
                      "hidden text-xs font-medium sm:block",
                      active ? "text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {s.label}
                  </span>
                </div>
                {i < steps.length - 1 && (
                  <div
                    className={cn("mx-2 h-px flex-1", step > s.n ? "bg-primary" : "bg-border")}
                  />
                )}
              </div>
            );
          })}
        </div>
        <div className="mb-10 h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-all duration-500 ease-out"
            style={{ width: `${pct}%` }}
          />
        </div>

        <div key={step} className="animate-fade-in">
          {/* Step 1 (branch) — Setup */}
          {step === 1 && branchMode && (
            <div>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Add a branch</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Each branch has its own stations, prices, staff, bills and invoice numbers.
              </p>
              <div className="mt-8 grid gap-3" role="radiogroup" aria-label="Branch setup">
                {source && (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={setupChoice === "copy"}
                    onClick={() => setSetupChoice("copy")}
                    className={cn(
                      "rounded-xl border bg-card p-4 text-left shadow-sm transition-colors",
                      setupChoice === "copy"
                        ? "border-primary ring-2 ring-primary/30"
                        : "border-border hover:border-foreground/20",
                    )}
                  >
                    <div className="text-sm font-semibold [overflow-wrap:anywhere]">
                      Duplicate your existing setup at {branchLabel(source)}
                    </div>
                    <div className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      Copies stations, rate cards, services, menu, membership plans, modules, tax
                      and opening hours. Customers, bills, staff PINs, stock and the booking link
                      aren&apos;t copied.
                    </div>
                  </button>
                )}
                {setupChoice === "copy" && branches && branches.length > 1 && (
                  <div className="space-y-1.5 pl-1">
                    <Label htmlFor="copy-from">Copy from</Label>
                    <Select value={copyFrom} onValueChange={setCopyFrom}>
                      <SelectTrigger id="copy-from" className="h-11">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {branches.map((b) => (
                          <SelectItem key={b.id} value={b.id}>
                            {branchLabel(b)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <button
                  type="button"
                  role="radio"
                  aria-checked={setupChoice === "fresh"}
                  onClick={() => setSetupChoice("fresh")}
                  className={cn(
                    "rounded-xl border bg-card p-4 text-left shadow-sm transition-colors",
                    setupChoice === "fresh"
                      ? "border-primary ring-2 ring-primary/30"
                      : "border-border hover:border-foreground/20",
                  )}
                >
                  <div className="text-sm font-semibold">Start fresh</div>
                  <div className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    Starter stations and prices for the business type you pick, like a new venue.
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* Step 1 — You */}
          {step === 1 && !branchMode && (
            <div>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                Let's start with you
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                We'll use this for your account, receipts, and notifications.
              </p>

              <div className="mt-8 space-y-4">
                <div className="flex items-center gap-4 rounded-xl border border-border bg-card p-4 shadow-sm">
                  <Avatar className="h-14 w-14">
                    {avatarUrl && <AvatarImage src={avatarUrl} alt={ownerName} />}
                    <AvatarFallback className="text-sm font-semibold">
                      {initialsOf(ownerName)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">{email}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {authProvider === "google" ? "Verified via Google" : "Verified via email"} —
                      used for login and notifications
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="owner-name">Your name</Label>
                  <Input
                    id="owner-name"
                    value={ownerName}
                    onChange={(e) => {
                      setOwnerName(e.target.value);
                      clearOwnerError("name");
                    }}
                    maxLength={80}
                    className="h-11"
                    placeholder="Full name"
                    aria-invalid={ownerError?.field === "name"}
                  />
                  {ownerError?.field === "name" && (
                    <p className="text-xs text-destructive">{ownerError.message}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="owner-phone">Phone number</Label>
                  <div className="flex items-center gap-2">
                    <span className="grid h-11 w-14 shrink-0 place-items-center rounded-md border border-input bg-muted text-sm font-medium text-muted-foreground">
                      +91
                    </span>
                    <Input
                      id="owner-phone"
                      value={phone}
                      inputMode="numeric"
                      maxLength={10}
                      onChange={(e) => {
                        setPhone(e.target.value.replace(/\D/g, "").slice(0, 10));
                        clearOwnerError("phone");
                      }}
                      className="h-11"
                      placeholder="9876543210"
                      aria-invalid={ownerError?.field === "phone"}
                    />
                  </div>
                  {ownerError?.field === "phone" && (
                    <p className="text-xs text-destructive">{ownerError.message}</p>
                  )}
                </div>

                {needsTerms && (
                  <div className="flex items-start gap-2 pt-1">
                    <Checkbox
                      id="owner-terms"
                      checked={termsAccepted}
                      onCheckedChange={(v) => {
                        setTermsAccepted(v === true);
                        clearOwnerError("terms");
                      }}
                      className="mt-0.5"
                    />
                    <Label
                      htmlFor="owner-terms"
                      className="text-xs font-normal leading-relaxed text-muted-foreground"
                    >
                      I agree to BYOB&apos;s{" "}
                      <a
                        href="/terms"
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-foreground hover:underline"
                      >
                        Terms &amp; Conditions
                      </a>
                    </Label>
                  </div>
                )}

                {ownerError?.field === "terms" && (
                  <p className="text-xs text-destructive">{ownerError.message}</p>
                )}
              </div>
            </div>
          )}

          {/* Step 2 — Business */}
          {step === 2 && (
            <div>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                {branchMode ? "Name your branch" : "Tell us about your business"}
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {copying && source
                  ? `Same type as ${branchLabel(source)}, so its stations and prices fit.`
                  : "Pick one — we'll set up sensible defaults you can tweak later."}
              </p>
              <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
                {BIZ_TYPES.map((b) => {
                  const Icon = b.icon;
                  const selected = bizKey === b.key;
                  const locked = copying && !selected;
                  return (
                    <button
                      key={b.key}
                      onClick={() => setBizKey(b.key)}
                      disabled={locked}
                      className={cn(
                        "group relative flex h-full flex-col items-start rounded-xl border bg-card p-4 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md",
                        selected
                          ? "border-primary ring-2 ring-primary/30"
                          : "border-border hover:border-foreground/20",
                        locked && "pointer-events-none opacity-40",
                      )}
                    >
                      {selected && (
                        <div className="absolute right-3 top-3 grid h-5 w-5 place-items-center rounded-full bg-primary text-primary-foreground">
                          <Check className="h-3 w-3" />
                        </div>
                      )}
                      <div
                        className={cn(
                          "mb-3 grid h-10 w-10 place-items-center rounded-lg bg-muted",
                          b.accent,
                        )}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="text-sm font-semibold">{b.title}</div>
                      <div className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        {b.desc}
                      </div>
                    </button>
                  );
                })}
              </div>

              {biz && (
                <div className="mt-6 animate-fade-in space-y-1.5">
                  <Label htmlFor="biz-name">{branchMode ? "Branch name" : "Business name"}</Label>
                  <Input
                    id="biz-name"
                    value={bizName}
                    maxLength={80}
                    onChange={(e) => {
                      setBizName(e.target.value);
                      if (!slugTouched) setSlug(slugify(e.target.value));
                    }}
                    placeholder={
                      branchMode
                        ? "e.g. Indiranagar"
                        : `e.g. ${biz.title === "Other" ? "My Business" : biz.title}`
                    }
                    className="h-11"
                  />
                  <p className="text-xs text-muted-foreground">
                    {branchMode
                      ? `Shown on the branch switcher. Bills keep your business name${
                          currentBranch ? ` (${currentBranch.name})` : ""
                        }; change either in Settings → Business Profile.`
                      : biz.tagline}
                  </p>
                  {nameError && <p className="text-xs text-destructive">{nameError}</p>}
                </div>
              )}
            </div>
          )}

          {/* Step 3 — Customize */}
          {step === 3 && (
            <div>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                    Customize your setup
                  </h1>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Optional — you can change any of this later in Settings.
                  </p>
                </div>
                <Button variant="ghost" onClick={skipCustomize} className="text-muted-foreground">
                  Skip for now
                </Button>
              </div>

              <div className="mt-8 space-y-4">
                {/* India only for now: the app runs on India time, bills in ₹ and
                    validates +91 numbers. Other countries come back when that's supported. */}
                <div className="rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-sm">
                  <div className="font-medium">India · ₹ INR · India time (IST)</div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    BYOB currently supports businesses in India.
                  </div>
                </div>

                {copying && source && (
                  <div className="rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-sm [overflow-wrap:anywhere]">
                    <div className="font-medium">
                      Tax and settings copied from {branchLabel(source)}
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      Tax, GSTIN, opening hours, happy hour and loyalty rules match{" "}
                      {branchLabel(source)}. Change them for this branch in Settings → Business
                      Profile.
                    </div>
                  </div>
                )}

                {!branchMode && (
                  <div className="space-y-1.5">
                    <Label htmlFor="wiz-slug">Workspace URL</Label>
                    <div className="flex items-center gap-2">
                      <span className="grid h-11 shrink-0 place-items-center rounded-md border border-input bg-muted px-3 text-sm font-medium text-muted-foreground">
                        getbyob.com/
                      </span>
                      <Input
                        id="wiz-slug"
                        value={slug}
                        maxLength={40}
                        onChange={(e) => {
                          setSlugTouched(true);
                          setSlug(slugify(e.target.value));
                        }}
                        className="h-11"
                        placeholder="my-business"
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Your public booking link will use this slug.
                    </p>
                  </div>
                )}

                {!copying && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="wiz-tax-rate">Tax rate (%)</Label>
                      <Input
                        id="wiz-tax-rate"
                        value={taxRate}
                        inputMode="numeric"
                        onChange={(e) =>
                          setTaxRate(e.target.value.replace(/[^\d.]/g, "").slice(0, 5))
                        }
                        className="h-11"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="wiz-tax-label">Tax label</Label>
                      <Input
                        id="wiz-tax-label"
                        value={taxLabel}
                        maxLength={24}
                        onChange={(e) => setTaxLabel(e.target.value)}
                        className="h-11"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Step 4 — Your Stations */}
          {step === 4 && <StationSetupStep onContinue={() => setStep(5)} />}

          {/* Step 5 (branch) — Summary */}
          {step === 5 && branchMode && (
            <div className="text-center">
              <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-500/15 text-emerald-500 animate-scale-in">
                <Check className="h-8 w-8" strokeWidth={3} />
              </div>
              <h1 className="mt-6 text-2xl font-semibold tracking-tight [overflow-wrap:anywhere] sm:text-3xl">
                {bizName} is ready
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Switch branches any time from the coloured pill at the top.
              </p>
              <div className="mx-auto mt-8 max-w-md rounded-xl border border-border bg-card p-5 text-left shadow-sm [overflow-wrap:anywhere]">
                <div className="grid grid-cols-2 gap-4 text-sm [&>div]:min-w-0">
                  <div>
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">
                      Branch
                    </div>
                    <div className="mt-0.5 font-semibold">{bizName}</div>
                    <div className="text-xs text-muted-foreground">
                      {currentBranch ? `${currentBranch.name} · ` : ""}
                      {biz?.title ?? "—"}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">
                      Setup
                    </div>
                    <div className="mt-0.5 font-semibold">
                      {copying && source ? `Copied from ${branchLabel(source)}` : "Starter setup"}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">Tax</div>
                    <div className="mt-0.5 font-semibold">
                      {copying ? "Same as source" : `${taxRate || "0"}% ${taxLabel}`}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">
                      Staff PIN Workspace ID
                    </div>
                    <div className="mt-0.5 break-all font-mono font-semibold">
                      {createdSlug || "—"}
                    </div>
                  </div>
                </div>
              </div>
              <p className="mx-auto mt-4 max-w-md text-xs leading-relaxed text-muted-foreground">
                Staff sign in to this branch with its Workspace ID. Add their PINs in Settings →
                Staff while you&apos;re in this branch.
              </p>
              <Button onClick={finish} className="mt-8 h-11 w-full max-w-xs text-base">
                Go to {bizName.length > 24 ? "branch" : bizName}
              </Button>
            </div>
          )}

          {/* Step 5 — Summary */}
          {step === 5 && !branchMode && (
            <div className="text-center">
              <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-500/15 text-emerald-500 animate-scale-in">
                <Check className="h-8 w-8" strokeWidth={3} />
              </div>
              <h1 className="mt-6 text-2xl font-semibold tracking-tight sm:text-3xl">
                You're all set, {firstName}!
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {biz?.tagline ?? "Your workspace is ready."}
              </p>

              <div className="mx-auto mt-8 max-w-md rounded-xl border border-border bg-card p-5 text-left shadow-sm [overflow-wrap:anywhere]">
                <div className="grid grid-cols-2 gap-4 text-sm [&>div]:min-w-0">
                  <div>
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">
                      Owner
                    </div>
                    <div className="mt-0.5 font-semibold">{ownerName || "—"}</div>
                    {phone && <div className="text-xs text-muted-foreground">+91 {phone}</div>}
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">
                      Business
                    </div>
                    <div className="mt-0.5 font-semibold">{bizName || "—"}</div>
                    <div className="text-xs text-muted-foreground">{biz?.title ?? "—"}</div>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">
                      Region
                    </div>
                    <div className="mt-0.5 font-semibold">{countryInfo.label}</div>
                    <div className="text-xs text-muted-foreground">{currency}</div>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">Tax</div>
                    <div className="mt-0.5 font-semibold">{taxRate || "0"}%</div>
                    <div className="text-xs text-muted-foreground">{taxLabel}</div>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">
                      Billing mode
                    </div>
                    <div className="mt-0.5 font-semibold">
                      {biz?.billingMode === "time"
                        ? "Time-based"
                        : biz?.billingMode === "service"
                          ? "Service-based"
                          : "Custom"}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">
                      Workspace
                    </div>
                    <div className="mt-0.5 break-all font-semibold text-primary">
                      {slug || slugify(bizName) || "workspace"}
                    </div>
                  </div>
                </div>
              </div>

              <p className="mx-auto mt-4 max-w-md text-xs leading-relaxed text-muted-foreground">
                We've added starter rate cards and station types for your business type — check the
                prices in Settings → Rate Cards before your first session. Food &amp; drinks and
                other modules can be switched on in Settings → Modules.
              </p>

              <Button onClick={finish} className="mt-8 h-11 w-full max-w-xs text-base">
                Go to Dashboard
              </Button>
            </div>
          )}
        </div>

        {/* Footer nav (hidden on final step) */}
        {step < 4 && (
          <div className="mt-10 flex items-center justify-between">
            <Button
              variant="ghost"
              onClick={goBack}
              disabled={step === 1 && !branchMode}
              className="text-muted-foreground"
            >
              {step === 1 && branchMode ? "Cancel" : "Back"}
            </Button>
            <Button
              onClick={goNext}
              disabled={(step === 2 && !bizKey) || creating}
              className="min-w-28"
            >
              {creating
                ? branchMode
                  ? "Adding branch..."
                  : "Setting up..."
                : step === 3
                  ? branchMode
                    ? "Add branch"
                    : "Finish"
                  : "Next"}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Invoice generation, receipt, and history ─────────────────────────── */
