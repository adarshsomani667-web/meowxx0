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
let uploadedOutfitName = null;
let isGenerating = false;
let toastTimer = null;

// Elements
const navQuotaLabel = document.getElementById('nav-quota-label');
const navQuotaDot = document.getElementById('nav-quota-dot');
const navCreditsLabel = document.getElementById('nav-credits-label');
const studioDailyVal = document.getElementById('studio-daily-val');
const studioCreditVal = document.getElementById('studio-credit-val');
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
const modalTitle = document.getElementById('modal-title');
const modalCopy = document.getElementById('modal-copy');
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
  }, 2800);
}

function updateQuotaUI() {
  const free = freeRemainingToday();
  navQuotaLabel.textContent = free > 0 ? '1 Free Today' : 'Daily Used';
  navQuotaDot.classList.toggle('depleted', free === 0);
  navCreditsLabel.textContent = `${state.credits} cr`;
  studioDailyVal.textContent = free > 0 ? '1 remaining' : '0 left today';
  studioCreditVal.textContent = `${state.credits}`;

  if (free > 0) {
    generateBtn.textContent = 'Generate Portrait — Free Daily';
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
  stageBadge.textContent = 'Preview · Live Grade';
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
      stageBadge.textContent = 'Saved Render';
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
    modalCopy.textContent = 'Your next free Shanghai studio photo unlocks automatically tomorrow. Or add a credit pack below to keep generating right now.';
  } else {
    modalTitle.textContent = 'Add meowxX0 credits';
    modalCopy.textContent = 'Credits never expire and work across all studio lighting sets, high-res downloads, and virtual clothing try-ons.';
  }
  creditsModal.hidden = false;
}

function grantCredits(amount, packName) {
  state.credits += amount;
  saveState();
  updateQuotaUI();
  creditsModal.hidden = true;
  showToast(`+${amount} credits added (${packName} demo)`);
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
    uploadedOutfitName = null;
    stageGarmentName.textContent = selectedGarment;
  });
});

// Uploads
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

portraitInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => setPortraitPreview(reader.result);
  reader.readAsDataURL(file);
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
portraitDropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  const file = e.dataTransfer?.files?.[0];
  if (!file || !file.type.startsWith('image/')) return;
  const reader = new FileReader();
  reader.onload = () => setPortraitPreview(reader.result);
  reader.readAsDataURL(file);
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

outfitInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    outfitPreviewImg.src = reader.result;
    outfitEmpty.hidden = true;
    outfitPreviewWrap.hidden = false;
    clearOutfitBtn.hidden = false;
    uploadedOutfitName = file.name.replace(/\.[^.]+$/, '');
    stageGarmentName.textContent = `Custom Outfit: ${uploadedOutfitName}`;
    document.querySelectorAll('#wardrobe-chips .chip').forEach((c) => c.classList.remove('active'));
  };
  reader.readAsDataURL(file);
});

clearOutfitBtn.addEventListener('click', () => {
  outfitInput.value = '';
  outfitEmpty.hidden = false;
  outfitPreviewWrap.hidden = true;
  clearOutfitBtn.hidden = true;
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
    stageBadge.textContent = 'Generated · Demo Render';
  }
}
toggleOriginalBtn.addEventListener('pointerdown', () => showOriginal(true));
toggleOriginalBtn.addEventListener('pointerup', () => showOriginal(false));
toggleOriginalBtn.addEventListener('pointerleave', () => showOriginal(false));

// Generation Flow (with real 1/day + credits enforcement)
generateBtn.addEventListener('click', async () => {
  if (isGenerating) return;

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
  const renderEntry = {
    img: preset.img,
    presetName: preset.name,
    garment: uploadedOutfitName ? `Custom: ${uploadedOutfitName}` : selectedGarment,
    warmth: Number(ctrlWarmth.value),
    glow: Number(ctrlGlow.value),
    contrast: Number(ctrlContrast.value),
    sat: Number(ctrlSat.value),
    ts: Date.now(),
  };

  state.history.unshift(renderEntry);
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

// Currency, Modals & Credits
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
    grantCredits(Number(btn.dataset.credits), btn.dataset.name);
  });
});

// Initialize
selectPreset('fairy-pond');
setCurrency(state.currency);
updateQuotaUI();
renderHistory();
updateCountdown();
setInterval(updateCountdown, 60000);
