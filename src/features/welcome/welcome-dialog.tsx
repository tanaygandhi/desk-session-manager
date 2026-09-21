import {
  Phone,
  MessageCircle,
  PartyPopper,
  Mail,
  Sparkles,
  ArrowUpRight,
  Check,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { FOUNDER_LINKS, FOUNDER_NAME } from "./welcome-config";

type Row = {
  key: string;
  icon: typeof Phone;
  tone: string;
  title: string;
  sub: string;
  href: string;
};

const ROWS: Row[] = [
  {
    key: "call",
    icon: Phone,
    tone: "bg-emerald-50 text-emerald-600 border-emerald-100",
    title: "Call the Founder",
    sub: `Talk to ${FOUNDER_NAME} directly`,
    href: FOUNDER_LINKS.call && `tel:${FOUNDER_LINKS.call.replace(/[^+\d]/g, "")}`,
  },
  {
    key: "whatsapp",
    icon: MessageCircle,
    tone: "bg-green-50 text-green-600 border-green-100",
    title: "Get a WhatsApp group",
    sub: `Ask ${FOUNDER_NAME} to set one up for your venue`,
    href: FOUNDER_LINKS.whatsappGroup,
  },
  {
    key: "email",
    icon: Mail,
    tone: "bg-sky-50 text-sky-600 border-sky-100",
    title: "Email us",
    sub: FOUNDER_LINKS.email,
    href: FOUNDER_LINKS.email && `mailto:${FOUNDER_LINKS.email}`,
  },
];

/** First-login welcome: one screen with founder access and the next step. */
export function WelcomeDialog({
  open,
  onClose,
  onPrimary,
  onSecondary,
}: {
  open: boolean;
  onClose: () => void;
  onPrimary: () => void;
  onSecondary: () => void;
}) {
  const rows = ROWS.filter((r) => /^(https:\/\/|tel:|mailto:)/.test(r.href));
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md gap-0 overflow-hidden rounded-3xl p-0">
        <div className="flex flex-col items-center bg-emerald-50 px-6 pb-7 pt-9 text-center dark:bg-emerald-950/40">
          <div className="grid h-16 w-16 place-items-center rounded-full bg-emerald-500 text-white shadow-lg">
            <PartyPopper className="h-8 w-8" />
          </div>
          <p className="mt-5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-emerald-700 dark:text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" /> You're ready to go
          </p>
          <DialogTitle className="mt-2 text-2xl font-bold text-emerald-900 dark:text-emerald-100">
            Welcome to BYOB!
          </DialogTitle>
          <DialogDescription className="mt-2 text-sm text-emerald-800/80 dark:text-emerald-200/80">
            Your stations and rate cards are already set up.
          </DialogDescription>
        </div>

        <div className="space-y-4 px-6 py-5">
          {rows.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Direct founder access
              </p>
              <div className="divide-y rounded-2xl border">
                {rows.map(({ key, icon: Icon, tone, title, sub, href }) => (
                  <a
                    key={key}
                    href={href}
                    target={href.startsWith("https") ? "_blank" : undefined}
                    rel="noopener noreferrer"
                    className="flex items-center gap-3 p-3 transition-colors hover:bg-muted/50"
                  >
                    <span
                      className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl border ${tone}`}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{title}</span>
                      <span className="block truncate text-sm text-muted-foreground">{sub}</span>
                    </span>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </a>
                ))}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={onPrimary}
            className="w-full rounded-2xl bg-primary px-4 py-3.5 text-base font-semibold text-primary-foreground shadow-md transition hover:opacity-90"
          >
            Start your first session
          </button>
          <button
            type="button"
            onClick={onSecondary}
            className="w-full text-center text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            Set up stations first
          </button>

          <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {["Stations pre-loaded", "Rate cards ready", "Change anything later"].map((t) => (
              <li key={t} className="flex items-center gap-1">
                <Check className="h-3.5 w-3.5 text-emerald-600" /> {t}
              </li>
            ))}
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  );
}
