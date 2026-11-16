import { signInWithGoogle } from "../actions";
import { ThemePicker } from "../theme-picker";

export const metadata = { title: "Sign in · Prompt Chain Tool" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="gate">
      <div className="gate-theme">
        <ThemePicker />
      </div>
      <div className="gate-card">
        <p className="eyebrow">The Confession Booth</p>
        <h1>Prompt Chain Tool</h1>
        <p className="muted">Superadmins only. Sign in with the Google account that has admin access.</p>
        <form action={signInWithGoogle}>
          <button className="btn block" type="submit">
            Continue with Google
          </button>
        </form>
        {error && (
          <p className="notice is-error" role="alert">
            Google sign-in didn’t go through. Try again.
          </p>
        )}
      </div>
    </main>
  );
}
