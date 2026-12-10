"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Refreshes the page when `poll()` returns something other than `token`
 * (a fingerprint the page rendered with). Polls every `fast` ms for the first
 * two idle minutes, then every `slow` ms; any activity snaps back to `fast`.
 * Paused while the tab is hidden, and polls at once when it comes back.
 */
export function Poller({ token, poll, fast = 5000, slow = 15000 }: { token: string; poll: () => Promise<string>; fast?: number; slow?: number }) {
  const router = useRouter();
  useEffect(() => {
    const fastPolls = Math.ceil(120_000 / fast);
    let step = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      timer = setTimeout(tick, step < fastPolls ? fast : slow);
    };
    const tick = async () => {
      if (document.visibilityState === "visible") {
        try {
          if ((await poll()) !== token) router.refresh();
          else step += 1;
        } catch {
          // A failed poll is retried on the next tick.
        }
      }
      schedule();
    };
    const wake = () => {
      step = 0;
      clearTimeout(timer);
      if (document.visibilityState === "visible") void tick();
      else schedule();
    };
    const active = () => {
      step = 0;
    };
    schedule();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("focus", wake);
    window.addEventListener("pointerdown", active);
    window.addEventListener("keydown", active);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("focus", wake);
      window.removeEventListener("pointerdown", active);
      window.removeEventListener("keydown", active);
    };
  }, [token, poll, fast, slow, router]);
  return null;
}
