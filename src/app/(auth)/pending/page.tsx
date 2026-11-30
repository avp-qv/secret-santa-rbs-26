import { redirect } from "next/navigation";
import { Hourglass } from "lucide-react";
import { Page } from "@/components/page";
import { Button, Card } from "@/components/ui";
import { requireSignedIn } from "@/lib/server/auth/current-user";
import { logoutAction } from "../actions";

export const metadata = { title: "Waiting for approval · RBS Secret Santa" };

export default async function PendingPage() {
  const user = await requireSignedIn();
  if (user.mustChangePassword) redirect("/change-password");
  if (user.status === "active") redirect("/");
  return (
    <Page className="w-full max-w-md">
      <Card title={`Thanks, ${user.displayName.split(" ")[0]}!`}>
        <div className="flex items-start gap-3 rounded-2xl bg-gold/15 p-4">
          <Hourglass className="mt-0.5 size-5 shrink-0 text-gold-ink" aria-hidden />
          <p>
            Your account is waiting for Sai or Alan to let you in. Once you&apos;re approved you&apos;ll be in the draw
            and can build your wishlist. Check back soon!
          </p>
        </div>
        <form action={logoutAction} className="mt-6">
          <Button variant="quiet" type="submit" className="w-full">
            Log out
          </Button>
        </form>
      </Card>
    </Page>
  );
}
