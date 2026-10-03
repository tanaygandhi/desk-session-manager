-- Membership plans: refuse impossible values (QA round 3, item 4).
-- The app checks the same limits (src/features/membership/rules.ts); this
-- keeps a direct API call from saving a 150% discount or a 0-day plan.
-- NOT VALID: applies to new and edited rows only. One existing test plan
-- (not WAGMI's) is outside these limits and is left as it is.
ALTER TABLE public.membership_plans
  ADD CONSTRAINT membership_plans_values_check CHECK (
    price >= 0
    AND duration_days BETWEEN 1 AND 3650
    AND discount_percent BETWEEN 0 AND 100
    AND coalesce(fnb_discount_percent, 0) BETWEEN 0 AND 100
    AND coalesce(points_multiplier, 1) BETWEEN 0 AND 10
    AND coalesce(free_hours_per_month, 0) BETWEEN 0 AND 744
  ) NOT VALID;
