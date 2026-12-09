# Andaaza

Free reality TV prediction game. Fans pick before an event locks, see how the crowd split, get a shareable timestamped receipt, challenge friends and climb a leaderboard. No money, no prizes, no betting.

Stack: Next.js (App Router), Supabase (Postgres, row level security, anonymous and Google auth), Vercel.

## What's in Phase 0

- Pick without signing in (anonymous session), then link Google to keep picks
- Crowd split revealed right after picking
- Receipt page with a generated share image (`/p/[id]`)
- Friend challenge link (`/vs/[userId]`), the friend's picks revealed only after you pick
- Season leaderboard, with more points for correct picks that fewer fans made
- Admin page (`/admin`): seasons, picks, lock times, settle, void, undo
- Terms, privacy, 18+ confirmation, not-affiliated notice

## Run locally

```bash
cp .env.example .env.local   # fill in real values
npm install
npm run dev
```

See [SETUP.md](SETUP.md) for Supabase, Google and Vercel setup.

Fonts: Bricolage Grotesque and Figtree, under the SIL Open Font License (see `assets/fonts/`).
