"use client";

import type { ReactNode } from "react";

// A submit button that asks first. Used for every delete.
export function ConfirmButton({ message, className = "btn danger small", children }: { message: string; className?: string; children: ReactNode }) {
  return (
    <button
      className={className}
      type="submit"
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    >
      {children}
    </button>
  );
}
