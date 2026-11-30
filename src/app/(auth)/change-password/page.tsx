import Link from "next/link";
import { ArrowLeft, KeyRound } from "lucide-react";
import { Page } from "@/components/page";
import { Button, Card } from "@/components/ui";
import { requireSignedIn } from "@/lib/server/auth/current-user";
import { logoutAction } from "../actions";
import { ChangePasswordForm } from "./change-password-form";

export const metadata = { title: "Change password · RBS Secret Santa" };

const dateFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

export default async function ChangePasswordPage() {
  const user = await requireSignedIn();
  return (
    <Page className="w-full max-w-md">
      <Card title={user.mustChangePassword ? "Pick a new password" : "Change password"}>
        {user.mustChangePassword && (
          <div className="mb-5 flex items-start gap-3 rounded-2xl bg-gold/15 p-4 text-sm">
            <KeyRound className="mt-0.5 size-5 shrink-0 text-gold-ink" aria-hidden />
            <p>
              {user.passwordResetAt ? `Your password was reset by an admin on ${dateFormat.format(user.passwordResetAt)}. ` : ""}
              Enter the temporary password you were given, then choose your own. If you didn&apos;t ask for a reset, tell Sai or Alan.
            </p>
          </div>
        )}
        <ChangePasswordForm />
        {user.mustChangePassword ? (
          <form action={logoutAction} className="mt-4">
            <Button variant="quiet" type="submit" className="w-full">
              Log out
            </Button>
          </form>
        ) : (
          <Link href="/" className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-muted transition hover:text-santa">
            <ArrowLeft className="size-4" aria-hidden /> Back to home
          </Link>
        )}
      </Card>
    </Page>
  );
}
