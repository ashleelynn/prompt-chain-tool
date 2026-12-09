import Link from "next/link";
import { notFound } from "next/navigation";
import { type AdminGeneration, type CaptionRow, count, formatWhen, photoUrl, requireAdmin } from "@/lib/admin";
import { moodFor } from "@/lib/confessions";
import { THEMES, themeFor } from "@/lib/photo-booth";
import { ConfirmButton } from "../../confirm-button";
import { Notices, Shell } from "../../shell";
import { deleteChain, updateChain } from "../actions";
import { GenerateForm } from "./generate-form";

export const dynamic = "force-dynamic";

type Chain = { id: number; name: string; description: string | null; is_active: boolean; created_at: string };
type Req = { id: number; created_at: string; status: string; error: string | null; generation_id: number | null; duration_ms: number | null };

// Chain settings, test generation and the drops this chain made. Steps are edited on the workspace (/).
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
    supabase.from("prompt_chain_steps").select("id").eq("chain_id", id),
    supabase
      .from("generation_requests")
      .select("id, created_at, status, error, generation_id, duration_ms")
      .eq("chain_id", id)
      .order("created_at", { ascending: false }),
  ]);
  const chain = cRes.data as Chain | null;
  if (!chain) notFound();
  const stepCount = (sRes.data ?? []).length;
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
      lede={
        <>
          {chain.description ?? ""} {chain.description ? " · " : ""}
          <Link href={`/?chain=${chain.id}`}>Edit its {count(stepCount, "step")}</Link>
        </>
      }
    >
      <Notices msg={msg} err={err ?? loadError} />

      <div className="layout-2">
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
              <input type="checkbox" name="is_active" defaultChecked={chain.is_active} /> Active <span className="hint">(the photo booth only picks active chains)</span>
            </label>
            <div className="form-row">
              <button className="btn small" type="submit">
                Save chain
              </button>
            </div>
          </form>

          <GenerateForm chainId={chain.id} themes={THEMES} today={themeFor()} disabled={stepCount === 0} />

          <form action={deleteChain} className="panel form-grid danger-zone">
            <h2>Delete chain</h2>
            <p className="muted small">Removes the chain and its {count(stepCount, "step")}. Media it already made stays on Babble.</p>
            <input type="hidden" name="id" value={chain.id} />
            <div className="form-row">
              <ConfirmButton message={`Delete “${chain.name}” and its ${count(stepCount, "step")}? This can’t be undone.`}>Delete chain</ConfirmButton>
            </div>
          </form>
        </div>

        <section className="panel" id="media" aria-labelledby="media-h">
          <div className="row">
            <h2 id="media-h">Media from this chain</h2>
            <span className="muted small">
              {count(drops.length, "drop")} · {count(requests.length, "Claude request")}
              {failed.length > 0 && ` · ${failed.length} failed`}
            </span>
          </div>
          {drops.length === 0 ? (
            <p className="empty">Nothing generated with this chain yet. Use Generate media, or give it a weight in the mix.</p>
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
      </div>
    </Shell>
  );
}
