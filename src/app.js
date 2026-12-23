import {
  CHARSETS,
  classifyChar,
  estimateCrackTime,
  formatCombinations,
  generateCredential,
} from "./crypto-gen.js";
import { I18N } from "./i18n.js";

const MODE_CONFIG = Object.freeze({
  password: { min: 4, max: 64, defaultLen: 20, presets: [12, 16, 20, 24, 32, 48] },
  passphrase: { min: 3, max: 8, defaultLen: 4, presets: [3, 4, 5, 6, 8] },
  pin: { min: 4, max: 16, defaultLen: 6, presets: [4, 6, 8, 10, 12] },
});

// Volatile in-memory state only: never persisted to storage, cookies, or URL.
const state = {
  lang: "it",
  mode: "password",
  lengths: {
    password: MODE_CONFIG.password.defaultLen,
    passphrase: MODE_CONFIG.passphrase.defaultLen,
    pin: MODE_CONFIG.pin.defaultLen,
  },
  upper: true,
  lower: true,
  digits: true,
  symbols: true,
  symbolProfile: "full",
  guaranteeEach: true,
  noAmbiguous: false,
  startWithLetter: false,
  separator: "-",
  capitalize: true,
  includeExtra: true,
  noAdjacentRepeat: false,
  autoClearClipboard: false,
  masked: false,
};

let currentResult = null;
let copyFeedbackTimeout = 0;
let noticeTimeout = 0;
let autoClearInterval = 0;
let autoClearRemaining = 0;

// DOM references
const docEl = document.documentElement;
const outputEl = document.getElementById("password-output");
const modeReadoutEl = document.getElementById("mode-readout");
const segmentsWrapEl = document.getElementById("strength-segments");
const segmentEls = Array.from(segmentsWrapEl.querySelectorAll(".seg"));
const strengthBadgeEl = document.getElementById("strength-badge");
const statEntropyEl = document.getElementById("stat-entropy");
const statPoolEl = document.getElementById("stat-pool");
const metricCombosEl = document.getElementById("metric-combos");
const metricCrackEl = document.getElementById("metric-crack");

const btnCopy = document.getElementById("btn-copy");
const copyLabelEl = document.getElementById("copy-label");
const iconCopy = document.getElementById("icon-copy");
const iconCopied = document.getElementById("icon-copied");
const btnGenerate = document.getElementById("btn-generate");
const btnWipe = document.getElementById("btn-wipe");
const btnMask = document.getElementById("btn-mask");
const maskLabelEl = document.getElementById("mask-label");
const iconEyeOpen = document.getElementById("icon-eye-open");
const iconEyeClosed = document.getElementById("icon-eye-closed");
const clipboardTimerEl = document.getElementById("clipboard-timer");
const srAnnouncerEl = document.getElementById("sr-announcer");

const lengthTitleEl = document.getElementById("length-title");
const lengthValueEl = document.getElementById("length-value");
const lengthRangeEl = document.getElementById("length-range");
const lengthDecBtn = document.getElementById("length-dec");
const lengthIncBtn = document.getElementById("length-inc");
const presetChipsEl = document.getElementById("preset-chips");

const groupPasswordEl = document.getElementById("group-password");
const groupPassphraseEl = document.getElementById("group-passphrase");
const groupPinEl = document.getElementById("group-pin");

const optUpper = document.getElementById("opt-upper");
const optLower = document.getElementById("opt-lower");
const optDigits = document.getElementById("opt-digits");
const optSymbols = document.getElementById("opt-symbols");
const symbolsSampleEl = document.getElementById("symbols-sample");
const symbolProfileBoxEl = document.getElementById("symbol-profile-box");
const charsetNoticeEl = document.getElementById("charset-notice");
const optGuarantee = document.getElementById("opt-guarantee");
const optNoAmbiguous = document.getElementById("opt-no-ambiguous");
const optStartLetter = document.getElementById("opt-start-letter");

const ppCapitalize = document.getElementById("pp-capitalize");
const ppExtra = document.getElementById("pp-extra");
const pinNoRepeat = document.getElementById("pin-no-repeat");
const optAutoClear = document.getElementById("opt-auto-clear");

const vaultTriggerBtn = document.getElementById("vault-trigger");
const vaultBoltsEl = document.getElementById("vault-bolts");
const vaultCaptionEl = document.getElementById("vault-caption");

const langItBtn = document.getElementById("lang-it");
const langEnBtn = document.getElementById("lang-en");
const soundToggleBtn = document.getElementById("sound-toggle");

