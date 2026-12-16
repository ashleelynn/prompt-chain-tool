"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "./actions";
import { ThemePicker } from "./theme-picker";

// Babble Admin's header (humor-admin/app/admin-nav.tsx): wordmark and account on top, grouped tabs below.
// The admin link opens Babble Admin, which edits the same chains.
const ADMIN_URL = "https://humor-admin-alpha.vercel.app";

export function ToolNav({ email }: { email: string }) {
  const pathname = usePathname();
  const onChains = pathname === "/" || pathname.startsWith("/prompt-chains") || pathname.startsWith("/chains");
  return (
    <header className="topbar">
      <div className="topbar-row">
        <Link href="/" className="wordmark">
          Babble <em>Prompt Chains</em>
        </Link>
        {email && (
          <form action={signOut} className="whoami">
            <span className="muted small">{email}</span>
            <button className="btn ghost small" type="submit">
              Sign out
            </button>
          </form>
        )}
      </div>
      <div className="nav-row">
        <nav className="nav-groups" aria-label="Sections">
          <div className="nav-group">
            <span className="nav-group-label">AI</span>
            <div className="tabs">
              <Link href="/" className="tab" aria-current={onChains ? "page" : undefined}>
                Prompt chains
              </Link>
              <a href={ADMIN_URL} className="tab">
                Babble Admin ↗
              </a>
            </div>
          </div>
        </nav>
        <ThemePicker />
      </div>
    </header>
  );
}
