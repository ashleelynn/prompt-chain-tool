import Link from "next/link";
import type { ReactNode } from "react";
import { ToastProvider } from "./toast";
import { ToolNav } from "./tool-nav";

// Same frame as Babble Admin (humor-admin/app/shell.tsx): its header, page head and toast area.
export function Shell({
  email,
  title,
  lede,
  crumb,
  wide,
  children,
}: {
  email: string;
  title: ReactNode;
  lede?: ReactNode;
  crumb?: { href: string; label: string };
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <ToastProvider>
    <div className={wide ? "page is-wide" : "page"}>
      <ToolNav email={email} />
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
    </ToastProvider>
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
