import { Lightbulb } from "lucide-react";
import { useState } from "react";
import { useSearch } from "@tanstack/react-router";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { track } from "@/lib/posthog";
import { cn } from "@/lib/utils";
import { submitSuggestion } from "./api";
import {
  SUGGESTION_CATEGORIES,
  SUGGESTION_MAX,
  suggestionError,
  type SuggestionCategory,
} from "./model";
import { closeSuggestions, useSuggestionsOpen } from "./store";

/**
 * The suggestions box. Mounted once in the dashboard; opened from the sidebar
 * ("Suggestions") or the account menu. Goes to the BYOB team: the
 * `suggestions` table (the record) and PostHog (`suggestion_submitted`).
 */
export function SuggestionsDialog() {
  const open = useSuggestionsOpen();
  const search = useSearch({ strict: false }) as { view?: string };
  const [category, setCategory] = useState<SuggestionCategory>("idea");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const reset = () => {
    setCategory("idea");
    setMessage("");
    setError(null);
  };

  const send = async () => {
    const problem = suggestionError(message);
    if (problem) return setError(problem);
    const screen = search.view ?? "stations";
    setSending(true);
    try {
      await submitSuggestion({ category, message: message.trim(), screen });
      track("suggestion_submitted", {
        category,
        screen,
        length: message.trim().length,
        message: message.trim().slice(0, 1000),
      });
      toast.success("Thanks — sent to the BYOB team", {
        description: "We read every suggestion.",
      });
      reset();
      closeSuggestions();
    } catch (err) {
      setError((err as Error)?.message || "Couldn't send your suggestion. Try again.");
    } finally {
      setSending(false);
    }
  };

  const left = SUGGESTION_MAX - message.trim().length;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) closeSuggestions();
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Lightbulb className="h-5 w-5 text-amber-500" />
            Suggestions box
          </DialogTitle>
          <DialogDescription>
            Tell the BYOB team what to build, fix or keep. It goes straight to us.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>What is it?</Label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup">
              {SUGGESTION_CATEGORIES.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  role="radio"
                  aria-checked={category === c.key}
                  title={c.hint}
                  onClick={() => setCategory(c.key)}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-sm transition-colors",
                    category === c.key
                      ? "border-foreground bg-foreground text-background"
                      : "border-border hover:bg-muted",
                  )}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              {SUGGESTION_CATEGORIES.find((c) => c.key === category)?.hint}
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="suggestion-message">Your suggestion</Label>
            <Textarea
              id="suggestion-message"
              rows={5}
              value={message}
              maxLength={SUGGESTION_MAX + 200}
              placeholder={
                category === "problem"
                  ? "What happened, and what did you expect?"
                  : "e.g. Let staff add a note to a bill"
              }
              aria-invalid={Boolean(error)}
              onChange={(e) => {
                setMessage(e.target.value);
                setError(null);
              }}
            />
            <div className="flex items-start justify-between gap-3 text-xs">
              <span className="text-destructive">{error}</span>
              <span
                className={cn("tabular-nums text-muted-foreground", left < 0 && "text-destructive")}
              >
                {left.toLocaleString("en-IN")} left
              </span>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={closeSuggestions} disabled={sending}>
            Cancel
          </Button>
          <Button onClick={() => void send()} disabled={sending}>
            {sending ? "Sending…" : "Send"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
