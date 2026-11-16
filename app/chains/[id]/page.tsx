import { notFound } from "next/navigation";
import { type AdminGeneration, type CaptionRow, count, formatWhen, photoUrl, requireAdmin } from "@/lib/admin";
import { moodFor } from "@/lib/confessions";
import { THEMES, themeFor } from "@/lib/photo-booth";
import { ConfirmButton } from "../../confirm-button";
import { Notices, Shell } from "../../shell";
import { addStep, deleteChain, deleteStep, moveStep, updateChain, updateStep } from "../actions";
import { GenerateForm } from "./generate-form";

export const dynamic = "force-dynamic";

type Chain = { id: number; name: string; description: string | null; is_active: boolean; created_at: string };
type Step = { id: number; position: number; title: string; template: string };
type Req = { id: number; created_at: string; status: string; error: string | null; generation_id: number | null; duration_ms: number | null };

const PLACEHOLDERS = ["count", "moods", "theme", "context", "terms", "examples"];

// Shows {{placeholders}} highlighted inside a step's prompt.
function Template({ text }: { text: string }) {
  return (
    <pre className="prompt">
      {text.split(/(\{\{\w+\}\})/g).map((part, i) => (/^\{\{\w+\}\}$/.test(part) ? <mark key={i}>{part}</mark> : part))}
    </pre>
  );
}

