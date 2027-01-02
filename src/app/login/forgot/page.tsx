import { redirect } from "next/navigation";
import { requestPasswordReset } from "@/lib/password-reset";

async function request(formData: FormData) {
  "use server";
  await requestPasswordReset(String(formData.get("email") ?? ""));
  redirect("/login/forgot?sent=1");
}

export default async function ForgotPassword({ searchParams }: { searchParams: Promise<{ sent?: string }> }) {
  const { sent } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <form action={request} className="card w-full max-w-sm space-y-4">
        <h1>Forgot password</h1>
        {sent ? (
          <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
            If that email has an account, a reset link will arrive within a few minutes. Check Spam too.
            The link works for 30 minutes only.
          </p>
        ) : (
          <>
            <p className="text-sm text-slate-700">
              Enter your account email. We will send you a link to choose a new password.
            </p>
            <div>
              <label className="label" htmlFor="email">Email</label>
              <input className="input" id="email" name="email" type="email" autoComplete="username" required />
            </div>
            <button className="btn w-full">Send reset link</button>
          </>
        )}
        <p className="muted text-xs">
          No email came? Staff: tell the Owner, who can reset it in Users &amp; roles. Owner: use the reset
          script on the server (DEPLOY.md).
        </p>
        <a href="/login" className="block text-center text-sm underline">Back to sign in</a>
      </form>
    </main>
  );
}
