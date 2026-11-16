"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { BoothAIError, writeCaptions } from "@/lib/claude";
import { MAX_CONTEXT, MAX_PHOTO_BYTES, PHOTO_BUCKET, PHOTO_TYPES, themeFor } from "@/lib/photo-booth";
import { buildBoothPrompt, logGenerationRequest } from "@/lib/prompt-chain";

// Every action re-checks superadmin (requireAdmin), and the database checks it again on each write (RLS).

const oneLine = (v: FormDataEntryValue | null) => String(v ?? "").replace(/\s+/g, " ").trim();
// Templates keep their line breaks; only trailing space and Windows line endings go.
const multiLine = (v: FormDataEntryValue | null) => String(v ?? "").replace(/\r\n/g, "\n").trim();
const idOf = (v: FormDataEntryValue | null) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

// Turns database errors into something an admin can act on.
function explain(message: string) {
  if (/permission denied|row-level security|Could not find the function|schema cache/i.test(message)) {
    return "The database doesn’t allow this yet. Run supabase/prompt-chain-tool.sql in the Supabase SQL Editor once.";
  }
  if (/duplicate key.*prompt_chains_name_key/i.test(message)) return "Another chain already has that name.";
  if (/Superadmins only/i.test(message)) return "Superadmins only.";
  return message;
}

function go(path: string, { msg, err }: { msg?: string; err?: string }, hash = ""): never {
  const q = msg ? `?msg=${encodeURIComponent(msg)}` : err ? `?err=${encodeURIComponent(explain(err))}` : "";
  redirect(`${path}${q}${hash}`);
}

function readChain(formData: FormData) {
  const name = oneLine(formData.get("name"));
  const description = oneLine(formData.get("description"));
  const isActive = formData.get("is_active") === "on";
  if (!name || name.length > 80) return { error: "The name needs 1–80 characters." } as const;
  if (description.length > 300) return { error: "Keep the description under 300 characters." } as const;
  return { name, description: description || null, is_active: isActive } as const;
}

function readStep(formData: FormData) {
  const title = oneLine(formData.get("title"));
  const template = multiLine(formData.get("template"));
  if (!title || title.length > 80) return { error: "The step title needs 1–80 characters." } as const;
  if (!template || template.length > 2000) return { error: "The step prompt needs 1–2,000 characters." } as const;
  return { title, template } as const;
}

// ---------------------------------------------------------------- chains

// CREATE a chain. It joins the booth's mix at weight 0, so it never reaches the booth until
// someone gives it a weight in Booth Admin.
export async function createChain(formData: FormData) {
  const { supabase } = await requireAdmin();
  const chain = readChain(formData);
  if ("error" in chain) go("/", { err: chain.error });

  const { data, error } = await supabase.from("prompt_chains").insert(chain).select("id").single();
  if (error) go("/", { err: error.message });

  const { error: mixError } = await supabase.from("prompt_chain_mix").insert({ chain_id: data.id, weight: 0 });
  if (mixError) console.error("Adding the chain to the mix failed", mixError);

  revalidatePath("/");
  go(`/chains/${data.id}`, { msg: "Chain created. Add its first step below." });
}

// UPDATE a chain's name, description and active flag.
export async function updateChain(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = idOf(formData.get("id"));
  if (!id) go("/", { err: "That chain doesn’t exist." });
  const chain = readChain(formData);
  if ("error" in chain) go(`/chains/${id}`, { err: chain.error });

  const { data, error } = await supabase.from("prompt_chains").update(chain).eq("id", id).select("id");
  if (!error && !data?.length) go(`/chains/${id}`, { err: "permission denied" });
  revalidatePath("/");
  revalidatePath(`/chains/${id}`);
  go(`/chains/${id}`, error ? { err: error.message } : { msg: "Chain saved." });
}

// DELETE a chain. Its steps and mix weight go with it (on delete cascade); past requests and media
// stay, with their chain cleared (on delete set null).
export async function deleteChain(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = idOf(formData.get("id"));
  if (!id) go("/", { err: "That chain doesn’t exist." });

  const { data, error } = await supabase.from("prompt_chains").delete().eq("id", id).select("name");
  if (error) go(`/chains/${id}`, { err: error.message });
  if (!data?.length) go(`/chains/${id}`, { err: "permission denied" });
  revalidatePath("/");
  go("/", { msg: `Deleted “${data[0].name}”.` });
}

// ---------------------------------------------------------------- steps

// CREATE a step, at the end or at a chosen position (the steps after it move down one).
export async function addStep(formData: FormData) {
  const { supabase } = await requireAdmin();
  const chainId = idOf(formData.get("chain_id"));
  if (!chainId) go("/", { err: "That chain doesn’t exist." });
  const step = readStep(formData);
  if ("error" in step) go(`/chains/${chainId}`, { err: step.error }, "#add-step");
  const position = idOf(formData.get("position"));

  const { error } = await supabase.rpc("add_prompt_chain_step", {
    p_chain_id: chainId,
    p_title: step.title,
    p_template: step.template,
    p_position: position,
  });
  revalidatePath(`/chains/${chainId}`);
  go(`/chains/${chainId}`, error ? { err: error.message } : { msg: `Added “${step.title}”.` }, "#steps");
}

