// A holly sprig, shared by the My Mission gift tag and the "Peek inside" photo frame.

/** A sprig of holly: two leaves and three berries. `flip` mirrors it. */
export function Holly({ className = "", flip = false }: { className?: string; flip?: boolean }) {
  return (
    <svg viewBox="0 0 48 40" aria-hidden className={className} style={flip ? { transform: "scaleX(-1)" } : undefined}>
      <path
        d="M24 22 C18 10 8 8 2 12 C6 14 5 18 9 19 C7 22 10 25 13 24 C13 28 18 28 24 22 Z"
        fill="#2f6a4c"
        stroke="#1f3a2e"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M24 22 C26 10 34 4 42 5 C40 8 42 11 39 13 C42 15 40 19 37 19 C38 23 33 25 24 22 Z"
        fill="#3f7a5a"
        stroke="#1f3a2e"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path d="M24 22 C17 15 10 14 6 13" fill="none" stroke="#1f3a2e" strokeWidth="0.8" opacity="0.6" />
      <path d="M24 22 C29 14 35 9 40 7" fill="none" stroke="#1f3a2e" strokeWidth="0.8" opacity="0.6" />
      <circle cx="21" cy="25" r="4.2" fill="#e0434a" stroke="#7f1013" strokeWidth="1" />
      <circle cx="28" cy="26" r="4.2" fill="#e0434a" stroke="#7f1013" strokeWidth="1" />
      <circle cx="24.5" cy="31" r="4.2" fill="#c8282d" stroke="#7f1013" strokeWidth="1" />
      <circle cx="19.8" cy="23.6" r="1.2" fill="#fff" opacity="0.8" />
      <circle cx="26.8" cy="24.6" r="1.2" fill="#fff" opacity="0.8" />
      <circle cx="23.3" cy="29.6" r="1.2" fill="#fff" opacity="0.8" />
    </svg>
  );
}
