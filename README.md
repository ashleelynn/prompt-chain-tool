# Prompt Chain Tool

The third app for Babble (after the public site and Babble Admin). Superadmins use it to build the prompt chains that Babble's photo booth sends to Claude.

- **Chains:** create, rename, describe, turn on/off, delete.
- **Steps:** edited in the same editor as the admin's Prompt chains page: drag to reorder (or ↑/↓), add, insert, delete, and save as one transaction. Undo brings back the last saved version.
- **Mix:** set each chain's booth weight, or create a chain from a copy of another one or the starter steps. Saves show a toast with the effect on the next drop.
- **Generate media:** upload a photo and run it through one chain. The result is saved as a real drop and logged with that chain.
- **Media by chain:** each chain page lists every drop that chain produced, with captions, scores and the exact prompt Claude got.
- **Look:** Babble Admin's design system and header, so the two back-office apps match. Light, Dark or System theme (picker in the nav row), remembered per browser.

## Screens

- `/` (also `/prompt-chains`): the mix panel on top, the chain list on the left, and the open chain's step editor and live prompt preview on the right. This is the same page as the admin's Prompt chains page.
- `/chains/[id]`: chain settings, test generation with one chain, media its drops made, and delete.

## Access

Google sign-in, then `profiles.is_superadmin` must be true. This is checked in three places: the middleware, every page and server action (`requireAdmin`), and the database's row-level security.

## Setup

1. Run `humor-admin/supabase/chain-editor-personas.sql` once in the Supabase SQL Editor (it adds `save_chain_steps`, which the step editor uses). Then run `supabase/prompt-chain-tool.sql` (this folder). It opens chains and steps to superadmin writes and adds the reorder/delete functions.
2. Copy `.env.example` to `.env.local` and fill it in (same values as Babble Admin).
3. `npm install && npm run dev` (port 3002).
4. Add the deployed URL's `/auth/callback` to Supabase → Authentication → URL Configuration → Redirect URLs.

## How steps run

A chain's steps are joined top to bottom into one prompt, with `{{placeholders}}` filled in (`count`, `moods`, `theme`, `context`, `terms`, `examples`). A step that uses `{{context}}`, `{{terms}}` or `{{examples}}` is left out when that value is empty. This tool shares its logic with the other two apps. Keep these in step:

- `lib/prompt-template.ts` is a copy of `humor-admin/lib/prompt-template.ts`. The fill-in and skip rules live there.
- `app/globals.css` is `humor-admin/app/globals.css` plus a dark theme and a few tool-only classes at the end. `app/tool-nav.tsx` follows `humor-admin/app/admin-nav.tsx`. Change the admin first, then copy.
- `lib/prompt-chain.ts` and `lib/claude.ts` match `Humor-Project-week1/lib/` (the booth), plus the `chainId` override this tool uses to test one chain.
- The default model is `claude-sonnet-5-5` in all three apps.
- All three apps read and write the same Supabase tables. A step saved here shows up in the admin and the booth.
