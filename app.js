const PRESETS = {
  'fairy-pond': {
    name: 'Fairy Pond',
    img: 'assets/fairy-pond.jpg',
    prompt: 'Moody teal-charcoal backdrop, dark reflective water surface, floating blush hydrangeas, golden-white rim backlight, luminous porcelain skin, dreamy highlight halation.',
    warmth: 18,
    glow: 26,
    contrast: 14,
    sat: 6,
  },
  'golden-haze': {
    name: 'Golden Haze',
    img: 'assets/golden-haze.jpg',
    prompt: 'Smoky amber studio haze, volumetric honey-gold sunbeams, delicate hair halo, velvety espresso shadows, soft cinematic 85mm bloom.',
    warmth: 30,
    glow: 34,
    contrast: 18,
    sat: 10,
  },
  'sage-beauty': {
    name: 'Sage Beauty',
    img: 'assets/sage-beauty.jpg',
    prompt: 'Clean matte sage-green seamless backdrop, softbox beauty-dish catchlights, fresh rosy blush, glossy lips, crisp porcelain editorial portrait.',
    warmth: 4,
    glow: 14,
    contrast: 6,
    sat: 8,
  },
  'airy-editorial': {
    name: 'Airy Daylight',
    img: 'assets/airy-editorial.jpg',
    prompt: 'Bright warm-white daylight studio, airy diffused shadows, candid natural smile, subtle analog film grain, clean magazine lookbook grade.',
    warmth: 10,
    glow: 12,
    contrast: 4,
    sat: 4,
  },
  'couture-tryon': {
    name: 'Obsidian Couture',
    img: 'assets/couture-tryon.jpg',
    prompt: 'Refined dark obsidian studio, overhead soft spotlight, crisp silk weave fidelity, neo-Chinese pearl organza drape, warm cream rim light.',
    warmth: 6,
    glow: 16,
    contrast: 20,
    sat: -4,
  },
};

const CURRENCIES = {
  USD: { symbol: '$', rate: 1 },
  EUR: { symbol: '€', rate: 0.92 },
  GBP: { symbol: '£', rate: 0.79 },
  INR: { symbol: '₹', rate: 84 },
};

const STORAGE_KEY = 'meowxx0_studio_state_v1';

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function loadState() {
  const defaults = {
    lastFreeDate: null,
    credits: 0,
    history: [],
    currency: 'USD',
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors in preview mode
  }
}

const state = loadState();
let activePreset = 'fairy-pond';
let selectedGarment = 'Auto Studio Styling';
let uploadedPortraitUrl = null;
let uploadedOutfitUrl = null;
let uploadedOutfitName = null;
let isGenerating = false;
let toastTimer = null;

// Live backend state (automatically activated on Vercel when env vars are set)
const runtime = {
  liveMode: false,
  apiBaseUrl: (window.MEOWXX0_CONFIG?.API_BASE_URL || '').replace(/\/$/, ''),
  supabase: null,
  session: null,
  checkoutUrls: {},
};

// Elements
const navQuotaLabel = document.getElementById('nav-quota-label');
const navQuotaDot = document.getElementById('nav-quota-dot');
const navCreditsLabel = document.getElementById('nav-credits-label');
const navAuthBtn = document.getElementById('nav-auth-btn');
const studioDailyVal = document.getElementById('studio-daily-val');
const studioCreditVal = document.getElementById('studio-credit-val');
const studioHint = document.getElementById('studio-hint');
const generateBtn = document.getElementById('generate-btn');
const stageImg = document.getElementById('stage-result-img');
const stageHalation = document.getElementById('stage-halation');
const stageSetName = document.getElementById('stage-set-name');
const stageGarmentName = document.getElementById('stage-garment-name');
const stageBadge = document.getElementById('stage-badge');
const stageRendering = document.getElementById('stage-rendering');
const renderPhase = document.getElementById('render-phase');
const renderSub = document.getElementById('render-sub');
const stylePrompt = document.getElementById('style-prompt');
const historyGrid = document.getElementById('history-grid');
const resetCountdown = document.getElementById('reset-countdown');
const toggleOriginalBtn = document.getElementById('toggle-original-btn');
const creditsModal = document.getElementById('credits-modal');
const creditsModalNote = document.getElementById('credits-modal-note');
const modalTitle = document.getElementById('modal-title');
const modalCopy = document.getElementById('modal-copy');
const authModal = document.getElementById('auth-modal');
const authStatusNote = document.getElementById('auth-status-note');
const toast = document.getElementById('toast');