// 8-bit square-wave synthesizer (matched to TitanGra16.github.io/src/scene.ts)
function createChiptune() {
  let audioCtx = null;
  let enabled = false;

  if (!("AudioContext" in window)) {
    soundToggleBtn.hidden = true;
    return () => {};
  }

  function play(notes) {
    if (!enabled || !audioCtx) return;
    let time = audioCtx.currentTime;
    for (const freq of notes) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "square";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.024, time);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.12);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(time);
      osc.stop(time + 0.13);
      time += 0.08;
    }
  }

  soundToggleBtn.addEventListener("click", async () => {
    try {
      audioCtx ??= new AudioContext();
      enabled = !enabled;
      soundToggleBtn.setAttribute("aria-pressed", String(enabled));
      if (enabled) {
        await audioCtx.resume();
        play([523, 659, 784]);
      } else {
        await audioCtx.suspend();
      }
    } catch {
      enabled = false;
      soundToggleBtn.hidden = true;
    }
  });

  return play;
}

const playSound = createChiptune();

function dict() {
  return I18N[state.lang];
}

function announce(message) {
  srAnnouncerEl.textContent = "";
  window.setTimeout(() => {
    srAnnouncerEl.textContent = message;
  }, 20);
}

/**
 * Safely renders text containing optional inline `code` segments without innerHTML.
 */
function renderFormattedCopy(element, template) {
  if (!template.includes("`")) {
    element.textContent = template;
    return;
  }
  const parts = template.split("`");
  const nodes = [];
  for (let i = 0; i < parts.length; i++) {
    if (!parts[i]) continue;
    if (i % 2 === 1) {
      const code = document.createElement("code");
      code.textContent = parts[i];
      nodes.push(code);
    } else {
      nodes.push(document.createTextNode(parts[i]));
    }
  }
  element.replaceChildren(...nodes);
}

function applyTranslations() {
  const t = dict();
  docEl.lang = state.lang;
  document.title = t.pageTitle;
  langItBtn.setAttribute("aria-pressed", String(state.lang === "it"));
  langEnBtn.setAttribute("aria-pressed", String(state.lang === "en"));

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (key && typeof t[key] === "string") {
      renderFormattedCopy(el, t[key]);
    }
  });

  document.querySelectorAll("[data-i18n-aria]").forEach((el) => {
    const key = el.getAttribute("data-i18n-aria");
    if (key && typeof t[key] === "string") {
      el.setAttribute("aria-label", t[key]);
    }
  });

  document.querySelectorAll("[data-i18n-title]").forEach((el) => {
    const key = el.getAttribute("data-i18n-title");
    if (key && typeof t[key] === "string") {
      el.setAttribute("title", t[key]);
    }
  });

  updateLengthLabel();
  updateMaskButtonUI();
  renderResult();
}

function updateLengthLabel() {
  const t = dict();
  if (state.mode === "passphrase") {
    lengthTitleEl.textContent = t.lengthWords;
  } else if (state.mode === "pin") {
    lengthTitleEl.textContent = t.lengthDigits;
  } else {
    lengthTitleEl.textContent = t.lengthChars;
  }
}

function renderPresetChips() {
  const cfg = MODE_CONFIG[state.mode];
  const currentLen = state.lengths[state.mode];
  const nodes = cfg.presets.map((len) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `preset-chip${len === currentLen ? " is-active" : ""}`;
    btn.textContent = String(len);
    btn.addEventListener("click", () => {
      setLength(len);
      playSound([523]);
    });
    return btn;
  });
  presetChipsEl.replaceChildren(...nodes);
}

function syncModeControls() {
  const cfg = MODE_CONFIG[state.mode];
  const currentLen = state.lengths[state.mode];

  lengthRangeEl.min = String(cfg.min);
  lengthRangeEl.max = String(cfg.max);
  lengthRangeEl.value = String(currentLen);
  lengthValueEl.textContent = String(currentLen);

  groupPasswordEl.hidden = state.mode !== "password";
  groupPassphraseEl.hidden = state.mode !== "passphrase";
  groupPinEl.hidden = state.mode !== "pin";

  updateLengthLabel();
  renderPresetChips();
}

function updateSymbolSampleUI() {
  const count =
    state.symbolProfile === "safe"
      ? CHARSETS.symbolsSafe.length
      : CHARSETS.symbolsFull.length;
  symbolsSampleEl.textContent =
    state.symbolProfile === "safe"
      ? `!@#$-_+=? (${count})`
      : `!@#$%^&*... (${count})`;
  symbolProfileBoxEl.hidden = !state.symbols;
}