export default async function ChainPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ msg?: string; err?: string }>;
}) {
  const { supabase, user } = await requireAdmin();
  const { id: rawId } = await params;
  const { msg, err } = await searchParams;
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) notFound();

  const [cRes, sRes, rRes] = await Promise.all([
    supabase.from("prompt_chains").select("id, name, description, is_active, created_at").eq("id", id).maybeSingle(),
    supabase.from("prompt_chain_steps").select("id, position, title, template").eq("chain_id", id).order("position"),
    supabase
      .from("generation_requests")
      .select("id, created_at, status, error, generation_id, duration_ms")
      .eq("chain_id", id)
      .order("created_at", { ascending: false }),
  ]);
  const chain = cRes.data as Chain | null;
  if (!chain) notFound();
  const steps = (sRes.data ?? []) as Step[];
  const requests = (rRes.data ?? []) as Req[];

  // VIEW media produced by this chain: the drops its logged requests point at.
  const genIds = [...new Set(requests.map((r) => r.generation_id).filter((g): g is number => g !== null))];
  const [gRes, capRes] = genIds.length
    ? await Promise.all([
        supabase.rpc("admin_generations"),
        supabase.from("captions").select("id, generation_id, position, created_at, mood, body, score").in("generation_id", genIds),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];
  const wanted = new Set(genIds);
  const drops = ((gRes.data ?? []) as AdminGeneration[]).filter((g) => wanted.has(g.id));
  const captions = (capRes.data ?? []) as CaptionRow[];
  const failed = requests.filter((r) => r.status !== "succeeded");
  const loadError = sRes.error?.message ?? rRes.error?.message ?? gRes.error?.message ?? capRes.error?.message;

  return (
    <Shell
      email={user.email ?? ""}
      crumb={{ href: "/", label: "All chains" }}
      title={chain.name}
      lede={chain.description ?? undefined}
    >
      <Notices msg={msg} err={err ?? loadError} />

      <div className="layout-2">
        <div className="stack">
          <section className="panel" id="steps" aria-labelledby="steps-h">
            <div className="row">
              <h2 id="steps-h">Steps</h2>
              <span className="muted small">{count(steps.length, "step")} · run top to bottom</span>
            </div>

            {steps.length === 0 ? (
              <p className="empty">No steps yet. Add the first one below.</p>
            ) : (
              <ol className="steps">
                {steps.map((s, i) => (
                  <li key={s.id} className="step" id={`step-${s.id}`}>
                    <span className="step-num" aria-hidden="true">
                      {s.position}
                    </span>
                    <div className="step-body">
                      <div className="step-head">
                        <p className="step-title">
                          <span className="sr-only">Step {s.position}: </span>
                          {s.title}
                        </p>
                        <div className="step-tools">
                          <form action={moveStep}>
                            <input type="hidden" name="id" value={s.id} />
                            <input type="hidden" name="chain_id" value={id} />
                            <input type="hidden" name="to" value={s.position - 1} />
                            <button className="btn ghost small icon" type="submit" disabled={i === 0} aria-label={`Move “${s.title}” up to step ${s.position - 1}`} title="Move up">
                              ↑
                            </button>
                          </form>
                          <form action={moveStep}>
                            <input type="hidden" name="id" value={s.id} />
                            <input type="hidden" name="chain_id" value={id} />
                            <input type="hidden" name="to" value={s.position + 1} />
                            <button
                              className="btn ghost small icon"
                              type="submit"
                              disabled={i === steps.length - 1}
                              aria-label={`Move “${s.title}” down to step ${s.position + 1}`}
                              title="Move down"
                            >
                              ↓
                            </button>
                          </form>
                          {steps.length > 2 && (
                            <form action={moveStep}>
                              <input type="hidden" name="id" value={s.id} />
                              <input type="hidden" name="chain_id" value={id} />
                              <select className="field select" name="to" defaultValue={s.position} aria-label={`New position for “${s.title}”`}>
                                {steps.map((o) => (
                                  <option key={o.position} value={o.position}>
                                    Step {o.position}
                                  </option>
                                ))}
                              </select>
                              <button className="btn ghost small" type="submit">
                                Move
                              </button>
                            </form>
                          )}
                        </div>
                      </div>
                      <Template text={s.template} />
                      <details>
                        <summary className="small">Edit step</summary>
                        <form action={updateStep} className="form-grid">
                          <input type="hidden" name="id" value={s.id} />
                          <input type="hidden" name="chain_id" value={id} />
                          <label>
                            Title
                            <input className="field" name="title" required maxLength={80} defaultValue={s.title} />
                          </label>
                          <label>
                            Prompt
                            <textarea className="field" name="template" required maxLength={2000} rows={6} defaultValue={s.template} />
                          </label>
                          <div className="form-row">
                            <button className="btn small" type="submit">
                              Save step
                            </button>
                          </div>
                        </form>
                        <form action={deleteStep} style={{ marginTop: 12 }}>
                          <input type="hidden" name="id" value={s.id} />
                          <input type="hidden" name="chain_id" value={id} />
                          <ConfirmButton message={`Delete step ${s.position}, “${s.title}”? The steps after it move up.`}>Delete step</ConfirmButton>
                        </form>
                      </details>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <form action={addStep} className="panel form-grid" id="add-step">
            <h2>Add a step</h2>
            <input type="hidden" name="chain_id" value={id} />
            <label>
              Title
              <input className="field" name="title" required maxLength={80} placeholder="e.g. Describe the photo" />
            </label>
            <label>
              Prompt
              <textarea
                className="field"
                name="template"
                required
                maxLength={2000}
                rows={5}
                placeholder="e.g. Look at the photo and describe, in plain text, what's in it."
              />
            </label>
            <p className="hint">
              Placeholders filled in at run time: {PLACEHOLDERS.map((p, i) => (
                <span key={p}>
                  {i > 0 && " "}
                  <code>{`{{${p}}}`}</code>
                </span>
              ))}
              . A step that uses <code>{"{{context}}"}</code>, <code>{"{{terms}}"}</code> or <code>{"{{examples}}"}</code> is skipped when that value is empty.
            </p>
            <div className="form-row">
              <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
                Position
                <select className="field select" name="position" defaultValue="">
                  <option value="">At the end (step {steps.length + 1})</option>
                  {steps.map((s) => (
                    <option key={s.id} value={s.position}>
                      Before step {s.position}
                    </option>
                  ))}
                </select>
              </label>
              <button className="btn small" type="submit">
                Add step
              </button>
            </div>
          </form>
        </div>

        <div className="stack">
          <form action={updateChain} className="panel form-grid">
            <div className="row">
              <h2>Chain</h2>
              <span className="muted small">#{chain.id} · created {formatWhen(chain.created_at)}</span>
            </div>
            <input type="hidden" name="id" value={chain.id} />
            <label>
              Name
              <input className="field" name="name" required maxLength={80} defaultValue={chain.name} />
            </label>
            <label>
              Description <span className="hint">(optional)</span>
              <textarea className="field" name="description" rows={3} maxLength={300} defaultValue={chain.description ?? ""} />
            </label>
            <label className="check">
              <input type="checkbox" name="is_active" defaultChecked={chain.is_active} /> Active <span className="hint">(the booth only picks active chains)</span>
            </label>
            <div className="form-row">
              <button className="btn small" type="submit">
                Save chain
              </button>
            </div>
          </form>

          <GenerateForm chainId={chain.id} themes={THEMES} today={themeFor()} disabled={steps.length === 0} />

          <form action={deleteChain} className="panel form-grid danger-zone">
            <h2>Delete chain</h2>
            <p className="muted small">Removes the chain and its {count(steps.length, "step")}. Media it already made stays in the booth.</p>
            <input type="hidden" name="id" value={chain.id} />
            <div className="form-row">
              <ConfirmButton message={`Delete “${chain.name}” and its ${count(steps.length, "step")}? This can’t be undone.`}>Delete chain</ConfirmButton>
            </div>
          </form>
        </div>
      </div>

      <section className="panel" id="media" aria-labelledby="media-h" style={{ marginTop: 20 }}>
        <div className="row">
          <h2 id="media-h">Media from this chain</h2>
          <span className="muted small">
            {count(drops.length, "drop")} · {count(requests.length, "Claude request")}
            {failed.length > 0 && ` · ${failed.length} failed`}
          </span>
        </div>
        {drops.length === 0 ? (
          <p className="empty">Nothing generated with this chain yet. Use Generate media above, or give it a weight in the booth’s mix.</p>
        ) : (
          <ul className="drops">
            {drops.map((g) => {
              const mine = captions.filter((c) => c.generation_id === g.id).sort((a, b) => a.position - b.position);
              return (
                <li key={g.id} className="drop-card">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photoUrl(g.image_path)} alt={g.alt_text ?? ""} loading="lazy" />
                  <div className="drop-body">
                    <p className="eyebrow">
                      Drop #{g.id} · {g.theme}
                    </p>
                    <ul className="caption-list">
                      {mine.map((c) => (
                        <li key={c.id}>
                          <span className="score">{c.score > 0 ? `+${c.score}` : c.score}</span>
                          <span>
                            {c.body} <span className="muted small">({moodFor(c.mood).label})</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p className="muted small">
                      {formatWhen(g.created_at)} · {g.model}
                      {g.context && ` · context: “${g.context}”`}
                    </p>
                    <details>
                      <summary className="small">Prompt Claude got</summary>
                      <pre className="prompt">{g.prompt}</pre>
                    </details>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {failed.length > 0 && (
          <details>
            <summary className="small">Failed requests ({failed.length})</summary>
            <ul className="req-list">
              {failed.map((r) => (
                <li key={r.id}>
                  <span className="pill is-bad">{r.status}</span>
                  <span className="muted">{formatWhen(r.created_at)}</span>
                  <span>{r.error}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </Shell>
  );
}
