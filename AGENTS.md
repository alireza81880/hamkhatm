# AGENTS.md — هم‌نوا (HamNava)

Single Cloudflare Worker: Svelte 5 + Vite frontend in `src/` and Hono API in `worker/`, backed by D1 and KV.
UI is Persian, RTL, and must work inside the Eitaa WebView as well as a normal browser.
Read `design-guideline.md`, `architecture.md` and `ICONS.md` before changing visuals.

## Commands
- `npm run dev` — Vite dev server (browser preview runs in local demo mode)
- `npm run check` — svelte-check + worker TypeScript check
- `npm run build` — production build into `dist/`
- `npm run db:migrate:local` / `npm run db:migrate:remote`
- `npm run deploy` — build + `wrangler deploy` (only when the user approves a deploy)

## UI writing
Buttons are the verb and the thing ("ساخت ختم", "ارسال دعوت"), errors say what happened and how to fix it,
confirmations name the action and the thing, toasts lead with the thing and a past-tense verb, empty states
point forward with one action, Sentence case (Persian normal casing), numerals as digits, no «لطفاً» in controls,
never «آیا مطمئن هستید؟». One name per concept. Glossary and names: `ux-writing.json`.
Check with `node .agents/skills/ux-writing/scripts/check-ux-writing.mjs src`.
Client error copy lives in `src/lib/errors.ts` — never render raw server or JS error text.
All UI copy is Persian; code, identifiers, file names and commit messages stay English.

## Icons
All icons live in `src/icons/<object>.svg` and are rendered through `src/components/Icon.svelte`.
Rules, canvas, stroke weight and the icon list are in `ICONS.md`. Do not paste icon-library paths.
The app icon is `public/app-icon.svg` / `public/favicon.svg` and `src/components/BrandMark.svelte`.

## Design system
Semantic tokens are defined in `src/app.css` (`:root` light + `:root[data-theme="dark"]`).
Light theme is Foxhole-VPN inspired (warm paper, fox-orange accent, aurora).
The bottom navigation is the liquid-glass dock (`.liquid-dock`) and should stay a floating pill.
Respect `prefers-reduced-motion` and `prefers-reduced-transparency`.

## Git
Do not create commits, push or deploy unless the user asks.
When asked, use Conventional Commits in English and keep unrelated user changes out of the commit.