const ctrlWarmth = document.getElementById('ctrl-warmth');
const ctrlGlow = document.getElementById('ctrl-glow');
const ctrlContrast = document.getElementById('ctrl-contrast');
const ctrlSat = document.getElementById('ctrl-sat');

function freeRemainingToday() {
  return state.lastFreeDate === todayKey() ? 0 : 1;
}

function showToast(msg) {
  toast.textContent = msg;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, 3200);
}

// Compress uploaded images client-side (keeps mobile photos fast & well under API size limits)
function compressImageFile(file, maxDim = 1280, quality = 0.86) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported image format.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// Convert a local same-origin demo asset URL to base64 data URL when needed in Live Mode
async function urlToDataUrl(url) {
  if (url.startsWith('data:')) return url;
  const res = await fetch(url);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('Failed to load image'));
    r.readAsDataURL(blob);
  });
}

function updateQuotaUI() {
  const free = freeRemainingToday();
  navQuotaLabel.textContent = free > 0 ? '1 Free Today' : 'Daily Used';
  navQuotaDot.classList.toggle('depleted', free === 0);
  navCreditsLabel.textContent = `${state.credits} cr`;
  studioDailyVal.textContent = free > 0 ? '1 remaining' : '0 left today';
  studioCreditVal.textContent = `${state.credits}`;

  if (runtime.liveMode && !runtime.session) {
    generateBtn.textContent = 'Sign In to Generate — Free Daily';
  } else if (free > 0) {
    generateBtn.textContent = runtime.liveMode
      ? 'Generate AI Portrait — Free Daily'
      : 'Generate Portrait — Free Daily';
  } else if (state.credits > 0) {
    generateBtn.textContent = `Generate Portrait — Use 1 Credit (${state.credits} left)`;
  } else {
    generateBtn.textContent = 'Unlock Credits to Generate More';
  }
}

function updateCountdown() {
  const now = new Date();
  const nextUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0));
  const diff = Math.max(0, nextUtc - now);
  const h = Math.floor(diff / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  resetCountdown.textContent = `Next free reset in ${h}h ${m}m`;
}

function buildFilterString() {
  const w = Number(ctrlWarmth.value);
  const g = Number(ctrlGlow.value);
  const c = Number(ctrlContrast.value);
  const s = Number(ctrlSat.value);

  document.getElementById('val-warmth').textContent = w;
  document.getElementById('val-glow').textContent = g;
  document.getElementById('val-contrast').textContent = c;
  document.getElementById('val-sat').textContent = s;

  const brightness = 1 + g * 0.0022;
  const contrast = 1 + c * 0.0065;
  const saturate = 1 + s * 0.01;
  const sepia = Math.max(0, w * 0.007);
  const hue = w < 0 ? w * 0.45 : 0;

  return `brightness(${brightness.toFixed(3)}) contrast(${contrast.toFixed(3)}) saturate(${saturate.toFixed(3)}) sepia(${sepia.toFixed(3)}) hue-rotate(${hue.toFixed(1)}deg)`;
}

function applyLiveGrade() {
  stageImg.style.filter = buildFilterString();
  stageHalation.style.opacity = (Number(ctrlGlow.value) / 62).toFixed(2);
}

