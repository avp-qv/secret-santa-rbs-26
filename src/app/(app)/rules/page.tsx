import { BookOpen, CalendarDays, Wallet } from "lucide-react";
import { SimpleMarkdown } from "@/components/simple-markdown";
import { Page } from "@/components/page";
import { PageHeader, Surface } from "@/components/ui";
import { formatDateTimeIST, formatInr } from "@/lib/format";
import { requireMember } from "@/lib/server/auth/current-user";
import { getEventInfo } from "@/lib/server/event";

export const metadata = { title: "Rules & timeline · RBS Secret Santa" };

export default async function RulesPage() {
  const user = await requireMember();
  const info = await getEventInfo(user);

  return (
    <Page className="mx-auto max-w-3xl">
      <PageHeader icon={BookOpen} title="Rules & timeline" subtitle="Everything you need to know to be a brilliant Secret Santa." />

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
        <h2 className="mb-4 font-script text-3xl text-pine">Timeline</h2>
        {info.timeline.length > 0 && (
          <ol className="relative space-y-4 border-l-2 border-dashed border-gold/50 pl-6">
            {info.timeline.map((t) => (
              <li key={t.label} className="relative">
                <span aria-hidden className="absolute top-0.5 -left-[35px] inline-flex size-6 items-center justify-center rounded-full bg-pine text-gold ring-4 ring-paper">
                  <CalendarDays className="size-3.5" />
                </span>
                <p className="font-bold">{t.label}</p>
                <p className="text-sm text-muted">{formatDateTimeIST(t.at)}</p>
              </li>
            ))}
          </ol>
        )}
        {info.timelineMd ? (
          <div className="mt-5">
            <SimpleMarkdown source={info.timelineMd} />
          </div>
        ) : (
          info.timeline.length === 0 && <p className="text-muted">Dates will be announced soon.</p>
        )}
      </Surface>
    </Page>
  );
}
