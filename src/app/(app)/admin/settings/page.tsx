import { Settings } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { toIstInput } from "@/lib/ist";
import { DATE_FIELDS, getSettings, type DateField } from "@/lib/server/admin/settings";
import { requireAdmin } from "@/lib/server/auth/current-user";
import { SettingsForm } from "./settings-form";

export const metadata = { title: "Settings · RBS Secret Santa" };

export default async function SettingsPage() {
  const admin = await requireAdmin();
  const s = await getSettings(admin);
  return (
    <>
      <PageHeader icon={Settings} title="Settings" subtitle="Dates, budget, the announcement banner and the rules everyone sees." />
      <SettingsForm
        defaults={{
          dates: (Object.keys(DATE_FIELDS) as DateField[]).map((key) => ({
            key,
            label: DATE_FIELDS[key].label,
            value: toIstInput(s.dates[key]),
          })),
          budgetInr: s.budgetInr === null ? "" : String(s.budgetInr),
          signupRequiresApproval: s.signupRequiresApproval,
          rulesMd: s.rulesMd,
          timelineMd: s.timelineMd,
          announcement: s.announcement,
        }}
      />
    </>
  );
}
