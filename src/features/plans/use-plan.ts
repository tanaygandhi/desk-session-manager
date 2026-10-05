import { useQuery } from "@tanstack/react-query";

import { useActiveBranchId } from "@/features/branches/active-branch";
import { supabase } from "@/lib/supabase";

import { planAllows, planFromReply, type Feature, type MyPlan } from "./plans";

export async function fetchMyPlan(): Promise<MyPlan | null> {
  const { data, error } = await supabase.rpc("my_plan" as never);
  if (error) throw error;
  return planFromReply(data);
}

/**
 * This venue's plan; null while loading or if it couldn't be read (then
 * nothing is locked). Each branch has its own plan, so the branch is in the key.
 */
export function usePlan(enabled = true): MyPlan | null {
  const branchId = useActiveBranchId();
  const { data } = useQuery({
    queryKey: ["my-plan", branchId],
    queryFn: fetchMyPlan,
    enabled,
    staleTime: 5 * 60_000,
    retry: 1,
  });
  return data ?? null;
}

export function useFeature(feature: Feature): boolean {
  return planAllows(usePlan(), feature);
}
