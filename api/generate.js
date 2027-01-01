/**
 * meowxX0 — Live AI Shanghai Studio Portrait & Virtual Try-On Endpoint (Vercel)
 * -----------------------------------------------------------------------------
 * Required Vercel Environment Variables:
 *   SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 *   GEMINI_API_KEY
 *
 * Optional Environment Variables:
 *   GEMINI_IMAGE_MODEL   (defaults to 'gemini-nano-banana-3'; or 'gemini-3.1-flash-lite-image')
 *   ALLOWED_ORIGIN       (defaults to same-origin; set to '*' or your custom domain if needed)
 */

const STUDIO_DIRECTIONS = {
  'fairy-pond':
    'Set in a luxury dark teal-charcoal Shanghai photography studio beside a shallow dark reflective water surface surrounded by mossy stones, draped sheer ivory chiffon, and floating blush-pink and ivory hydrangeas. Dramatic warm golden-white rim backlight illuminating silky hair edges and translucent petals, balanced with soft diffused frontal fill light and delicate specular water glints. Luminous porcelain skin with subtle rosy blush, gentle highlight bloom.',
  'golden-haze':
    'Set in a poetic smoky Shanghai editorial studio with dramatic warm amber and honey-gold volumetric backlighting slicing through soft atmospheric haze. Glowing rim halo along profile, wispy hair strands, and shoulders fading into rich velvety espresso shadows. Warm honey film color grade with soft halation.',
  'sage-beauty':
    'Set against a smooth matte sage-green seamless studio backdrop. Even, silky beauty-dish softbox lighting creating gentle contrast and crisp natural eye catchlights. Fresh luminous porcelain skin with soft rosy cheek blush, glossy peach-pink lips, K-pop/Shanghai idol beauty concept editorial portrait.',
  'airy-editorial':
    'Set in a bright airy minimalist warm-white daylight Shanghai loft studio with soft diffused window illumination. Warm-neutral editorial lookbook color grading, delicate natural film grain, fresh candid editorial elegance.',
  'couture-tryon':
    'Set in a refined dark obsidian fashion studio with soft overhead spotlighting and warm cream rim light over a misty slate backdrop. Magazine-cover Vogue China editorial tone with razor-sharp fabric weave, silk sheen, and luxury texture fidelity.',
};

const GARMENT_DESCRIPTIONS = {
  'Ivory Floral Lace Gown': 'a delicate champagne-ivory floral-lace spaghetti-strap gown with a gathered chiffon skirt',
  'Blush Pointelle Knit': 'a cozy pastel blush-pink pointelle ribbed knit sweater with long cuffed sleeves',
  'Pearl Organza Jacket': 'a modern neo-Chinese ivory silk halter top layered under a sheer embroidered pearl organza jacket with delicate silver threadwork',
  'White Ruffled Blouse': 'a crisp white ruffled off-the-shoulder cotton editorial blouse',
};

function parseDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  return { mimeType, data: match[2] };
}