function selectPreset(presetId, scrollToStudio = false) {
  const p = PRESETS[presetId];
  if (!p) return;
  activePreset = presetId;

  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.preset === presetId);
  });

  stageSetName.textContent = p.name;
  stageImg.src = p.img;
  stageBadge.textContent = runtime.liveMode ? 'Studio Set · Ready' : 'Preview · Live Grade';
  stylePrompt.value = p.prompt;
  ctrlWarmth.value = p.warmth;
  ctrlGlow.value = p.glow;
  ctrlContrast.value = p.contrast;
  ctrlSat.value = p.sat;
  applyLiveGrade();

  if (scrollToStudio) {
    document.getElementById('studio').scrollIntoView({ behavior: 'smooth' });
    showToast(`Loaded "${p.name}" studio preset`);
  }
}

function renderHistory() {
  if (!state.history.length) {
    historyGrid.innerHTML = '<p class="history-empty">Your generated studio portraits will appear here.</p>';
    return;
  }
  historyGrid.innerHTML = '';
  state.history.slice(0, 8).forEach((item) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'history-thumb';
    btn.title = `${item.presetName} · ${item.garment}`;
    btn.innerHTML = `<img src="${item.img}" alt="${item.presetName}" />`;
    btn.addEventListener('click', () => {
      stageImg.src = item.img;
      stageSetName.textContent = item.presetName;
      stageGarmentName.textContent = item.garment;
      stageBadge.textContent = item.live ? 'AI Studio Render' : 'Saved Render';
      ctrlWarmth.value = item.warmth;
      ctrlGlow.value = item.glow;
      ctrlContrast.value = item.contrast;
      ctrlSat.value = item.sat;
      applyLiveGrade();
    });
    historyGrid.appendChild(btn);
  });
}

function setCurrency(code) {
  const c = CURRENCIES[code];
  if (!c) return;
  state.currency = code;
  saveState();

  document.querySelectorAll('.currency-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.currency === code);
  });

  document.querySelectorAll('.price-val[data-usd]').forEach((el) => {
    const usd = Number(el.dataset.usd);
    const amount = Math.round(usd * c.rate);
    el.textContent = `${c.symbol}${amount.toLocaleString('en-US')}`;
  });
}

function openCreditsModal(reason = 'default') {
  if (reason === 'depleted') {
    modalTitle.textContent = "You've used today's free portrait";
    modalCopy.textContent = 'Your next free Shanghai studio photo unlocks automatically tomorrow (UTC). Or add a credit pack below to keep generating right now.';
  } else {
    modalTitle.textContent = 'Add meowxX0 credits';
    modalCopy.textContent = 'Credits never expire and work across all studio lighting sets, high-res downloads, and virtual clothing try-ons.';
  }
  creditsModalNote.textContent = runtime.liveMode
    ? 'Payments process securely via Stripe / Lemon Squeezy / Razorpay once checkout links are added.'
    : 'Preview mode: clicking a pack adds credits locally so you can test the complete user flow.';
  creditsModal.hidden = false;
}

function handlePackClick(credits, packName) {
  const url = runtime.checkoutUrls?.[String(credits)];
  if (runtime.liveMode && url) {
    const sep = url.includes('?') ? '&' : '?';
    const uid = runtime.session?.user?.id ? `${sep}client_reference_id=${encodeURIComponent(runtime.session.user.id)}` : '';
    window.open(`${url}${uid}`, '_blank', 'noopener');
    creditsModal.hidden = true;
    showToast(`Opening secure checkout for ${packName}`);
    return;
  }

  if (runtime.liveMode) {
    creditsModal.hidden = true;
    showToast('Add CHECKOUT_URL env vars in Vercel to activate live payments.');
    return;
  }

  state.credits += credits;
  saveState();
  updateQuotaUI();
  creditsModal.hidden = true;
  showToast(`+${credits} credits added (${packName} demo)`);
}

// Live Mode initialization (Supabase + /api/config auto-discovery)
async function syncProfileFromSupabase() {
  if (!runtime.supabase || !runtime.session?.user?.id) return;
  const { data } = await runtime.supabase
    .from('profiles')
    .select('credits, last_free_date')
    .eq('id', runtime.session.user.id)
    .maybeSingle();
  if (data) {
    state.credits = data.credits ?? 0;
    state.lastFreeDate = data.last_free_date || null;
  }
  updateQuotaUI();
}

