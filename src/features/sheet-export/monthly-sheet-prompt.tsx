import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-provider";
import { answerMonthlyPrompt, fetchSheetConnection, type SheetConnection } from "./api";
import { monthLabel } from "./sheet-format";
import { istMonthKey, monthlyPromptDue } from "./sheet-state";
import { useAnalyticsSheet } from "./use-analytics-sheet";

/**
 * On the first sign-in of a new month, an owner or manager at a venue with a
 * sheet connected is asked: "Do you want to connect a new sheet for
 * analytics?" It can't be closed without an answer; the answer counts for
 * the whole venue for the month.
 */
export function MonthlySheetPrompt() {
  const { profile } = useAuth();
  const [conn, setConn] = useState<SheetConnection | null>(null);
  const role = profile?.role;
  const tenantId = profile?.tenant_id;

  useEffect(() => {
    if (role !== "owner" && role !== "manager") return;
    let alive = true;
    fetchSheetConnection()
      .then((c) => alive && setConn(c))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [role, tenantId]);

  if (!monthlyPromptDue(conn, role)) return null;
  return <PromptDialog onDone={() => setConn(null)} />;
}

/** Mounted only when due, so Google's scripts load only then. */
function PromptDialog({ onDone }: { onDone: () => void }) {
  const sheet = useAnalyticsSheet();
  const [open, setOpen] = useState(true);
  const month = monthLabel(istMonthKey(new Date()));

  const answer = (connectNew: boolean) => {
    // The sign-in popup must open inside this click, before anything async.
    const connecting = connectNew ? sheet.connect() : null;
    setOpen(false);
    answerMonthlyPrompt(connectNew).catch(() => undefined);
    if (!connecting) return onDone();
    void connecting.then((ok) => {
      if (ok) toast.success(`New sheet connected for ${month}. Fill it from Analytics.`);
      else toast.message("No new sheet connected. You can connect one any time in Analytics.");
      onDone();
    });
  };

  return (
    <AlertDialog open={open}>
      <AlertDialogContent onEscapeKeyDown={(e) => e.preventDefault()}>
        <AlertDialogHeader>
          <AlertDialogTitle>Do you want to connect a new sheet for analytics?</AlertDialogTitle>
          <AlertDialogDescription>
            It's a new month. If you've made a sheet for {month}, connect it now and BYOB will fill
            it. Otherwise BYOB keeps using {sheet.connection?.name ?? "your current sheet"}.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant="outline" onClick={() => answer(false)}>
            No
          </Button>
          <Button onClick={() => answer(true)} disabled={sheet.loading}>
            Yes
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
