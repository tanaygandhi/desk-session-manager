# Sheet export (Analytics → Monthly sales sheet)

Puts a venue's bills into the monthly sales sheet the owner already keeps
(the "December Sales" format), or downloads the same thing as a CSV.

## What staff see

On **Analytics**, owners and managers get a **Monthly sales sheet** card:

| State                          | Main button                                 | Also                                                                               |
| ------------------------------ | ------------------------------------------- | ---------------------------------------------------------------------------------- |
| Google not set up for BYOB yet | (none)                                      | **Download CSV**                                                                   |
| No sheet connected             | **Connect a sheet**                         | Download CSV                                                                       |
| Connected, last test failed    | **Test connection** (with the reason shown) | Download CSV, ⋯                                                                    |
| Connected                      | **FILL SHEET**                              | Test connection, Download CSV, ⋯ (Open in Google Sheets, Change sheet, Disconnect) |

A connected sheet stays connected until someone presses Disconnect.

On the 1st of each month (or the first sign-in after it), the first owner or
manager to open BYOB sees a dialog that can't be dismissed: **"Do you want to
connect a new sheet for analytics?"** with **Yes** (opens Google's file picker)
and **No** (keeps the current sheet). One answer settles it for the venue for
that month. Only venues that already have a sheet connected are asked.

## The format

One tab per day named `DD.MM.YY`, one bill per row in rows 3–52:

| B                  | C            | D             | E          | F        | G                     | H        | I       | J     |
| ------------------ | ------------ | ------------- | ---------- | -------- | --------------------- | -------- | ------- | ----- |
| Sr No. _(formula)_ | Gaming Entry | Food & Snacks | Gaming (₹) | Food (₹) | Total (₹) _(formula)_ | Cash (₹) | UPI (₹) | Notes |

BYOB writes C–F and H–J only. Gaming + Food = the bill's total: the discount
comes off gaming first, then food; tax is shared between them by size. Card,
free and other payments are written in Notes (the sheet has no column for
them). Every BYOB row's Notes starts with `BYOB · <invoice number>`.

**Filling again is safe.** It replaces only BYOB's own rows. Rows staff typed
by hand stay exactly where they are; BYOB's rows flow around them. A day with
more bills than its 50 rows is left alone and named in the result. The fill
covers the sheet's month (the month most of its day tabs belong to), from the
1st up to today, India time.

The CSV has the same columns, a total row per day (with "Cash + UPI
matches / differs"), and a month total.

## Files

| File                       | What it does                                                                                                                                                                                                |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sheet-format.ts`          | The rules: bill → row, tab names, where rows go, the bill query. Pure; **copied byte-for-byte** to `supabase/functions/analytics-sheet/sheet-format.ts` (`sheet-format.copy.test.ts` fails if they differ). |
| `csv-export.ts`            | The CSV version of the same rows.                                                                                                                                                                           |
| `sheet-state.ts`           | Which state the card is in; when the monthly prompt is due.                                                                                                                                                 |
| `google-client.ts`         | Google's sign-in popup and file picker in the browser.                                                                                                                                                      |
| `api.ts`                   | Calls to the `analytics-sheet` edge function and the database.                                                                                                                                              |
| `use-analytics-sheet.ts`   | The hook the card uses: state + connect / test / fill / disconnect.                                                                                                                                         |
| `sheet-export-card.tsx`    | The Analytics card.                                                                                                                                                                                         |
| `monthly-sheet-prompt.tsx` | The monthly dialog (rendered once, in the dashboard).                                                                                                                                                       |

Server side: `supabase/functions/analytics-sheet/` and migrations
`20261206_analytics_sheet.sql` + `20261206_analytics_sheet_grants.sql`.

## Security

- Google access is the `drive.file` scope: BYOB can open **only the files the
  venue picks** in Google's picker, nothing else in their Drive. It is a
  non-sensitive scope, so Google doesn't need to review the app.
- The refresh token is stored in `analytics_sheet_tokens`, which the app can't
  read at all. Only the edge function (service role) uses it.
- `analytics_sheets` is read-only from the app (owners and managers of that
  venue). Every change goes through the edge function or
  `answer_analytics_sheet_prompt`, and each one is in the audit log
  (`analytics_sheet.*`).
- Values are written with `RAW`, so a customer name like `=IMPORTXML(...)`
  stays text.

## One-time Google setup (BYOB's owner, not each venue)

Until this is done the card shows only Download CSV. Do it in the Google
Cloud console with the account that should own BYOB's Google app.

1. **Project**: create or choose a Google Cloud project for BYOB. Note its
   **project number** (Dashboard → Project info).
2. **APIs**: enable _Google Sheets API_, _Google Drive API_ and _Google
   Picker API_ (APIs & Services → Library).
3. **Consent screen** (APIs & Services → OAuth consent screen): External,
   app name "BYOB", support email, and add the scope
   `https://www.googleapis.com/auth/drive.file` (plus `openid` and `email`).
   Publish the app (no review is needed for these scopes).
4. **OAuth client** (Credentials → Create credentials → OAuth client ID →
   Web application). Authorized JavaScript origins:
   - `https://desk-session-manager.lovable.app`
   - `https://desk-session-manager.vercel.app`
   - `http://localhost:8080`

   No redirect URIs are needed (the popup uses `postmessage`).

5. **API key** (Credentials → Create credentials → API key). Restrict it to
   _Google Picker API_, and to HTTP referrers on the same three sites
   (`https://desk-session-manager.lovable.app/*`, etc.).
6. **Supabase secrets** (Supabase dashboard → Edge Functions → Secrets), set
   by you — never paste them into a chat:
   - `GOOGLE_OAUTH_CLIENT_ID`
   - `GOOGLE_OAUTH_CLIENT_SECRET`
   - `GOOGLE_PICKER_API_KEY`
   - `GOOGLE_CLOUD_PROJECT_NUMBER`

Check: `analytics-sheet` with `{"action":"config"}` returns
`"configured": true`, and the Analytics card shows **Connect a sheet**.

When a new site address is added (e.g. a custom domain), add it to both the
OAuth client's origins and the API key's referrers.