async function initBackend() {
  let cfg = {
    liveMode: Boolean(window.MEOWXX0_CONFIG?.SUPABASE_URL && window.MEOWXX0_CONFIG?.SUPABASE_ANON_KEY),
    supabaseUrl: window.MEOWXX0_CONFIG?.SUPABASE_URL || '',
    supabaseAnonKey: window.MEOWXX0_CONFIG?.SUPABASE_ANON_KEY || '',
    checkoutUrls: {},
  };

  // Auto-detect Vercel /api/config when running on a dynamic host (skip on github.io unless API_BASE_URL is set)
  const isGithubPages = window.location.hostname.endsWith('.github.io');
  if (!isGithubPages || runtime.apiBaseUrl) {
    try {
      const res = await fetch(`${runtime.apiBaseUrl}/api/config`, { cache: 'no-store' });
      if (res.ok) {
        const remote = await res.json();
        cfg = { ...cfg, ...remote };
      }
    } catch {
      // Fall back gracefully to Preview Mode
    }
  }

  if (!cfg.liveMode || !cfg.supabaseUrl || !cfg.supabaseAnonKey || !window.supabase) {
    return;
  }

  runtime.liveMode = true;
  runtime.checkoutUrls = cfg.checkoutUrls || {};
  runtime.supabase = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);

  navAuthBtn.hidden = false;
  studioHint.innerHTML = 'Live Studio connected. Your uploaded photo is processed securely server-side and never sold or shared.';

  const { data: { session } } = await runtime.supabase.auth.getSession();
  runtime.session = session;
  navAuthBtn.textContent = session ? 'Sign Out' : 'Sign In';
  if (session) await syncProfileFromSupabase();
  updateQuotaUI();

  runtime.supabase.auth.onAuthStateChange(async (_event, nextSession) => {
    runtime.session = nextSession;
    navAuthBtn.textContent = nextSession ? 'Sign Out' : 'Sign In';
    if (nextSession) {
      authModal.hidden = true;
      await syncProfileFromSupabase();
      showToast('Signed in to meowxX0 Atelier');
    } else {
      state.credits = 0;
      state.lastFreeDate = null;
      updateQuotaUI();
    }
  });
}

// Before/After Slider
const compareRange = document.getElementById('compare-range');
const compareBeforeClip = document.getElementById('compare-before-clip');
const compareHandle = document.getElementById('compare-handle');

function updateCompare(val) {
  const pct = Math.max(0, Math.min(100, Number(val)));
  compareBeforeClip.style.clipPath = `inset(0 ${100 - pct}% 0 0)`;
  compareHandle.style.left = `${pct}%`;
}
compareRange.addEventListener('input', (e) => updateCompare(e.target.value));
updateCompare(compareRange.value);

// Mobile nav
const menuToggle = document.getElementById('menu-toggle');
const mobileMenu = document.getElementById('mobile-menu');
menuToggle.addEventListener('click', () => {
  const open = !mobileMenu.hidden;
  mobileMenu.hidden = open;
  menuToggle.setAttribute('aria-expanded', String(!open));
});
mobileMenu.querySelectorAll('a').forEach((link) => {
  link.addEventListener('click', () => {
    mobileMenu.hidden = true;
    menuToggle.setAttribute('aria-expanded', 'false');
  });
});

// Preset pickers & gallery load buttons
document.querySelectorAll('.preset-btn').forEach((btn) => {
  btn.addEventListener('click', () => selectPreset(btn.dataset.preset));
});
document.querySelectorAll('.use-preset-btn').forEach((btn) => {
  btn.addEventListener('click', () => selectPreset(btn.dataset.preset, true));
});

// Sliders live update
[ctrlWarmth, ctrlGlow, ctrlContrast, ctrlSat].forEach((input) => {
  input.addEventListener('input', applyLiveGrade);
});

