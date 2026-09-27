/**
 * One CSV cell: quoted, with embedded quotes doubled, and neutralised against
 * spreadsheet formula injection. A cell starting with = + - @ (or a tab/CR)
 * is run as a formula by Excel/Sheets; customer names come from the public
 * booking page, so a name like `=HYPERLINK("http://evil","Click")` must be
 * exported as text. OWASP: prefix with a single quote.
 */
export function csvField(value: unknown): string {
  let s = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function toCsv(rows: unknown[][]): string {
  return rows.map((row) => row.map(csvField).join(",")).join("\r\n");
}
