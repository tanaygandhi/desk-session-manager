/**
 * Keeps one solved proof-of-work challenge ready for the booking form. Solving
 * starts as soon as the page loads (the visitor is busy answering questions),
 * is renewed before the server's 15-minute expiry, and is replaced after every
 * use, because the server accepts each challenge only once.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { fetchChallenge } from "./api";
import { solveChallenge, type CaptchaPayload } from "./challenge";

const RENEW_AFTER_MS = 12 * 60_000;

export type CaptchaStatus = "solving" | "ready" | "error";

export function useCaptcha(enabled: boolean) {
  const [payload, setPayload] = useState<CaptchaPayload | null>(null);
  const [status, setStatus] = useState<CaptchaStatus>("solving");
  const run = useRef(0);

  const start = useCallback(async () => {
    const id = ++run.current;
    setPayload(null);
    setStatus("solving");
    try {
      const solved = await solveChallenge(await fetchChallenge());
      if (id !== run.current) return; // superseded
      if (solved) {
        setPayload(solved);
        setStatus("ready");
      } else setStatus("error");
    } catch {
      if (id === run.current) setStatus("error");
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void start();
    const t = window.setInterval(() => void start(), RENEW_AFTER_MS);
    return () => {
      run.current++;
      window.clearInterval(t);
    };
  }, [enabled, start]);

  /** Hand out the solved challenge and immediately start on the next one. */
  const take = useCallback((): CaptchaPayload | null => {
    const p = payload;
    if (p) void start();
    return p;
  }, [payload, start]);

  return { status, take, retry: start };
}