function updateMaskButtonUI() {
  const t = dict();
  btnMask.setAttribute("aria-pressed", String(state.masked));
  iconEyeOpen.hidden = state.masked;
  iconEyeClosed.hidden = !state.masked;
  maskLabelEl.textContent = state.masked ? t.showBtn : t.hideBtn;
}

function resetCopyFeedback() {
  window.clearTimeout(copyFeedbackTimeout);
  btnCopy.classList.remove("is-copied");
  iconCopy.hidden = false;
  iconCopied.hidden = true;
  copyLabelEl.textContent = dict().copyBtn;
}

function renderPasswordCharacters(value, separator) {
  if (state.masked) {
    const maskSpan = document.createElement("span");
    maskSpan.className = "ch-mask";
    maskSpan.textContent = "▪".repeat(value.length);
    outputEl.replaceChildren(maskSpan);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const ch of value) {
    const span = document.createElement("span");
    const kind = classifyChar(ch, separator);
    span.className = `ch-${kind}`;
    span.textContent = ch;
    fragment.appendChild(span);
  }
  outputEl.replaceChildren(fragment);
}

function renderResult() {
  const t = dict();

  if (!currentResult || !currentResult.value) {
    outputEl.classList.add("is-wiped");
    outputEl.textContent = t.wipedOutput;
    modeReadoutEl.textContent = t.readoutEmpty;
    segmentsWrapEl.dataset.level = "empty";
    segmentEls.forEach((seg) => seg.classList.remove("on"));
    strengthBadgeEl.dataset.level = "empty";
    strengthBadgeEl.textContent = t.levels.empty;
    statEntropyEl.textContent = "0 bit";
    statPoolEl.textContent = "0";
    metricCombosEl.textContent = "—";
    metricCrackEl.textContent = "—";
    vaultTriggerBtn.dataset.level = "empty";
    vaultBoltsEl.setAttribute("visibility", "hidden");
    vaultCaptionEl.textContent = t.vaultTitles.empty;
    btnCopy.disabled = true;
    return;
  }

  btnCopy.disabled = false;
  outputEl.classList.remove("is-wiped");
  renderPasswordCharacters(currentResult.value, currentResult.separator);

  const len = state.lengths[state.mode];
  if (state.mode === "passphrase") {
    modeReadoutEl.textContent = t.readoutPassphrase(len);
  } else if (state.mode === "pin") {
    modeReadoutEl.textContent = t.readoutPin(len);
  } else {
    modeReadoutEl.textContent = t.readoutPassword(len);
  }

  const { level, segments, entropyBits, poolSize } = currentResult;
  segmentsWrapEl.dataset.level = level;
  segmentEls.forEach((seg, idx) => {
    seg.classList.toggle("on", idx < segments);
  });

  strengthBadgeEl.dataset.level = level;
  strengthBadgeEl.textContent = t.levels[level];
  statEntropyEl.textContent = `${entropyBits.toFixed(1)} bit`;
  statPoolEl.textContent =
    state.mode === "passphrase" ? t.poolWords(poolSize) : String(poolSize);

  metricCombosEl.textContent = formatCombinations(entropyBits);
  metricCrackEl.textContent = estimateCrackTime(entropyBits, state.lang);

  vaultTriggerBtn.dataset.level = level;
  vaultBoltsEl.setAttribute(
    "visibility",
    level === "strong" || level === "vault" ? "visible" : "hidden",
  );
  vaultCaptionEl.textContent = t.vaultTitles[level];
}

function bounceVaultSprite() {
  vaultTriggerBtn.classList.remove("is-bouncing");
  void vaultTriggerBtn.offsetWidth;
  vaultTriggerBtn.classList.add("is-bouncing");
}

function regenerate(announceToSr = false) {
  resetCopyFeedback();
  const currentLen = state.lengths[state.mode];
  currentResult = generateCredential({
    mode: state.mode,
    length: currentLen,
    upper: state.upper,
    lower: state.lower,
    digits: state.digits,
    symbols: state.symbols,
    symbolProfile: state.symbolProfile,
    guaranteeEach: state.guaranteeEach,
    noAmbiguous: state.noAmbiguous,
    startWithLetter: state.startWithLetter,
    separator: state.separator,
    capitalize: state.capitalize,
    includeExtra: state.includeExtra,
    noAdjacentRepeat: state.noAdjacentRepeat,
  });
  renderResult();
  if (announceToSr) {
    announce(dict().srGenerated);
  }
}

