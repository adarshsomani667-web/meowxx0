# meowxX0 — AI Shanghai Portrait Studio & Virtual Try-On

A launch-ready startup frontend + serverless API blueprint built for global users.

## What's Inside
- `index.html` — Full landing page, 5 curated Shanghai studio sets, Before/After slider, interactive studio, global currency pricing, and credit modal.
- `styles.css` — Custom dark luxury editorial atelier design system (responsive from 360px mobile to desktop).
- `app.js` — Live client-side color grading, photo & outfit uploads, `1 free portrait/day` quota tracking (with UTC reset countdown), credit wallet simulation, and download export.
- `assets/` — Optimized AI-generated original Shanghai studio sample portraits (including a matching Before/After identity pair).
- `api/generate.js` — Serverless backend starter for securely enforcing daily limits with **Supabase** and calling **Gemini / fal.ai / Replicate** image models.

## Launch Roadmap (\$0 Upfront Hosting)
1. **Deploy Frontend (Free):** Push this folder to GitHub and connect to **Vercel**, **Netlify**, or **Cloudflare Pages** (auto-deploys in ~30 seconds with HTTPS).
2. **Add Auth + Database (Free Tier):** Create a **Supabase** project with Google Sign-In and a `profiles` table:
   ```sql
   create table profiles (
     id uuid primary key references auth.users(id),
     credits integer not null default 0,
     last_free_date date,
     created_at timestamptz default now()
   );
   ```
3. **Connect Live AI Model (Pay-per-image):** Add `GEMINI_API_KEY` or `FAL_KEY` to your Vercel Environment Variables and wire `api/generate.js` to your chosen portrait editing / virtual try-on model.
4. **Accept Global Payments (\$0 monthly fee):** Connect **Stripe** or **Lemon Squeezy** (global) or **Razorpay** (India UPI/cards) webhooks to increment `profiles.credits` on successful checkout.
