import { BookOpen, Wallet } from "lucide-react";
import { SimpleMarkdown } from "@/components/simple-markdown";
import { Page } from "@/components/page";
import { PageHeader, Surface } from "@/components/ui";
import { formatInr } from "@/lib/format";
import { requireMember } from "@/lib/server/auth/current-user";
import { getEventInfo } from "@/lib/server/event";
import { FeedbackForm } from "./feedback-form";

export const metadata = { title: "Rules & feedback · RBS Secret Santa" };

export default async function RulesPage() {
  const user = await requireMember();
  const info = await getEventInfo(user);

  return (
    <Page className="mx-auto max-w-3xl">
      <PageHeader icon={BookOpen} title="Rules & feedback" subtitle="How to be a brilliant Secret Santa, and how we can make the next one even better." />

      {info.budgetInr !== null && (
        <p className="rise inline-flex items-center gap-2 rounded-2xl border border-gold/40 bg-gold/15 px-4 py-2.5 font-bold text-gold-ink">
          <Wallet className="size-5" aria-hidden /> Gift budget: about {formatInr(info.budgetInr)}
        </p>
      )}

      <Surface className="rise leading-relaxed" style={{ "--i": 1 } as React.CSSProperties}>
        <h2 className="mb-3 font-script text-3xl text-pine">The rules</h2>
        {info.rulesMd ? <SimpleMarkdown source={info.rulesMd} /> : <p className="text-muted">The rules will be posted here soon.</p>}
      </Surface>

      <Surface className="rise" style={{ "--i": 2 } as React.CSSProperties}>
        <h2 className="font-script text-3xl text-pine">Feedback</h2>
        <p className="mt-1 mb-4 text-muted">
          How much did you enjoy this Secret Santa? What worked, what didn&apos;t, and what should we change next year? Or tell the admins anything else you like. Only the admins read this.
        </p>
        <FeedbackForm />
      </Surface>
    </Page>
  );
}