function setLength(nextVal) {
  const cfg = MODE_CONFIG[state.mode];
  const clamped = Math.max(cfg.min, Math.min(cfg.max, Math.round(nextVal)));
  state.lengths[state.mode] = clamped;
  lengthRangeEl.value = String(clamped);
  lengthValueEl.textContent = String(clamped);
  Array.from(presetChipsEl.children).forEach((chip, index) => {
    chip.classList.toggle("is-active", cfg.presets[index] === clamped);
  });
  regenerate();
}

async function writeClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    await navigator.clipboard.writeText(text);
    return true;
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.className = "visually-hidden";
  area.setAttribute("readonly", "");
  area.setAttribute("autocomplete", "off");
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } finally {
    area.value = "";
    area.remove();
  }
  return ok;
}

function stopAutoClearTimer() {
  window.clearInterval(autoClearInterval);
  autoClearInterval = 0;
  autoClearRemaining = 0;
  clipboardTimerEl.hidden = true;
  clipboardTimerEl.textContent = "";
}

function startAutoClearTimer() {
  stopAutoClearTimer();
  if (!state.autoClearClipboard) return;

  autoClearRemaining = 30;
  clipboardTimerEl.hidden = false;
  clipboardTimerEl.textContent = dict().timerCountdown(autoClearRemaining);

  autoClearInterval = window.setInterval(async () => {
    autoClearRemaining -= 1;
    if (autoClearRemaining > 0) {
      clipboardTimerEl.textContent = dict().timerCountdown(autoClearRemaining);
      return;
    }
    window.clearInterval(autoClearInterval);
    autoClearInterval = 0;
    try {
      await writeClipboard("");
    } catch {
      // Clipboard clear requires focus in some browsers; fail quietly.
    }
    clipboardTimerEl.textContent = dict().timerCleared;
    window.setTimeout(() => {
      if (autoClearInterval === 0) {
        clipboardTimerEl.hidden = true;
      }
    }, 2400);
  }, 1000);
}

async function handleCopy() {
  if (!currentResult || !currentResult.value) return;
  try {
    await writeClipboard(currentResult.value);
    window.clearTimeout(copyFeedbackTimeout);
    btnCopy.classList.add("is-copied");
    iconCopy.hidden = true;
    iconCopied.hidden = false;
    copyLabelEl.textContent = dict().copiedBtn;
    playSound([523, 659, 784, 1047]);
    announce(dict().srCopied);
    startAutoClearTimer();

    copyFeedbackTimeout = window.setTimeout(() => {
      resetCopyFeedback();
    }, 2200);
  } catch {
    playSound([220, 185]);
  }
}

function wipeMemoryOnly() {
  if (currentResult) {
    currentResult.value = "";
    currentResult = null;
  }
  outputEl.replaceChildren();
}

async function handleWipeAll() {
  stopAutoClearTimer();
  resetCopyFeedback();
  wipeMemoryOnly();
  renderResult();
  playSound([659, 440, 294]);
  announce(dict().srWiped);
  try {
    await writeClipboard("");
  } catch {
    // Ignore clipboard write restrictions if blocked.
  }
}

function showCharsetNotice() {
  window.clearTimeout(noticeTimeout);
  charsetNoticeEl.textContent = dict().minCharsetNotice;
  charsetNoticeEl.hidden = false;
  playSound([220, 185]);
  noticeTimeout = window.setTimeout(() => {
    charsetNoticeEl.hidden = true;
  }, 3000);
}

function handleCharsetToggle(key, checkbox) {
  const activeCount =
    Number(state.upper) +
    Number(state.lower) +
    Number(state.digits) +
    Number(state.symbols);

  if (!checkbox.checked && activeCount <= 1) {
    checkbox.checked = true;
    showCharsetNotice();
    return;
  }

  charsetNoticeEl.hidden = true;
  state[key] = checkbox.checked;
  if (key === "symbols") {
    updateSymbolSampleUI();
  }
  playSound([523]);
  regenerate();
}

// Event bindings
btnCopy.addEventListener("click", handleCopy);

btnGenerate.addEventListener("click", () => {
  bounceVaultSprite();
  playSound([587, 784]);
  regenerate(true);
});

