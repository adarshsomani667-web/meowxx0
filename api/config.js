/**
 * Public runtime config endpoint served by Vercel.
 * Only exposes safe PUBLIC keys (never exposes service_role or GEMINI_API_KEY!).
 */
export default function handler(req, res) {
  const supabaseUrl = process.env.SUPABASE_URL || '';
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || '';
  const liveReady = Boolean(
    supabaseUrl &&
      supabaseAnonKey &&
      process.env.SUPABASE_SERVICE_ROLE_KEY &&
      process.env.GEMINI_API_KEY
  );

  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({
    liveMode: liveReady,
    supabaseUrl: liveReady ? supabaseUrl : '',
    supabaseAnonKey: liveReady ? supabaseAnonKey : '',
    checkoutUrls: {
      '15': process.env.CHECKOUT_URL_15 || '',
      '40': process.env.CHECKOUT_URL_40 || '',
      '140': process.env.CHECKOUT_URL_140 || '',
    },
  });
}
