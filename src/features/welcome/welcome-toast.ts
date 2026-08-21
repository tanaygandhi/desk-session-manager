import { createElement } from "react";
import { Lightbulb, Settings, Sparkles } from "lucide-react";
import { toast } from "sonner";

export function shouldShowWelcome(opts: {
  userId: string | null;
  profileCreatedAt?: string | null;
}): boolean {
  if (typeof window === "undefined") return false;
  const { userId, profileCreatedAt } = opts;
  if (!userId) return false;
  try {
    const key = `byob_welcome_seen_${userId}`;
    if (localStorage.getItem(key)) return false;
    const params = new URLSearchParams(window.location.search);
    const fromParam = params.get("onboarded") === "true";
    const created = profileCreatedAt ? Date.parse(profileCreatedAt) : NaN;
    const fresh = Number.isFinite(created) && Date.now() - created < 60_000;
    if (!fromParam && !fresh) return false;
    localStorage.setItem(key, String(Date.now()));
    return true;
  } catch {
    return false;
  }
}

/** Fires the 3-toast welcome sequence. Returns a cleanup for pending timers. */
export function runWelcomeSequence(onOpenSettings: () => void) {
  const timers: ReturnType<typeof setTimeout>[] = [];

  timers.push(
    setTimeout(() => {
      toast.success("Welcome to BYOB!", {
        description:
          "Your dashboard is set up with default stations and rate cards. Click any available station to start a session.",
        duration: 6000,
        icon: createElement(Sparkles, { className: "h-4 w-4" }),
      });
    }, 1000),
  );

  timers.push(
    setTimeout(() => {
      toast("Quick tip", {
        description:
          "Use the sidebar to manage bookings, track shifts, and order F&B items.",
        duration: 5000,
        icon: createElement(Lightbulb, { className: "h-4 w-4" }),
      });
    }, 2500),
  );

  timers.push(
    setTimeout(() => {
      toast("Customize your setup", {
        description:
          "Head to Settings to add stations, update rate cards, and manage your team.",
        duration: 5000,
        icon: createElement(Settings, { className: "h-4 w-4" }),
        action: { label: "Open Settings", onClick: onOpenSettings },
      });
    }, 4000),
  );

  return () => timers.forEach(clearTimeout);
}