async function supabaseFetch(url, serviceKey, path, options = {}) {
  const res = await fetch(`${url.replace(/\/$/, '')}${path}`, {
    ...options,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { ok: res.ok, status: res.status, data: json, raw: text };
}

async function verifyUserFromJwt(supabaseUrl, serviceKey, authHeader) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const jwt = authHeader.slice(7).trim();
  if (!jwt) return null;

  const res = await fetch(`${supabaseUrl.replace(/\/$/, '')}/auth/v1/user`, {
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${jwt}`,
    },
  });
  if (!res.ok) return null;
  return res.json();
}

export default async function handler(req, res) {
  const allowedOrigin = process.env.ALLOWED_ORIGIN || req.headers.origin || '*';
  res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
  const GEMINI_IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || 'gemini-nano-banana-3';

  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !GEMINI_API_KEY) {
    return res.status(503).json({
      error: 'Live backend is not configured yet. Add SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and GEMINI_API_KEY in Vercel Environment Variables.',
      code: 'BACKEND_NOT_CONFIGURED',
    });
  }

  // 1. Authenticate user via Supabase JWT
  const user = await verifyUserFromJwt(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, req.headers.authorization);
  if (!user || !user.id) {
    return res.status(401).json({ error: 'Please sign in first to generate your portrait.', code: 'AUTH_REQUIRED' });
  }

  const { portraitDataUrl, outfitDataUrl, presetId, garmentName, prompt, grading } = req.body || {};
  const portrait = parseDataUrl(portraitDataUrl);
  if (!portrait) {
    return res.status(400).json({ error: 'Please upload a clear JPG, PNG, or WEBP portrait photo.' });
  }
  const outfit = outfitDataUrl ? parseDataUrl(outfitDataUrl) : null;

  // Guard against oversized payloads (> ~4.5 MB base64 combined)
  const totalLen = portrait.data.length + (outfit ? outfit.data.length : 0);
  if (totalLen > 6_000_000) {
    return res.status(413).json({ error: 'Uploaded images are too large. Please use smaller photos (client auto-compresses on upload).' });
  }

  // 2. Atomically consume 1 free daily portrait OR 1 credit
  const quotaRes = await supabaseFetch(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, '/rest/v1/rpc/consume_generation_quota', {
    method: 'POST',
    body: JSON.stringify({ p_user_id: user.id }),
  });

  if (!quotaRes.ok || !quotaRes.data) {
    return res.status(500).json({ error: 'Could not check account quota. Please try again.' });
  }

  if (!quotaRes.data.allowed) {
    return res.status(402).json({
      error: "You've used today's free portrait. Add credits to keep generating!",
      code: 'QUOTA_DEPLETED',
      freeRemaining: 0,
      creditsRemaining: quotaRes.data.credits_remaining ?? 0,
    });
  }

  const usedType = quotaRes.data.used_type;

  // 3. Build editorial portrait + virtual try-on prompt
  const setDirection = STUDIO_DIRECTIONS[presetId] || STUDIO_DIRECTIONS['sage-beauty'];
  const presetGarment = GARMENT_DESCRIPTIONS[garmentName];

  const gradeNotes = [];
  if (grading && typeof grading === 'object') {
    if (Number(grading.warmth) >= 15) gradeNotes.push('warm golden-amber color balance');
    if (Number(grading.warmth) <= -10) gradeNotes.push('cool crisp editorial color balance');
    if (Number(grading.glow) >= 22) gradeNotes.push('subtle dreamy lens bloom and soft highlight halation');
    if (Number(grading.contrast) >= 16) gradeNotes.push('sculpted cinematic shadow contrast');
  }

  const compiledPrompt = [
    'Transform the person in the first uploaded photo into an ultra-realistic, high-fashion Shanghai photography studio editorial portrait.',
    'STRICTLY preserve the exact facial identity, eyes, nose, lips, bone structure, age, and skin undertone of the person from the first photo.',
    'Keep natural skin texture and authentic features — never distort or replace the face.',
    setDirection,
    outfit
      ? 'VIRTUAL TRY-ON: Dress the person naturally in the EXACT clothing garment shown in the second uploaded photo, matching its exact color, pattern, fabric weave, seams, and silhouette, realistically lit by the studio light.'
      : presetGarment
      ? `Dress the person in ${presetGarment}.`
      : 'Style the subject in an elevated minimalist outfit that harmonizes naturally with the studio set.',
    gradeNotes.length ? `Color grading preference: ${gradeNotes.join(', ')}.` : '',
    prompt && String(prompt).trim() ? `User creative direction: ${String(prompt).trim().slice(0, 500)}` : '',
    'Shot on an 85mm f/1.8 editorial prime lens, shallow depth of field, ultra-sharp focus on eyes, zero text, zero watermarks.',
  ]
    .filter(Boolean)
    .join(' ');

  const parts = [
    { text: compiledPrompt },
    { inlineData: { mimeType: portrait.mimeType, data: portrait.data } },
  ];
  if (outfit) {
    parts.push({ inlineData: { mimeType: outfit.mimeType, data: outfit.data } });
  }

  // 4. Call Gemini Image Generation & Editing API
  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_IMAGE_MODEL)}:generateContent`;
    const aiRes = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': GEMINI_API_KEY,
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          responseModalities: ['TEXT', 'IMAGE'],
          imageConfig: {
            aspectRatio: '3:4',
            imageSize: usedType === 'credit' ? '2K' : '1K',
          },
        },
      }),
    });

    const aiJson = await aiRes.json().catch(() => null);

    if (!aiRes.ok || !aiJson) {
      throw new Error(aiJson?.error?.message || `AI provider returned HTTP ${aiRes.status}`);
    }

    const candidates = aiJson.candidates || [];
    let outputImage = null;
    for (const cand of candidates) {
      const candParts = cand?.content?.parts || [];
      for (const part of candParts) {
        if (part.inlineData?.data && part.inlineData?.mimeType?.startsWith('image/')) {
          outputImage = `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
          break;
        }
      }
      if (outputImage) break;
    }

    if (!outputImage) {
      throw new Error('The AI model did not return an image. Please try another portrait or prompt.');
    }

    // Best-effort log (non-fatal)
    supabaseFetch(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, '/rest/v1/generations', {
      method: 'POST',
      body: JSON.stringify({
        user_id: user.id,
        preset_id: presetId || 'sage-beauty',
        used_type: usedType,
        had_outfit: Boolean(outfit),
        status: 'succeeded',
      }),
    }).catch(() => {});

    return res.status(200).json({
      imageDataUrl: outputImage,
      usedType,
      freeRemaining: quotaRes.data.free_remaining ?? 0,
      creditsRemaining: quotaRes.data.credits_remaining ?? 0,
      model: GEMINI_IMAGE_MODEL,
    });
  } catch (err) {
    // Always refund the user's free daily photo or credit if generation failed!
    await supabaseFetch(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, '/rest/v1/rpc/refund_generation_quota', {
      method: 'POST',
      body: JSON.stringify({ p_user_id: user.id, p_used_type: usedType }),
    }).catch(() => {});

    return res.status(502).json({
      error: err?.message || 'Generation failed. Your quota/credit was refunded automatically.',
      refunded: true,
    });
  }
}
