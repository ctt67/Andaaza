# Setup guide

About 20 to 30 minutes. A laptop is easier than a phone for steps 1 to 3.

## 1. Supabase

1. Create a new project (not the Careviews one). Pick the Mumbai region if offered.
2. Open **SQL Editor > New query**, paste all of `supabase/migrations/0001_init.sql`, and click **Run**. Then do the same with `0002_grants.sql`, `0003_fair_counting.sql`, `0004_leagues_and_tracking.sql` and `0005_streaks_double_down.sql`, in that order. Each should finish with "Success".
3. Go to **Authentication > Sign In / Providers** (the name varies slightly):
   - Turn on **Allow anonymous sign-ins**. This lets people pick before signing in.
   - Turn on **Allow manual linking**. This lets an anonymous player attach Google and keep their picks.
   - Turn on the **Google** provider (step 2 below gives you the keys it asks for).
4. Go to **Authentication > URL Configuration**:
   - Site URL: your live address, e.g. `https://andaaza.in`
   - Redirect URLs: add `https://andaaza.in/** (and keep your vercel.app address while switching)` and `http://localhost:3000/auth/callback`
5. From **Project Settings > API**, keep these three handy (don't share them): Project URL, anon or publishable key, service role or secret key.

## 2. Google sign-in

You may be able to reuse the Google Cloud project from Careviews.

1. In Google Cloud Console, go to **APIs & Services > Credentials > Create credentials > OAuth client ID** (type: Web application).
2. Under **Authorised redirect URIs**, add the callback URL shown on Supabase's Google provider page. It looks like `https://<your-project>.supabase.co/auth/v1/callback`.
3. Copy the Client ID and Client secret into Supabase's Google provider settings and save.
4. On the **OAuth consent screen**, set the app name (Andaaza) and publish it, or add test users while testing.

## 3. Vercel

1. **Add New > Project**, import this GitHub repo. Framework is detected as Next.js.
2. Before deploying, add the environment variables from `.env.example` with your real values.
3. Deploy. Every push to `main` redeploys automatically.
4. After the first deploy, make sure `NEXT_PUBLIC_SITE_URL` and the Supabase URLs from step 1.4 match your real address, then redeploy.

## 4. First game

1. Open `/admin` and sign in with a Google account listed in `ADMIN_EMAILS`.
2. **New season**: show `Bigg Boss`, season `Bigg Boss 20 Finale`, slug `bb20-finale`, status Live.
3. **Add a pick** three times, for example:
   - "Who wins Bigg Boss 20?" (Winner), with the finalists one per line
   - "Who's the runner-up?" (Runner-up)
   - "Who's evicted next?" (Eviction), with the nominated contestants
4. Set each lock time **before the episode is shot**, not before it airs. Results leak online before telecast.
5. Open the home page on your phone and make a pick to test the whole flow.

## 5. After each result

In `/admin`, tick the winning option(s) and press **Settle**. Every correct pick scores 50, plus up to 50 more the fewer signed-in fans made that call. A Double Down pick scores double if right and minus 25 if wrong. Crowd percentages count signed-in players only. Use **Void** for walkouts or cancelled evictions, **Undo result** if you settled the wrong one, and **Wipe all picks** (type RESET) to clear test picks before launch.

## Renaming the brand

Edit `src/lib/brand.ts`. The name, tagline and disclaimer are used everywhere from there.
