import Link from "next/link";
import { redirect } from "next/navigation";
import { Page } from "@/components/page";
import { Card } from "@/components/ui";
import { getCurrentUser } from "@/lib/server/auth/current-user";
import { SignupForm } from "./signup-form";

export const metadata = { title: "Create account · RBS Secret Santa" };

export default async function SignupPage() {
  if (await getCurrentUser()) redirect("/");
  return (
    <Page className="w-full max-w-md">
      <Card title="Join the fun!" subtitle="Create your account. An admin will let you into the draw.">
        <SignupForm />
        <p className="mt-6 border-t border-gold/25 pt-4 text-sm text-muted">
          Already have an account?{" "}
          <Link href="/login" className="font-bold text-santa underline decoration-gold/60 underline-offset-4 hover:decoration-santa">
            Log in
          </Link>
        </p>
      </Card>
    </Page>
  );
}