vaultTriggerBtn.addEventListener("click", () => {
  bounceVaultSprite();
  playSound([587, 784]);
  regenerate(true);
});

btnWipe.addEventListener("click", handleWipeAll);

btnMask.addEventListener("click", () => {
  state.masked = !state.masked;
  updateMaskButtonUI();
  renderResult();
  playSound([523]);
});

document.querySelectorAll('input[name="gen-mode"]').forEach((radio) => {
  radio.addEventListener("change", (e) => {
    const target = e.target;
    if (target instanceof HTMLInputElement && target.checked) {
      state.mode = target.value;
      syncModeControls();
      playSound([523, 659]);
      regenerate(true);
    }
  });
});

lengthRangeEl.addEventListener("input", () => {
  setLength(Number(lengthRangeEl.value));
});

lengthDecBtn.addEventListener("click", () => {
  setLength(state.lengths[state.mode] - 1);
  playSound([494]);
});

lengthIncBtn.addEventListener("click", () => {
  setLength(state.lengths[state.mode] + 1);
  playSound([587]);
});

optUpper.addEventListener("change", () => handleCharsetToggle("upper", optUpper));
optLower.addEventListener("change", () => handleCharsetToggle("lower", optLower));
optDigits.addEventListener("change", () =>
  handleCharsetToggle("digits", optDigits),
);
optSymbols.addEventListener("change", () =>
  handleCharsetToggle("symbols", optSymbols),
);

document.querySelectorAll('input[name="sym-profile"]').forEach((radio) => {
  radio.addEventListener("change", (e) => {
    const target = e.target;
    if (target instanceof HTMLInputElement && target.checked) {
      state.symbolProfile = target.value;
      updateSymbolSampleUI();
      playSound([523]);
      regenerate();
    }
  });
});

optGuarantee.addEventListener("change", () => {
  state.guaranteeEach = optGuarantee.checked;
  playSound([523]);
  regenerate();
});

optNoAmbiguous.addEventListener("change", () => {
  state.noAmbiguous = optNoAmbiguous.checked;
  playSound([523]);
  regenerate();
});

optStartLetter.addEventListener("change", () => {
  state.startWithLetter = optStartLetter.checked;
  playSound([523]);
  regenerate();
});

document.querySelectorAll('input[name="pp-sep"]').forEach((radio) => {
  radio.addEventListener("change", (e) => {
    const target = e.target;
    if (target instanceof HTMLInputElement && target.checked) {
      state.separator = target.value;
      playSound([523]);
      regenerate();
    }
  });
});

ppCapitalize.addEventListener("change", () => {
  state.capitalize = ppCapitalize.checked;
  playSound([523]);
  regenerate();
});

ppExtra.addEventListener("change", () => {
  state.includeExtra = ppExtra.checked;
  playSound([523]);
  regenerate();
});

pinNoRepeat.addEventListener("change", () => {
  state.noAdjacentRepeat = pinNoRepeat.checked;
  playSound([523]);
  regenerate();
});

optAutoClear.addEventListener("change", () => {
  state.autoClearClipboard = optAutoClear.checked;
  if (!state.autoClearClipboard) {
    stopAutoClearTimer();
  }
  playSound([523]);
});

langItBtn.addEventListener("click", () => {
  if (state.lang === "it") return;
  state.lang = "it";
  playSound([523, 659]);
  applyTranslations();
});

langEnBtn.addEventListener("click", () => {
  if (state.lang === "en") return;
  state.lang = "en";
  playSound([523, 659]);
  applyTranslations();
});

// Keyboard shortcut: press R (without Ctrl/Cmd/Alt) to regenerate
window.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key !== "r" && e.key !== "R") return;
  const active = document.activeElement;
  if (
    active instanceof HTMLInputElement &&
    active.type !== "radio" &&
    active.type !== "checkbox"
  ) {
    return;
  }
  e.preventDefault();
  bounceVaultSprite();
  playSound([587, 784]);
  regenerate(true);
});

// Zero-persistence lifecycle: wipe memory & DOM when leaving or closing the tab
window.addEventListener("pagehide", () => {
  stopAutoClearTimer();
  wipeMemoryOnly();
});

window.addEventListener("beforeunload", () => {
  stopAutoClearTimer();
  wipeMemoryOnly();
});

window.addEventListener("pageshow", (e) => {
  if (e.persisted) {
    regenerate();
  }
});

// Boot initial volatile session
updateSymbolSampleUI();
syncModeControls();
regenerate();