// UPDATE a step's title and prompt.
export async function updateStep(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = idOf(formData.get("id"));
  const chainId = idOf(formData.get("chain_id"));
  if (!id || !chainId) go("/", { err: "That step doesn’t exist." });
  const step = readStep(formData);
  if ("error" in step) go(`/chains/${chainId}`, { err: step.error }, `#step-${id}`);

  const { data, error } = await supabase.from("prompt_chain_steps").update(step).eq("id", id).select("id");
  if (!error && !data?.length) go(`/chains/${chainId}`, { err: "permission denied" });
  revalidatePath(`/chains/${chainId}`);
  go(`/chains/${chainId}`, error ? { err: error.message } : { msg: `Saved “${step.title}”.` }, `#step-${id}`);
}

// DELETE a step; the ones after it move up so the chain stays numbered 1, 2, 3…
export async function deleteStep(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = idOf(formData.get("id"));
  const chainId = idOf(formData.get("chain_id"));
  if (!id || !chainId) go("/", { err: "That step doesn’t exist." });

  const { error } = await supabase.rpc("delete_prompt_chain_step", { p_step_id: id });
  revalidatePath(`/chains/${chainId}`);
  go(`/chains/${chainId}`, error ? { err: error.message } : { msg: "Step deleted." }, "#steps");
}

// REORDER: move a step to a new position (e.g. step 2 to step 1); the steps in between shift by one.
export async function moveStep(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = idOf(formData.get("id"));
  const chainId = idOf(formData.get("chain_id"));
  const to = idOf(formData.get("to"));
  if (!id || !chainId || !to) go("/", { err: "That step doesn’t exist." });

  const { error } = await supabase.rpc("move_prompt_chain_step", { p_step_id: id, p_to: to });
  revalidatePath(`/chains/${chainId}`);
  go(`/chains/${chainId}`, error ? { err: error.message } : { msg: `Moved to step ${to}.` }, `#step-${id}`);
}

// ---------------------------------------------------------------- generate

export type GenerateState = { error: string | null };

// GENERATE media with this chain: the booth's flow (photo → Claude → three captions), with the chain
// chosen instead of picked by the mix. Saved as a real drop and logged in generation_requests with
// this chain_id, which is how the chain page finds its media.
export async function generateWithChain(_prev: GenerateState, formData: FormData): Promise<GenerateState> {
  const { supabase } = await requireAdmin();
  const chainId = idOf(formData.get("chain_id"));
  if (!chainId) return { error: "That chain doesn’t exist." };

  const photo = formData.get("photo");
  const context = oneLine(formData.get("context"));
  const theme = oneLine(formData.get("theme")) || themeFor();
  if (!(photo instanceof File) || photo.size === 0) return { error: "Pick a photo first." };
  const extension = PHOTO_TYPES[photo.type];
  if (!extension) return { error: "Photos need to be JPG, PNG or WebP." };
  if (photo.size > MAX_PHOTO_BYTES) return { error: "That photo is over 5 MB." };
  if (context.length > MAX_CONTEXT) return { error: `Keep the context under ${MAX_CONTEXT} characters.` };
  if (theme.length > 80) return { error: "Keep the theme under 80 characters." };

  let built: Awaited<ReturnType<typeof buildBoothPrompt>>;
  try {
    built = await buildBoothPrompt(supabase, { theme, context, chainId });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn’t build the prompt." };
  }
  const { prompt, model } = built;
  const log = { chainId, modelId: model.id, theme, context, prompt };
  const started = Date.now();

  let result: Awaited<ReturnType<typeof writeCaptions>>;
  try {
    result = await writeCaptions({ image: await photo.arrayBuffer(), mimeType: photo.type, prompt, model });
  } catch (e) {
    const message = e instanceof BoothAIError ? e.message : "Claude tripped. Try again.";
    if (!(e instanceof BoothAIError)) console.error("Writing captions failed", e);
    await logGenerationRequest(supabase, {
      ...log,
      generationId: null,
      status: "failed",
      error: message,
      durationMs: Date.now() - started,
      response: e instanceof BoothAIError ? e.response : null,
    });
    revalidatePath(`/chains/${chainId}`);
    return { error: message };
  }
  const durationMs = Date.now() - started;

  const imagePath = `${crypto.randomUUID()}.${extension}`;
  const { error: uploadError } = await supabase.storage.from(PHOTO_BUCKET).upload(imagePath, photo, { contentType: photo.type });
  if (uploadError) return { error: uploadError.message };

  const { data: generation, error } = await supabase
    .from("generations")
    .insert({ image_path: imagePath, theme, alt_text: result.altText, context: context || null, model: result.model, prompt })
    .select("id")
    .single();
  if (error) return { error: error.message };

  const { error: captionsError } = await supabase
    .from("captions")
    .insert(result.captions.map((c, i) => ({ generation_id: generation.id, position: i + 1, mood: c.mood, body: c.body })));
  if (captionsError) return { error: captionsError.message };

  await logGenerationRequest(supabase, { ...log, generationId: generation.id, status: "succeeded", error: null, durationMs, response: result.response });

  revalidatePath(`/chains/${chainId}`);
  revalidatePath("/");
  go(`/chains/${chainId}`, { msg: `Generated drop #${generation.id} with this chain.` }, "#media");
}
