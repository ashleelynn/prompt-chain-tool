"use client";

import { useEffect, useState, useTransition } from "react";
import { useToast } from "../toast";
import { STARTER_STEPS } from "@/lib/starter-steps";
import { createChain, deleteChain, saveMix } from "./actions";

export type MixChain = { id: number; name: string; is_active: boolean; weight: number; requests: number };

// Shares of drops each active chain gets with these weights, e.g. { 1: 60, 2: 40 }.
function shares(chains: MixChain[], weights: Record<number, number>) {
  const total = chains.filter((c) => c.is_active).reduce((s, c) => s + (weights[c.id] || 0), 0);
  return Object.fromEntries(
    chains.map((c) => [c.id, c.is_active && total > 0 ? Math.round(((weights[c.id] || 0) / total) * 100) : 0]),
  ) as Record<number, number>;
}

// One line saying what the next drop does, so a save visibly means something.
function effectLine(chains: MixChain[], weights: Record<number, number>) {
  const s = shares(chains, weights);
  const on = chains.filter((c) => s[c.id] > 0).sort((a, b) => s[b.id] - s[a.id]);
  if (on.length === 0) return "No chain is on, so drops use the built-in prompt.";
  return `Next drop: ${on.map((c) => `${s[c.id]}% ${c.name}`).join(", ")}`;
}

