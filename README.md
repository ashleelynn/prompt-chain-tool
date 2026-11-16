# Prompt Chain Tool

The third app for The Confession Booth (after the public booth and Booth Admin). Superadmins use it to build the prompt chains that the booth sends to Claude.

- **Chains:** create, rename, describe, turn on/off, delete.
- **Steps:** add (at the end or before any step), edit, delete, and reorder (↑/↓, or move straight to any position).
- **Generate media:** upload a photo and run it through one chain. The result is saved as a real drop and logged with that chain.
- **Media by chain:** each chain page lists every drop that chain produced, with captions, scores and the exact prompt Claude got.
- **Theme:** Light, Dark or System, remembered per browser.

## Access

Google sign-in, then `profiles.is_superadmin` must be true. This is checked in three places: the middleware, every page and server action (`requireAdmin`), and the database's row-level security.

## Setup

1. Run `supabase/prompt-chain-tool.sql` once in the Supabase SQL Editor. It opens chains and steps to superadmin writes and adds the reorder/delete functions.
2. Copy `.env.example` to `.env.local` and fill it in (same values as Booth Admin).
3. `npm install && npm run dev` (port 3002).
4. Add the deployed URL's `/auth/callback` to Supabase → Authentication → URL Configuration → Redirect URLs.

## How steps run

A chain's steps are joined top to bottom into one prompt, with `{{placeholders}}` filled in (`count`, `moods`, `theme`, `context`, `terms`, `examples`). A step that uses `{{context}}`, `{{terms}}` or `{{examples}}` is left out when that value is empty. `lib/prompt-chain.ts` and `lib/claude.ts` are copies of the booth's; keep them in sync.
