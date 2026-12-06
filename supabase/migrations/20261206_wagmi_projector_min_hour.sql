-- WAGMI: "PS5 on projector" is sold for at least an hour (owner, 2026-12-06).
-- The approved card had 30-min blocks and no minimum, so a 20-min session
-- billed Rs 150. Now it bills at least 1 hr, then 30-min extensions, like
-- GTA Special. Matches src/features/pricing/wagmi-rate-card.ts.
UPDATE public.rate_cards
SET pricing = pricing || '{"minMinutes": 60}'::jsonb,
    description = '₹300/hr for up to 2 players, +₹100 per extra player. At least 1 hr, then 30-min extensions.',
    updated_at = now()
WHERE tenant_id = 'aa2fbdfc-1917-4ac4-a4c3-6faca67f9b0a'
  AND label = 'PS5 on projector'
  AND pricing_system = 'updated';
