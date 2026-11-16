import Link from "next/link";
import { count, requireAdmin } from "@/lib/admin";
import { createChain } from "./chains/actions";
import { Notices, Shell } from "./shell";

export const dynamic = "force-dynamic";

type Chain = { id: number; name: string; description: string | null; is_active: boolean; created_at: string };
type Step = { chain_id: number; position: number; title: string };
type Req = { chain_id: number | null; generation_id: number | null };

// READ every chain; CREATE a new one.
export default async function ChainsPage({ searchParams }: { searchParams: Promise<{ msg?: string; err?: string }> }) {
  const { supabase, user } = await requireAdmin();
  const { msg, err } = await searchParams;

  const [cRes, sRes, rRes, mRes] = await Promise.all([
    supabase.from("prompt_chains").select("id, name, description, is_active, created_at").order("id"),
    supabase.from("prompt_chain_steps").select("chain_id, position, title").order("position"),
    supabase.from("generation_requests").select("chain_id, generation_id"),
    supabase.from("prompt_chain_mix").select("chain_id, weight"),
  ]);
  const chains = (cRes.data ?? []) as Chain[];
  const steps = (sRes.data ?? []) as Step[];
  const media = new Map<number, number>();
  for (const r of (rRes.data ?? []) as Req[]) if (r.chain_id && r.generation_id) media.set(r.chain_id, (media.get(r.chain_id) ?? 0) + 1);
  const weights = new Map(((mRes.data ?? []) as { chain_id: number; weight: number }[]).map((m) => [m.chain_id, m.weight]));
  const loadError = cRes.error?.message ?? sRes.error?.message ?? rRes.error?.message;

  return (
    <Shell
      email={user.email ?? ""}
      title="Prompt chains"
      lede="A chain is an ordered list of prompt steps. When a photo comes in, the steps run top to bottom as one prompt to Claude, which writes the captions."
    >
      <Notices msg={msg} err={err ?? loadError} />

      <div className="layout-2">
        <section aria-labelledby="all-chains">
          <h2 id="all-chains" className="sr-only">
            All chains
          </h2>
          {chains.length === 0 ? (
            <p className="empty">No chains yet. Create one to get started.</p>
          ) : (
            <ul className="chain-list">
              {chains.map((c) => {
                const mine = steps.filter((s) => s.chain_id === c.id);
                return (
                  <li key={c.id}>
                    <Link href={`/chains/${c.id}`} className="chain-card">
                      <div className="row">
                        <h2>{c.name}</h2>
                        <span className={`pill ${c.is_active ? "is-on" : ""}`}>{c.is_active ? "Active" : "Inactive"}</span>
                      </div>
                      {c.description && <p className="muted small">{c.description}</p>}
                      {mine.length > 0 && (
                        <p className="chain-flow" aria-label={`Steps: ${mine.map((s) => s.title).join(", ")}`}>
                          {mine.map((s, i) => (
                            <span key={s.position} style={{ display: "contents" }}>
                              {i > 0 && <span className="arrow">→</span>}
                              <span>
                                {s.position}. {s.title}
                              </span>
                            </span>
                          ))}
                        </p>
                      )}
                      <p className="chain-meta">
                        <span>{count(mine.length, "step")}</span>
                        <span>{count(media.get(c.id) ?? 0, "drop")} generated</span>
                        <span>Booth mix weight {weights.get(c.id) ?? 0}</span>
                      </p>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <form action={createChain} className="panel form-grid">
          <h2>New chain</h2>
          <label>
            Name
            <input className="field" name="name" required maxLength={80} placeholder="e.g. Describe → Joke → Captions" />
          </label>
          <label>
            Description <span className="hint">(optional)</span>
            <textarea className="field" name="description" rows={3} maxLength={300} placeholder="What this chain’s voice is going for." />
          </label>
          <label className="check">
            <input type="checkbox" name="is_active" defaultChecked /> Active
          </label>
          <p className="hint">New chains start at weight 0 in the booth’s mix, so the public booth won’t use one until you raise its weight in Booth Admin.</p>
          <button className="btn" type="submit">
            Create chain
          </button>
        </form>
      </div>
    </Shell>
  );
}