// Wardrobe chips
document.querySelectorAll('#wardrobe-chips .chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('#wardrobe-chips .chip').forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
    selectedGarment = chip.dataset.garment;
    uploadedOutfitUrl = null;
    uploadedOutfitName = null;
    stageGarmentName.textContent = selectedGarment;
  });
});

// Uploads (auto-compressed)
const portraitInput = document.getElementById('portrait-input');
const portraitEmpty = document.getElementById('portrait-empty');
const portraitPreviewWrap = document.getElementById('portrait-preview-wrap');
const portraitPreviewImg = document.getElementById('portrait-preview-img');
const portraitDropzone = document.getElementById('portrait-dropzone');

function setPortraitPreview(url) {
  uploadedPortraitUrl = url;
  portraitPreviewImg.src = url;
  portraitEmpty.hidden = true;
  portraitPreviewWrap.hidden = false;
  toggleOriginalBtn.hidden = false;
}

portraitInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const compressed = await compressImageFile(file);
    setPortraitPreview(compressed);
  } catch (err) {
    showToast(err.message || 'Could not load photo');
  }
});

['dragover', 'dragenter'].forEach((evt) => {
  portraitDropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    portraitDropzone.classList.add('dragover');
  });
});
['dragleave', 'drop'].forEach((evt) => {
  portraitDropzone.addEventListener(evt, () => {
    portraitDropzone.classList.remove('dragover');
  });
});
portraitDropzone.addEventListener('drop', async (e) => {
  e.preventDefault();
  const file = e.dataTransfer?.files?.[0];
  if (!file || !file.type.startsWith('image/')) return;
  try {
    const compressed = await compressImageFile(file);
    setPortraitPreview(compressed);
  } catch (err) {
    showToast(err.message || 'Could not load photo');
  }
});

document.getElementById('use-demo-photo-btn').addEventListener('click', () => {
  setPortraitPreview('assets/before-raw.jpg');
  showToast('Demo selfie loaded');
});

const outfitInput = document.getElementById('outfit-input');
const outfitEmpty = document.getElementById('outfit-empty');
const outfitPreviewWrap = document.getElementById('outfit-preview-wrap');
const outfitPreviewImg = document.getElementById('outfit-preview-img');
const clearOutfitBtn = document.getElementById('clear-outfit-btn');

outfitInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const compressed = await compressImageFile(file, 1024, 0.84);
    uploadedOutfitUrl = compressed;
    outfitPreviewImg.src = compressed;
    outfitEmpty.hidden = true;
    outfitPreviewWrap.hidden = false;
    clearOutfitBtn.hidden = false;
    uploadedOutfitName = file.name.replace(/\.[^.]+$/, '');
    stageGarmentName.textContent = `Custom Outfit: ${uploadedOutfitName}`;
    document.querySelectorAll('#wardrobe-chips .chip').forEach((c) => c.classList.remove('active'));
  } catch (err) {
    showToast(err.message || 'Could not load outfit photo');
  }
});

clearOutfitBtn.addEventListener('click', () => {
  outfitInput.value = '';
  outfitEmpty.hidden = false;
  outfitPreviewWrap.hidden = true;
  clearOutfitBtn.hidden = true;
  uploadedOutfitUrl = null;
  uploadedOutfitName = null;
  selectedGarment = 'Auto Studio Styling';
  stageGarmentName.textContent = selectedGarment;
  const firstChip = document.querySelector('#wardrobe-chips .chip');
  if (firstChip) firstChip.classList.add('active');
});

