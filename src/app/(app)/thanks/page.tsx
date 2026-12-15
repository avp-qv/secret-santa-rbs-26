import { Heart, Snowflake } from "lucide-react";
import { Snowfall } from "@/components/festive/effects";
import { ConfirmForm } from "@/components/confirm-form";
import { Page } from "@/components/page";
import { EmptyState, PageHeader } from "@/components/ui";
import { formatDateTimeIST } from "@/lib/format";
import { requireMember } from "@/lib/server/auth/current-user";
import { listThanks, thanksOpen } from "@/lib/server/thanks";
import { deleteThanksAction } from "./actions";
import { ThanksForm } from "./thanks-form";
import "./thanks.css";

export const metadata = { title: "Thanks Santa · RBS Secret Santa" };

const TILT = ["-rotate-1", "rotate-1", "-rotate-[0.5deg]", "rotate-[1.5deg]"];
const TAPE = ["bg-gold/50", "bg-santa/30", "bg-pine/25"];

export default async function ThanksPage() {
  const user = await requireMember();
  const [open, notes] = await Promise.all([thanksOpen(), listThanks(user)]);
  const isAdmin = user.role === "admin";

  return (
    <Page className="mx-auto max-w-3xl">
      <PageHeader icon={Heart} title="Thanks, Santa" subtitle="A little wall of gratitude. Everyone can see who said thanks, so your Santa can see it too. Santas stay a secret." />

      <section className="rise relative isolate overflow-hidden rounded-[2rem] bg-gradient-to-b from-[#1b2a4a] via-[#6b3f5c] to-[#e8a35c] px-4 pt-10 pb-8 text-center text-cream shadow-[var(--shadow-lift)]" style={{ "--i": 1 } as React.CSSProperties}>
        <Snowfall count={22} />
        <div aria-hidden className="thanks-sun fx absolute -bottom-24 left-1/2 -z-10 size-80 -translate-x-1/2 rounded-full bg-gold/40 blur-3xl" />
        <div aria-hidden className="flex items-end justify-center gap-3 text-6xl select-none sm:gap-6">
          {["☕", "🎁", "💻"].map((item, i) => (
            <span key={item} className="thanks-kid fx relative inline-block" style={{ animationDelay: `${i * 450}ms` }}>
              {item}
              <span className="thanks-zzz fx absolute -top-3 -right-2 text-xl" style={{ animationDelay: `${i * 450}ms` }}>
                ✨
              </span>
            </span>
          ))}
        </div>
        <h2 className="mt-6 font-script text-4xl text-gold sm:text-5xl">A surprise on your desk!</h2>
        <p className="mx-auto mt-2 max-w-md text-cream/90">
          You walked in, and there it was: a gift on your desk, picked just for you. Say thank you to the Santa who made your Christmas at work.
        </p>
      </section>

      {!open ? (
        <EmptyState icon={Snowflake} title="The wall opens soon">
          Once names are drawn and gifts start flying, come back here to say thank you.
        </EmptyState>
      ) : (
        <>
          <div className="rise rounded-3xl border border-gold/35 bg-paper p-5 shadow-[var(--shadow-soft)] sm:p-6" style={{ "--i": 2 } as React.CSSProperties}>
            <ThanksForm />
          </div>

          {notes.length === 0 ? (
            <EmptyState icon={Heart} title="No notes yet">
              Be the first to say thank you.
            </EmptyState>
          ) : (
            <ul className="grid gap-5 sm:grid-cols-2">
              {notes.map((n, i) => (
                <li
                  key={n.id}
                  className={`rise relative rounded-sm border border-gold/40 bg-[#fffaf0] p-5 pt-7 shadow-[var(--shadow-soft)] ${TILT[i % TILT.length]}`}
                  style={{ "--i": Math.min(i, 8) } as React.CSSProperties}
                >
                  <span aria-hidden className={`absolute -top-2 left-1/2 h-5 w-16 -translate-x-1/2 -rotate-2 ${TAPE[i % TAPE.length]}`} />
                  <p className="font-script text-2xl text-santa">Dear Santa,</p>
                  <p className="mt-1 break-words whitespace-pre-wrap">{n.body}</p>
                  {n.images.length > 0 && (
                    <div className={`mt-3 grid gap-2 ${n.images.length > 1 ? "grid-cols-2" : ""}`}>
                      {n.images.map((src, k) => (
                        <a key={src} href={src} target="_blank" rel="noreferrer" className="flex justify-center rounded-lg border-4 border-white bg-white/70 shadow-[var(--shadow-soft)] ring-1 ring-gold/40" aria-label={`Open picture ${k + 1} of the gift ${n.author.displayName} got`}>
                          {/* eslint-disable-next-line @next/next/no-img-element -- our own small, private image */}
                          <img src={src} alt={`The gift ${n.author.displayName} got`} loading="lazy" className="block h-auto max-h-80 w-auto max-w-full rounded object-contain" />
                        </a>
                      ))}
                    </div>
                  )}
                  <p className="mt-3 flex items-start gap-1.5 text-sm text-muted">
                    <Heart className="mt-1.5 size-4 shrink-0 fill-santa text-santa" aria-hidden />
                    <span className="min-w-0 font-script text-xl break-words text-pine">with love, {n.author.displayName}</span>
                  </p>
                  <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted">
                    <span>{formatDateTimeIST(n.createdAt)}</span>
                    {(n.mine || isAdmin) && (
                      <ConfirmForm
                        action={deleteThanksAction}
                        confirm={{
                          title: n.mine ? "Delete your thank-you note?" : "Delete this note?",
                          message: "It's removed from the wall, with its picture. This can't be undone.",
                          confirmLabel: "Delete note",
                        }}
                      >
                        <input type="hidden" name="noteId" value={n.id} />
                        <button type="submit" className="-mr-2 min-h-11 cursor-pointer px-2 font-bold transition hover:text-santa">
                          Delete
                        </button>
                      </ConfirmForm>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Page>
  );
}
