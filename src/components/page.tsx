import { ViewTransition, type ReactNode } from "react";

/**
 * Wraps a page's content so route changes cross-fade smoothly (the old page
 * fades out, the new one rises in; see globals.css). It lives in each page,
 * not the layout, because layouts persist across navigations.
 */
export function Page({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <ViewTransition enter="page" exit="page" default="none">
      <div className={`space-y-8 ${className}`}>{children}</div>
    </ViewTransition>
  );
}
