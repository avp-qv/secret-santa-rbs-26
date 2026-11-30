import Link from "next/link";
import { redirect } from "next/navigation";
import { Page } from "@/components/page";
import { Card } from "@/components/ui";
import { getCurrentUser } from "@/lib/server/auth/current-user";
import { LoginForm } from "./login-form";

export const metadata = { title: "Log in · RBS Secret Santa" };

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");
  return (
    <Page className="w-full max-w-md">
      <Card title="Welcome back!" subtitle="Log in to see your wishlist and your Secret Santa mission.">
        <LoginForm />
        <div className="mt-6 space-y-1 border-t border-gold/25 pt-4 text-sm text-muted">
          <p>
            New here?{" "}
            <Link href="/signup" className="font-bold text-santa underline decoration-gold/60 underline-offset-4 hover:decoration-santa">
              Create an account
            </Link>
          </p>
          <p>Forgot your password? Ask Sai or Alan to reset it.</p>
        </div>
      </Card>
    </Page>
  );
}
