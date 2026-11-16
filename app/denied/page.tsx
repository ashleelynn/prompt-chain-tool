import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { signOut } from "../actions";
import { ThemePicker } from "../theme-picker";

export const metadata = { title: "No access · Prompt Chain Tool" };

export default async function DeniedPage() {
  const supabase = createClient(await cookies());
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  return (
    <main className="gate">
      <div className="gate-theme">
        <ThemePicker />
      </div>
      <div className="gate-card">
        <p className="eyebrow">No access</p>
        <h1>Superadmins only</h1>
        <p className="muted">
          You’re signed in as <strong>{user.email}</strong>, but that account’s profile doesn’t have <code>is_superadmin</code> set.
        </p>
        <form action={signOut}>
          <button className="btn ghost block" type="submit">
            Sign out
          </button>
        </form>
      </div>
    </main>
  );
}
