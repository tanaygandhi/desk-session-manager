# Multi-Hour (Duration-Tiered) Pricing — Design Draft

**Status: SUPERSEDED (2026-12-06)** by the Updated Pricing System (`src/features/pricing/`, CHANGELOG 2026-12-06), which bills the cheapest mix of time blocks per player count. Kept for history.

~~**Status: DRAFT — not built yet.**~~ This is the agreed design direction (Option A
from the chat discussion on 2026-09-07: a tiered duration discount layered on
top of the existing per-unit rate, *not* fixed-duration prepaid packages).
The math below is a first pass — flagged for further refinement before build.

Builds directly on [multi-player pricing](CHANGELOG.md) (2026-09-06), which is
live in production. This doc assumes that feature's schema and billing code
as given and extends it, the same way multi-player extended plain rate cards.

## The problem

Rate cards today (`rate_cards` table / `RateCard` type in
`src/components/settings-tabs.tsx`) charge one flat `price_per_unit` for
every billed block of a session, for the whole session's duration. There is
no way to reward a longer booking with a cheaper per-hour rate — e.g. "first
hour ₹150, every hour after that ₹100."

## Design: two independent, additive axes

Duration-tiering only ever discounts the **base** per-unit price. The
multiplayer surcharge (already live) keeps applying flat on every block,
completely unchanged. The two axes never multiply or interact — they add:

```
effectiveBasePrice(blockIndex) =
    blockIndex <= tierAfterBlocks ? card.pricePerUnit : card.tierDiscountedPrice

total = (blocks up to threshold × full base price)
      + (blocks past threshold × discounted base price)
      + (blocks × extraPlayerSurcharge)     ← unchanged, from the multiplayer feature
```

This is a **marginal** discount (tax-bracket style): only blocks *past* the
threshold get the cheaper rate. Crossing the threshold never retroactively
discounts the whole session — that would be exploitable right at the
boundary and harder to justify on a printed receipt.

### Worked example

PS5 card: ₹150/hr base, multiplayer on (max 4 players, +₹80/hr per extra
player), tiering on (discount after 2 hours, then ₹100/hr).

4 players, 3.5-hour session → 4 billed blocks (with grace period applied
before block-counting starts, exactly as today):

- Base: 2 blocks @ ₹150 + 2 blocks @ ₹100 = **₹500**
- Player surcharge: 3 extra × ₹80 × 4 blocks = **₹960**
- **Total: ₹1,460** — vs. ₹1,560 flat today. Only hours 3–4 get cheaper;
  the player surcharge is untouched.

## Decisions made (defaults — open to revisiting)

1. **Marginal, not retroactive** — see above.
2. **One threshold, two tiers** — "after N units, price drops to X," not an
   arbitrary ladder of tiers. Mirrors the multiplayer card's own shape
   (`multiplayer_enabled` / `max_players` / `extra_player_price` →
   `tiered_pricing_enabled` / `tier_after_blocks` / `tier_discounted_price`).
   Extend to a real multi-tier ladder later only if one threshold proves
   insufficient in practice — not built speculatively now.
3. **Threshold counted in the card's own unit** — hours for a "per hour"
   card, 30-min blocks for a "per 30 min" card. Reuses `blockMinutesFor()`
   exactly as it exists today; no new unit-conversion concept.
4. **Surcharge stays flat; tiering only touches the base price** — the
   formula above. Not both axes compounding.

**Open for math/logic revision (flagged by Tanay, not yet resolved):**
- Is marginal-only correct for every real scenario, or does a specific
  business case need retroactive ("3rd hour unlocks a whole-session
  discount") pricing after all?
- Should the discounted tier eventually support more than one step (e.g.
  hour 1 full, hours 2–3 mid, hour 4+ cheapest)?
- Any rounding/edge behavior worth double-checking once real numbers from
  a tenant are available (e.g. discount applied to a partial final block).

## Where this lands in the existing code (once built)

Same shape as the multi-player build — schema, then edge function, then
client, then verify live:

- **`rate_cards` table** (new columns, same pattern as
  `multiplayer_enabled`/`max_players`/`extra_player_price`):
  `tiered_pricing_enabled boolean`, `tier_after_blocks integer`,
  `tier_discounted_price numeric`.
- **`RateCard` type** (`src/components/settings-tabs.tsx`): matching
  `tieredPricingEnabled?`, `tierAfterBlocks?`, `tierDiscountedPrice?` fields,
  plus a new toggle section in the rate card editor dialog (same visual
  pattern as the "Multi-player pricing" section added 2026-09-06).
- **`src/features/settings/api.ts`**: field mapping in
  `fetchRateCards`/`createRateCard`/`updateRateCard`, same pattern as the
  multiplayer fields.
- **`stop-session` edge function** (authoritative, server-side): replace
  `blocks * unitPrice` with the tiered-base-plus-flat-surcharge formula
  above. `extraPlayerSurcharge()` logic is untouched.
- **`src/routes/index.tsx`** (client-side live estimate): same change,
  mirrored, in `calcCharge()`/`resolvePriceInfo()` so the running total and
  next-block timer agree with what the invoice will actually charge —
  exactly the discipline already followed for multiplayer pricing.
- **No interaction with Happy Hour**: a session picks one named rate card
  at start (regular or happy-hour); tiering is a property of whichever card
  was chosen, not a simultaneous second discount layer.
- **Excluded**: `Rig `-prefixed flat/slot rates — same exclusion multiplayer
  pricing already has, since those are fixed-fee, duration-independent.
