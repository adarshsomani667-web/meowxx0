# meowxX0 — AI Shanghai Portrait Studio & Virtual Try-On

A global AI portrait & virtual try-on startup website with **1 free portrait/day**, credit packs, Shanghai editorial lighting presets, and live **Supabase + Gemini + Vercel** backend integration.

## Live Demo
- **GitHub Pages (Preview Mode):** `https://adarshsomani667-web.github.io/meowxx0/`

---

## Go Live with Real AI in 4 Free-Tier Steps

### 1. Create Supabase Project (Free Tier)
1. Go to [supabase.com](https://supabase.com) → **New Project**.
2. Open **SQL Editor → New Query**, paste the entire [`supabase/schema.sql`](supabase/schema.sql), and click **Run**.
   - Creates `profiles`, `generations`, `credit_transactions`, RLS security policies, and atomic `1 free/day` + refund + credit functions.
3. Open **Authentication → Providers** and enable **Email** (on by default) and optionally **Google**.
4. Copy these 3 values from **Project Settings → API**:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY` (public)
   - `SUPABASE_SERVICE_ROLE_KEY` (secret — server only!)

### 2. Get an AI Image Generation Key
1. Go to [aistudio.google.com](https://aistudio.google.com) → **Get API key** → copy your `GEMINI_API_KEY`.
   - Uses `gemini-nano-banana-3` by default (supports portrait identity preservation + multi-image clothing try-on).
   - Optional: set `GEMINI_IMAGE_MODEL` to `gemini-3.1-flash-lite-image` for lower per-image cost.

### 3. Deploy on Vercel (Free Tier)
1. Go to [vercel.com/new](https://vercel.com/new) and import `adarshsomani667-web/meowxx0`.
2. Under **Environment Variables**, add:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `GEMINI_API_KEY`
   - *(Optional later)* `CHECKOUT_URL_15`, `CHECKOUT_URL_40`, `CHECKOUT_URL_140`, `WEBHOOK_SECRET`
3. Click **Deploy**!
   - `/api/config` automatically activates **Live Mode** (`Sign In` button appears, real `1/day` DB tracking turns on, and real AI portraits render!).
4. Add your new Vercel URL under **Supabase → Authentication → URL Configuration → Site URL & Redirect URLs**.

### 4. Accept Payments Worldwide (\$0/month upfront)
- Connect **Lemon Squeezy** / **Stripe** (global) or **Razorpay** (India UPI & cards).
- Set the payment webhook URL to `https://<your-vercel-domain>/api/webhook-credits`.
- Wire your provider's signature verification header to grant credits via the idempotent `add_credits_idempotent` RPC.

---

## Architecture
- `index.html`, `styles.css`, `app.js`, `config.js` — Responsive editorial frontend (runs seamlessly in both Preview Mode and Live Mode)
- `api/config.js` — Safe public runtime config discovery
- `api/generate.js` — Authenticated serverless endpoint calling `gemini-nano-banana-3` with atomic quota deduction & automatic failure refunds
- `api/webhook-credits.js` — Idempotent credit top-up webhook starter
- `supabase/schema.sql` — Database tables, RLS policies, signup trigger, and atomic RPCs
- `vercel.json` — Vercel serverless timeout configuration (`60s`)
