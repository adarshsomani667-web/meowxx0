/**
 * Payment Webhook Starter — Stripe / Lemon Squeezy / Razorpay
 * -----------------------------------------------------------------------------
 * Configure your payment provider webhook URL to point to:
 *   https://<your-vercel-domain>/api/webhook-credits
 *
 * Add WEBHOOK_SECRET to Vercel Environment Variables, verify your provider's
 * HMAC signature before trusting any payload, and call add_credits_idempotent.
 */
import crypto from 'node:crypto';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const secret = process.env.WEBHOOK_SECRET;
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!secret || !supabaseUrl || !serviceKey) {
    return res.status(503).json({ error: 'Webhook environment variables not configured yet.' });
  }

  // Example shared-secret header verification (replace with Stripe/LemonSqueezy/Razorpay HMAC)
  const incomingSig = req.headers['x-meowxx0-signature'] || '';
  const bodyStr = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
  const expected = crypto.createHmac('sha256', secret).update(bodyStr).digest('hex');

  if (!incomingSig || incomingSig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(incomingSig), Buffer.from(expected))) {
    return res.status(401).json({ error: 'Invalid webhook signature.' });
  }

  const { userId, provider, paymentId, credits, amountLabel } = req.body || {};
  if (!userId || !paymentId || !Number(credits)) {
    return res.status(400).json({ error: 'Missing required payment fields.' });
  }

  const rpcRes = await fetch(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/add_credits_idempotent`, {
    method: 'POST',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      p_user_id: userId,
      p_provider: provider || 'manual',
      p_external_payment_id: String(paymentId),
      p_credits: Number(credits),
      p_amount_label: amountLabel || null,
    }),
  });

  if (!rpcRes.ok) {
    return res.status(500).json({ error: 'Failed to credit account.' });
  }

  const added = await rpcRes.json();
  return res.status(200).json({ ok: true, credited: Boolean(added) });
}
