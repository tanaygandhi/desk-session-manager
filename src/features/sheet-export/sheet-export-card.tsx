import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  MoreHorizontal,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/features/auth/auth-provider";
import { downloadCsv } from "@/lib/csv";
import { formatDateTime } from "@/lib/time";
import { fetchMonthBills, fetchVenueName } from "./api";
import { csvFileName, monthCsv } from "./csv-export";
import { monthLabel } from "./sheet-format";
import { istMonthKey } from "./sheet-state";
import { useAnalyticsSheet, type AnalyticsSheet } from "./use-analytics-sheet";

/**
 * Analytics > Monthly sales sheet. Connect a Google Sheet in the monthly
 * sales format, test it, then FILL SHEET; or Download CSV in the same format.
 */

const when = (iso: string) => formatDateTime(iso, { year: undefined });

/** This month and the two before it: "2026-12", "2026-11", "2026-10". */
function recentMonths(now = new Date()): string[] {
  const [y, m] = istMonthKey(now).split("-").map(Number);
  return [0, 1, 2].map((back) => {
    const d = new Date(Date.UTC(y, m - 1 - back, 1));
    return d.toISOString().slice(0, 7);
  });
}

function CsvButton() {
  const { profile } = useAuth();
  const [working, setWorking] = useState(false);
  const months = useMemo(() => recentMonths(), []);

  const download = async (month: string) => {
    setWorking(true);
    try {
      const [bills, venue] = await Promise.all([
        fetchMonthBills(month),
        profile?.tenant_id ? fetchVenueName(profile.tenant_id) : Promise.resolve(""),
      ]);
      downloadCsv(csvFileName(venue, month), monthCsv(bills));
      toast.success(`Downloaded ${monthLabel(month)}: ${bills.length} bills`);
    } catch (e) {
      toast.error((e as Error)?.message ?? "Couldn't make the CSV");
    } finally {
      setWorking(false);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" disabled={working}>
          {working ? <Loader2 className="animate-spin" /> : <Download />}
          Download CSV
          <ChevronDown className="opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
          In the monthly sheet's format
        </DropdownMenuLabel>
        {months.map((m) => (
          <DropdownMenuItem key={m} onSelect={() => void download(m)}>
            {monthLabel(m)}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function StatusLine({ sheet }: { sheet: AnalyticsSheet }) {
  const c = sheet.connection;
  if (sheet.error) {
    return (
      <p className="flex items-start gap-1.5 text-sm text-destructive" role="alert">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        {sheet.error}
      </p>
    );
  }
  if (sheet.state === "unavailable") {
    return (
      <p className="text-sm text-muted-foreground">
        Download this month's sales in your sheet's format. Connecting a Google Sheet is coming
        soon.
      </p>
    );
  }
  if (!c) {
    return (
      <p className="text-sm text-muted-foreground">
        Connect this month's Google Sheet and BYOB fills its day tabs with your bills.
      </p>
    );
  }
  if (sheet.state === "check-failed") {
    return (
      <p className="flex items-start gap-1.5 text-sm text-amber-600 dark:text-amber-400">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        {c.lastTestMessage ?? "The last test didn't pass."}
      </p>
    );
  }
  return (
    <div className="space-y-0.5 text-sm text-muted-foreground">
      <p className="flex items-center gap-1.5">
        <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <span className="truncate">
          <span className="font-medium text-foreground">{c.name ?? "Your sheet"}</span>
          {c.googleEmail ? ` · ${c.googleEmail}` : ""}
        </span>
      </p>
      {c.lastFilledAt ? (
        <p>
          Last filled {when(c.lastFilledAt)}
          {c.lastFillMessage ? ` · ${c.lastFillMessage}` : ""}
        </p>
      ) : (
        <p>{c.lastTestMessage ?? "Connected."} Not filled yet.</p>
      )}
    </div>
  );
}

export function SheetExportCard({ sheet }: { sheet: AnalyticsSheet }) {
  const c = sheet.connection;
  const busy = sheet.busy;
  const spin = (kind: typeof busy) => (busy === kind ? <Loader2 className="animate-spin" /> : null);

  if (sheet.loading) return null;

  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex min-w-0 items-start gap-3">
          <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <FileSpreadsheet className="size-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <h2 className="text-sm font-semibold">Monthly sales sheet</h2>
            <StatusLine sheet={sheet} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          {sheet.state === "not-connected" && (
            <Button size="sm" onClick={() => void sheet.connect()} disabled={!!busy}>
              {spin("connecting") ?? <FileSpreadsheet />}
              Connect a sheet
            </Button>
          )}
          {sheet.state === "connected" && (
            <Button size="sm" onClick={() => void sheet.fill()} disabled={!!busy}>
              {spin("filling") ?? <FileSpreadsheet />}
              FILL SHEET
            </Button>
          )}
          {c && (
            <Button
              size="sm"
              variant={sheet.state === "check-failed" ? "default" : "outline"}
              onClick={() => void sheet.test()}
              disabled={!!busy}
            >
              {spin("testing")}
              Test connection
            </Button>
          )}
          <CsvButton />
          {c && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="More sheet options"
                  disabled={!!busy}
                >
                  {busy === "connecting" || busy === "disconnecting" ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <MoreHorizontal />
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem asChild>
                  <a
                    href={`https://docs.google.com/spreadsheets/d/${c.spreadsheetId}/edit`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink /> Open in Google Sheets
                  </a>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void sheet.connect()}>
                  <FileSpreadsheet /> Change sheet
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onSelect={() => void sheet.disconnect()}
                >
                  Disconnect
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/** The card with its own state: drop it into a screen as is. */
export function MonthlySalesSheet() {
  return <SheetExportCard sheet={useAnalyticsSheet()} />;
}
