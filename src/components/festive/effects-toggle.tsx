"use client";

import { Lightbulb, LightbulbOff } from "lucide-react";
import { useEffect, useState } from "react";

const KEY = "santa-effects";

/**
 * Lights & snow on/off switch. Also pauses every decoration while the tab is
 * hidden, so nothing animates in the background.
 */
export function EffectsToggle() {
  const [on, setOn] = useState(true);

  useEffect(() => {
    const saved = window.localStorage.getItem(KEY) !== "off";
    document.documentElement.dataset.effects = saved ? "on" : "off";
    const sync = () => setOn(saved);
    const first = setTimeout(sync, 0);
    const onVisibility = () => {
      if (document.hidden) document.documentElement.dataset.hidden = "";
      else delete document.documentElement.dataset.hidden;
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearTimeout(first);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  function toggle() {
    const next = !on;
    setOn(next);
    document.documentElement.dataset.effects = next ? "on" : "off";
    window.localStorage.setItem(KEY, next ? "on" : "off");
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={on}
      title={on ? "Turn the lights and snow off" : "Turn the lights and snow on"}
      className="inline-flex size-10 cursor-pointer items-center justify-center rounded-full text-cream/90 transition duration-200 ease-out-soft hover:bg-white/10 hover:text-gold active:scale-95"
    >
      {on ? <Lightbulb className="size-5" aria-hidden /> : <LightbulbOff className="size-5" aria-hidden />}
      <span className="sr-only">{on ? "Lights on" : "Lights off"}</span>
    </button>
  );
}