export function MixEditor({
  chains,
  allChains,
  hasUnsavedSteps,
  onCreated,
}: {
  chains: MixChain[];
  allChains: { id: number; name: string }[];
  hasUnsavedSteps: boolean;
  onCreated: (id: number) => void;
}) {
  const toast = useToast();
  const initial = Object.fromEntries(chains.map((c) => [c.id, c.weight])) as Record<number, number>;
  const [saved, setSaved] = useState(initial);
  const [weights, setWeights] = useState(initial);
  const [flash, setFlash] = useState<number[]>([]);
  const [creating, setCreating] = useState(false);
  const [pending, start] = useTransition();

  // A chain added (or removed) since this loaded: bring its weight in, keep any unsaved edits to the others.
  const ids = chains.map((c) => c.id).join(",");
  useEffect(() => {
    const fresh = Object.fromEntries(chains.map((c) => [c.id, c.weight])) as Record<number, number>;
    const keep = (state: Record<number, number>) =>
      Object.fromEntries(chains.map((c) => [c.id, c.id in state ? state[c.id] : fresh[c.id]])) as Record<number, number>;
    setSaved(keep);
    setWeights(keep);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  const dirty = chains.some((c) => weights[c.id] !== saved[c.id]);
  const share = shares(chains, weights);
  const invalid = chains.some((c) => !Number.isInteger(weights[c.id]) || weights[c.id] < 0 || weights[c.id] > 100);

  function commit(next: Record<number, number>, prev: Record<number, number>, undoable: boolean) {
    const changed = chains.filter((c) => next[c.id] !== prev[c.id]).map((c) => c.id);
    // Optimistic: show the new weights as saved right away; roll back if the server says no.
    setSaved(next);
    setWeights(next);
    start(async () => {
      const res = await saveMix(next);
      if (!res.ok) {
        setSaved(prev);
        setWeights(prev);
        toast({ kind: "error", text: "Mix not saved", detail: res.error });
        return;
      }
      setFlash(changed);
      setTimeout(() => setFlash([]), 1600);
      if (!undoable) return;
      toast({
        kind: "success",
        text: "Mix saved",
        detail: effectLine(chains, next),
        undo: async () => {
          const back = await saveMix(res.data);
          if (!back.ok) throw new Error(back.error);
          const restored = { ...next, ...res.data };
          setSaved(restored);
          setWeights(restored);
        },
      });
    });
  }

  return (
    <form
      className="panel mix-panel"
      onSubmit={(e) => {
        e.preventDefault();
        if (!invalid && dirty) commit(weights, saved, true);
      }}
    >
      <div className="panel-head">
        <div>
          <h2>Prompt chain mix</h2>
          <p className="muted small">Weights are relative: 70 and 30 means about 70% and 30% of drops. 0 turns a chain off.</p>
        </div>
        <div className="panel-actions">
          {!creating && (
            <button type="button" className="btn ghost small" onClick={() => setCreating(true)}>
              + New chain
            </button>
          )}
          {dirty && (
            <button type="button" className="btn ghost small" onClick={() => setWeights(saved)} disabled={pending}>
              Discard
            </button>
          )}
          {dirty ? (
            <button className="btn small" type="submit" disabled={invalid || pending}>
              {pending ? "Saving…" : "Save mix"}
            </button>
          ) : (
            <span className="small editor-status" aria-live="polite">
              {pending ? "Saving…" : "✓ Saved"}
            </span>
          )}
        </div>
      </div>

      {creating && (
        <NewChainForm
          chains={allChains}
          onCancel={() => setCreating(false)}
          onCreate={async (input) => {
            if (hasUnsavedSteps && !window.confirm("You have unsaved step changes on the open chain. Create the new chain and lose them?")) return false;
            const res = await createChain(input);
            if (!res.ok) {
              toast({ kind: "error", text: "Chain not created", detail: res.error });
              return false;
            }
            setCreating(false);
            onCreated(res.data.id);
            setFlash([res.data.id]);
            setTimeout(() => setFlash([]), 1600);
            toast({
              kind: "success",
              text: `${res.data.name} added to the mix`,
              detail: input.weight > 0 ? `Weight ${input.weight}. Edit its steps below.` : "Weight 0, so it's off until you raise it. Edit its steps below.",
              undo: async () => {
                const back = await deleteChain(res.data.id);
                if (!back.ok) throw new Error(back.error);
              },
            });
            return true;
          }}
        />
      )}

      <ul className="mix-list">
        {chains.map((c) => (
          <li key={c.id} className={`mix-row${flash.includes(c.id) ? " is-flash" : ""}`}>
            <div className="mix-name">
              <span>{c.name}</span>
              {!c.is_active && <span className="pill">Inactive</span>}
              <span className="muted small">{c.requests.toLocaleString()} requests so far</span>
            </div>
            <label className="mix-weight">
              <span className="sr-only">Weight for {c.name}</span>
              <input
                className="field weight"
                type="number"
                min={0}
                max={100}
                value={weights[c.id] === undefined || Number.isNaN(weights[c.id]) ? "" : weights[c.id]}
                onChange={(e) => setWeights((w) => ({ ...w, [c.id]: e.target.value === "" ? NaN : Number(e.target.value) }))}
              />
            </label>
            <div className="mix-share" aria-label={`${share[c.id]}% of drops`}>
              <span className="mix-bar">
                <span style={{ width: `${share[c.id]}%` }} />
              </span>
              <b>{c.is_active ? `${share[c.id]}%` : "–"}</b>
            </div>
          </li>
        ))}
      </ul>
      <p className={`small effect-line${dirty ? " is-dirty" : ""}`} aria-live="polite">
        {dirty ? "Unsaved · " : ""}
        {effectLine(chains, weights)}
      </p>
      {invalid && <p className="small error-text">Weights must be whole numbers from 0 to 100.</p>}
    </form>
  );
}

function NewChainForm({
  chains,
  onCreate,
  onCancel,
}: {
  chains: { id: number; name: string }[];
  onCreate: (input: { name: string; description: string; weight: number }) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [weight, setWeight] = useState(20);
  const [pending, start] = useTransition();
  const taken = chains.some((c) => c.name.trim().toLowerCase() === name.trim().toLowerCase());
  const weightOk = Number.isInteger(weight) && weight >= 0 && weight <= 100;
  const valid = !!name.trim() && !taken && weightOk;
  const hint = !name.trim()
    ? "Give it a name to create it."
    : taken
      ? "A chain with that name already exists."
      : !weightOk
        ? "The weight must be a whole number from 0 to 100."
        : weight === 0
          ? "Weight 0: it's saved but off, so no drops use it until you raise it."
          : `Weight ${weight}: real drops start using it right away.`;
  const submit = () =>
    start(async () => {
      await onCreate({ name, description, weight });
    });

  return (
    <div
      className="new-chain"
      role="group"
      aria-labelledby="new-chain-title"
      onKeyDown={(e) => {
        if (e.key === "Escape") onCancel();
        // This sits inside the mix form: Enter here creates the chain instead of saving the mix.
        if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
          e.preventDefault();
          if (valid && !pending) submit();
        }
      }}
    >
      <div className="new-chain-head">
        <h3 id="new-chain-title">New chain</h3>
        <p className="muted small">Name a new caption voice. It starts with the 8 basic steps below, and you edit them after.</p>
      </div>

      <div className="new-chain-grid">
        <label>
          Name
          <input
            className="field"
            value={name}
            maxLength={80}
            autoFocus
            placeholder="e.g. Transplant"
            aria-invalid={taken || undefined}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          <span className="label-row">Weight <span className="label-hint">0–100</span></span>
          <input
            className="field weight"
            type="number"
            min={0}
            max={100}
            value={Number.isNaN(weight) ? "" : weight}
            onChange={(e) => setWeight(e.target.value === "" ? NaN : Number(e.target.value))}
          />
        </label>
        <label className="span-2">
          <span className="label-row">Description <span className="label-hint">optional</span></span>
          <input className="field" value={description} maxLength={300} placeholder="What makes this voice different" onChange={(e) => setDescription(e.target.value)} />
        </label>
      </div>

      <div className="starter-preview">
        <p className="label-hint">Starts with</p>
        <ol>
          {STARTER_STEPS.map((step) => (
            <li key={step.title}>{step.title}</li>
          ))}
        </ol>
      </div>

      <div className="new-chain-foot">
        <p className={`small new-chain-hint${taken || !weightOk ? " is-error" : ""}`} aria-live="polite">
          {hint}
        </p>
        <div className="panel-actions">
          <button type="button" className="btn ghost small" onClick={onCancel} disabled={pending}>
            Cancel
          </button>
          <button type="button" className="btn small create-btn" disabled={pending || !valid} onClick={submit}>
            {pending ? "Creating…" : "Create chain"}
          </button>
        </div>
      </div>
    </div>
  );
}
