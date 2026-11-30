import type { ReactNode } from "react";
import { Page } from "@/components/page";

// A template (unlike a layout) remounts on every navigation, so each admin
// page gets the same smooth enter/exit transition as the rest of the app.
export default function AdminTemplate({ children }: { children: ReactNode }) {
  return <Page>{children}</Page>;
}
