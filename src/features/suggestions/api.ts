import { supabase } from "@/lib/supabase";
import { type SuggestionCategory } from "./model";

/** Saves a suggestion for the BYOB team; returns its id. Throws with a readable message. */
export async function submitSuggestion(input: {
  category: SuggestionCategory;
  message: string;
  screen?: string | null;
}): Promise<string> {
  const { data, error } = await supabase.rpc(
    "submit_suggestion" as never,
    {
      p_category: input.category,
      p_message: input.message,
      p_screen: input.screen ?? null,
    } as never,
  );
  if (error) throw new Error(error.message || "Couldn't send your suggestion");
  return String(data);
}