// Hold Original button
function showOriginal(show) {
  if (!uploadedPortraitUrl) return;
  if (show) {
    stageImg.dataset.currentSrc = stageImg.src;
    stageImg.src = uploadedPortraitUrl;
    stageImg.style.filter = 'none';
    stageHalation.style.opacity = '0';
    stageBadge.textContent = 'Original Photo';
  } else if (stageImg.dataset.currentSrc) {
    stageImg.src = stageImg.dataset.currentSrc;
    applyLiveGrade();
    stageBadge.textContent = runtime.liveMode ? 'AI Studio Render' : 'Generated · Demo Render';
  }
}
toggleOriginalBtn.addEventListener('pointerdown', () => showOriginal(true));
toggleOriginalBtn.addEventListener('pointerup', () => showOriginal(false));
toggleOriginalBtn.addEventListener('pointerleave', () => showOriginal(false));

// Generation Flow (real API in Live Mode, smooth demo fallback in Preview Mode)
generateBtn.addEventListener('click', async () => {
  if (isGenerating) return;

  // LIVE MODE
  if (runtime.liveMode) {
    if (!runtime.session) {
      authModal.hidden = false;
      return;
    }
    if (!uploadedPortraitUrl) {
      showToast('Please upload your photo first (or click "Use demo selfie")');
      return;
    }

    isGenerating = true;
    generateBtn.disabled = true;
    stageRendering.hidden = false;
    renderPhase.textContent = 'Lighting your portrait in Shanghai...';
    renderSub.textContent = uploadedOutfitUrl
      ? 'Preserving your face & draping your custom outfit'
      : `Rendering "${PRESETS[activePreset].name}" editorial grade`;

    try {
      const portraitDataUrl = await urlToDataUrl(uploadedPortraitUrl);
      const outfitDataUrl = uploadedOutfitUrl ? await urlToDataUrl(uploadedOutfitUrl) : null;

      const res = await fetch(`${runtime.apiBaseUrl}/api/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${runtime.session.access_token}`,
        },
        body: JSON.stringify({
          portraitDataUrl,
          outfitDataUrl,
          presetId: activePreset,
          garmentName: uploadedOutfitName ? null : selectedGarment,
          prompt: stylePrompt.value.trim(),
          grading: {
            warmth: Number(ctrlWarmth.value),
            glow: Number(ctrlGlow.value),
            contrast: Number(ctrlContrast.value),
            sat: Number(ctrlSat.value),
          },
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (res.status === 402 || data.code === 'QUOTA_DEPLETED') {
        state.lastFreeDate = todayKey();
        state.credits = data.creditsRemaining ?? 0;
        updateQuotaUI();
        openCreditsModal('depleted');
        return;
      }

      if (!res.ok || !data.imageDataUrl) {
        throw new Error(data.error || 'Generation failed. Please try again.');
      }

      state.credits = data.creditsRemaining ?? state.credits;
      if (data.usedType === 'free') state.lastFreeDate = todayKey();

      stageImg.src = data.imageDataUrl;
      stageBadge.textContent = data.usedType === 'credit' ? 'AI Studio · 2K Credit Render' : 'AI Studio · Free Daily';
      applyLiveGrade();

      state.history.unshift({
        img: data.imageDataUrl,
        presetName: PRESETS[activePreset].name,
        garment: uploadedOutfitName ? `Custom: ${uploadedOutfitName}` : selectedGarment,
        warmth: Number(ctrlWarmth.value),
        glow: Number(ctrlGlow.value),
        contrast: Number(ctrlContrast.value),
        sat: Number(ctrlSat.value),
        live: true,
        ts: Date.now(),
      });
      state.history = state.history.slice(0, 8);
      renderHistory();
      updateQuotaUI();
      showToast('Your AI studio portrait is ready!');
    } catch (err) {
      showToast(err.message || 'Generation error');
    } finally {
      stageRendering.hidden = true;
      generateBtn.disabled = false;
      isGenerating = false;
    }
    return;
  }

  // PREVIEW / DEMO MODE
  const free = freeRemainingToday();
  if (free === 0 && state.credits <= 0) {
    openCreditsModal('depleted');
    return;
  }

  const usedFree = free > 0;
  isGenerating = true;
  generateBtn.disabled = true;
  stageRendering.hidden = false;

  const phases = [
    ['Reading facial geometry...', 'Locking natural identity & skin texture'],
    [uploadedOutfitName ? 'Draping your uploaded outfit...' : `Preparing ${selectedGarment}...`, 'Simulating silk & knit rim-light reflections'],
    [`Lighting "${PRESETS[activePreset].name}" set...`, 'Applying color grade & subtle lens bloom'],
  ];

  for (const [title, sub] of phases) {
    renderPhase.textContent = title;
    renderSub.textContent = sub;
    await new Promise((r) => setTimeout(r, 850));
  }

  if (usedFree) {
    state.lastFreeDate = todayKey();
  } else {
    state.credits -= 1;
  }

  const preset = PRESETS[activePreset];
  state.history.unshift({
    img: preset.img,
    presetName: preset.name,
    garment: uploadedOutfitName ? `Custom: ${uploadedOutfitName}` : selectedGarment,
    warmth: Number(ctrlWarmth.value),
    glow: Number(ctrlGlow.value),
    contrast: Number(ctrlContrast.value),
    sat: Number(ctrlSat.value),
    live: false,
    ts: Date.now(),
  });
  state.history = state.history.slice(0, 10);
  saveState();

  stageImg.src = preset.img;
  stageBadge.textContent = usedFree ? 'Free Daily Render · Demo' : 'Credit Render · Demo';
  applyLiveGrade();
  renderHistory();
  updateQuotaUI();

  stageRendering.hidden = true;
  generateBtn.disabled = false;
  isGenerating = false;

  showToast(usedFree ? 'Generated your free portrait for today!' : 'Portrait rendered (1 credit used)');
});

// Download graded image via canvas
document.getElementById('download-btn').addEventListener('click', () => {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.filter = buildFilterString();
    ctx.drawImage(img, 0, 0);
    const link = document.createElement('a');
    link.download = `meowxX0-${activePreset}.jpg`;
    link.href = canvas.toDataURL('image/jpeg', 0.92);
    link.click();
    showToast('Portrait downloaded');
  };
  img.src = stageImg.src;
});

// Auth modal actions
navAuthBtn.addEventListener('click', async () => {
  if (runtime.session && runtime.supabase) {
    await runtime.supabase.auth.signOut();
    showToast('Signed out');
    return;
  }
  authModal.hidden = false;
});
document.getElementById('auth-modal-close').addEventListener('click', () => {
  authModal.hidden = true;
});
authModal.addEventListener('click', (e) => {
  if (e.target === authModal) authModal.hidden = true;
});
document.getElementById('google-signin-btn').addEventListener('click', async () => {
  if (!runtime.supabase) return;
  const { error } = await runtime.supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin + window.location.pathname },
  });
  if (error) showToast(error.message);
});
document.getElementById('email-auth-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!runtime.supabase) return;
  const email = document.getElementById('auth-email-input').value.trim();
  if (!email) return;
  authStatusNote.textContent = 'Sending magic link...';
  const { error } = await runtime.supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: window.location.origin + window.location.pathname },
  });
  authStatusNote.textContent = error
    ? error.message
    : 'Check your email inbox for your one-click sign-in link!';
});

// Currency, Credits Modal
document.querySelectorAll('.currency-btn').forEach((btn) => {
  btn.addEventListener('click', () => setCurrency(btn.dataset.currency));
});

document.getElementById('nav-quota-btn').addEventListener('click', () => openCreditsModal());
document.getElementById('open-credits-btn').addEventListener('click', () => openCreditsModal());
document.getElementById('modal-close-btn').addEventListener('click', () => {
  creditsModal.hidden = true;
});
creditsModal.addEventListener('click', (e) => {
  if (e.target === creditsModal) creditsModal.hidden = true;
});

document.querySelectorAll('.buy-pack-btn, .modal-pack-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    handlePackClick(Number(btn.dataset.credits), btn.dataset.name);
  });
});

// Initialize
selectPreset('fairy-pond');
setCurrency(state.currency);
updateQuotaUI();
renderHistory();
updateCountdown();
setInterval(updateCountdown, 60000);
initBackend();
