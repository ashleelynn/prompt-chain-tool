"use client";

import { useActionState } from "react";
import { generateWithChain, type GenerateState } from "../actions";

export function GenerateForm({ chainId, themes, today, disabled }: { chainId: number; themes: string[]; today: string; disabled: boolean }) {
  const [state, action, pending] = useActionState<GenerateState, FormData>(generateWithChain, { error: null });
  return (
    <form action={action} className="panel form-grid" id="generate">
      <h2>Generate media</h2>
      <p className="muted small">Upload a photo and Claude runs it through this chain’s steps, then writes three captions. The result is saved as a drop and listed under Media below.</p>
      <input type="hidden" name="chain_id" value={chainId} />
      <label>
        Photo
        <input className="field" type="file" name="photo" accept="image/jpeg,image/png,image/webp" required />
      </label>
      <label>
        Theme <span className="hint">(fills {"{{theme}}"})</span>
        <input className="field" name="theme" defaultValue={today} maxLength={80} list="themes" />
        <datalist id="themes">
          {themes.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
      </label>
      <label>
        Context <span className="hint">(optional, fills {"{{context}}"})</span>
        <input className="field" name="context" maxLength={120} placeholder="What’s going on in the photo?" />
      </label>
      <button className="btn" type="submit" disabled={pending || disabled}>
        {pending ? "Claude is writing…" : "Generate with this chain"}
      </button>
      {disabled && <p className="hint">Add a step first.</p>}
      {state.error && (
        <p className="notice is-error" role="alert" style={{ margin: 0 }}>
          {state.error}
        </p>
      )}
    </form>
  );
}
