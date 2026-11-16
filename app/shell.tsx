import Link from "next/link";
import type { ReactNode } from "react";
import { signOut } from "./actions";
import { ThemePicker } from "./theme-picker";

export function Shell({
  email,
  title,
  lede,
  crumb,
  children,
}: {
  email: string;
  title: ReactNode;
  lede?: ReactNode;
  crumb?: { href: string; label: string };
  children: ReactNode;
}) {
  return (
    <div className="page">
      <header className="topbar">
        <Link href="/" className="wordmark">
          Prompt <em>Chains</em>
        </Link>
        <div className="topbar-right">
          <ThemePicker />
          <form action={signOut} className="whoami">
            <span className="muted small">{email}</span>
            <button className="btn ghost small" type="submit">
              Sign out
            </button>
          </form>
        </div>
      </header>
      <main>
        <div className="page-head">
          {crumb && (
            <Link href={crumb.href} className="crumb">
              ← {crumb.label}
            </Link>
          )}
          <h1>{title}</h1>
          {lede && <p className="muted">{lede}</p>}
        </div>
        {children}
      </main>
    </div>
  );
}

export function Notices({ msg, err }: { msg?: string; err?: string | null }) {
  return (
    <>
      {msg && (
        <p className="notice" role="status">
          {msg}
        </p>
      )}
      {err && (
        <p className="notice is-error" role="alert">
          {err}
        </p>
      )}
    </>
  );
}
