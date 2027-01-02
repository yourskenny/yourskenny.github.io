/* ==========================================================================
 * SCP-3001 "RED REALITY" INTERACTIVE OPTICAL & TECHNICAL RUNTIME
 * - Slow Darkroom Entrance Sequence on initial `/` load
 * - Chapter-coupled 640nm WebGL light evolution (depth, position, gel spread)
 * - Cursor-relative physical 640nm Grazing Rim-Light on `[data-grazing]` surfaces
 * - Bidirectional Tech-Stack <-> Engineering Specimen interactive topology
 * - Persistent Web Audio Dream-Pop tape soundscape + tactile mechanical foley
 * ========================================================================== */

let isSubRoute = false;
let activeChapterId = "threshold";
let stackOpticalPull = { x: 0.0, y: 0.0, boost: 0.0 };

const CHAPTER_OPTICS = {
  threshold:  { ox: 0.50, oy: 0.72, z: 0.94, spread: 1.06 },
  pulse:      { ox: 0.66, oy: 0.76, z: 1.06, spread: 1.00 },
  upstream:   { ox: 0.74, oy: 0.77, z: 1.18, spread: 0.92 },
  systems:    { ox: 0.26, oy: 0.74, z: 1.32, spread: 1.22 },
  stack:      { ox: 0.50, oy: 0.81, z: 1.18, spread: 1.08 },
  writing:    { ox: 0.75, oy: 0.81, z: 1.50, spread: 0.95 },
  trajectory: { ox: 0.50, oy: 0.84, z: 1.72, spread: 0.86 }
};

export const SoundField = (() => {
  let ctx = null;
  let enabled = false;
  let pendingIntroWake = false;
  let cleanupIntroWakeFn = null;
  let userMutedInSession = false;
  let swellTimer = null;
  let userVol = 0.80;
  let masterGain = null;
  let gelFilter = null;
  let reverbNode = null;
  let dryBus = null;
  let wetBus = null;
  let foleyBus = null;
  let switchSnapBuf = null;
  let biasGain = null;
  let painHumGain = null;
  let staticGain = null;
  let chordTimer = null;
  let chordIndex = 0;
  let lastAudioSync = 0;
  let lastLatchMs = 0;
  let lastVernierMs = 0;

  const VOICINGS = [
    { pad: [146.83, 220.00, 329.63, 349.23], bell: 523.25 },
    { pad: [116.54, 174.61, 261.63, 440.00], bell: 587.33 },
    { pad: [196.00, 293.66, 440.00, 466.16], bell: 659.25 },
    { pad: [110.00, 164.81, 293.66, 329.63], bell: 440.00 },
    { pad: [174.61, 261.63, 392.00, 440.00], bell: 523.25 },
    { pad: [130.81, 196.00, 293.66, 440.00], bell: 392.00 }
  ];

  function buildDarkImpulse(ac) {
    const len = Math.floor(ac.sampleRate * 5.2);
    const buf = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0.0;
      let sumSq = 0.0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const env = Math.pow(1.0 - t, 2.8) * (1.0 - Math.exp(-i / (ac.sampleRate * 0.025)));
        const white = Math.random() * 2.0 - 1.0;
        lp += (white - lp) * (0.24 - 0.14 * t);
        const sample = lp * env;
        d[i] = sample;
        sumSq += sample * sample;
      }
      const norm = 0.85 / Math.max(0.001, Math.sqrt(sumSq));
      for (let i = 0; i < len; i++) d[i] *= norm;
    }
    return buf;
  }

  function buildNoiseBuffer(ac, seconds, mode) {
    const len = Math.floor(ac.sampleRate * seconds);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2.0 - 1.0;
      if (mode === "tape") {
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.950 * b2 + w * 0.048;
        d[i] = (b0 + b1 + b2 + w * 0.018) * 1.45;
      } else {
        const burst = Math.random() > 0.94 ? 1.0 : (Math.random() > 0.75 ? 0.28 : 0.05);
        d[i] = w * burst;
      }
    }
    return buf;
  }

  function currentTargetMaster() {
    const readingScale = isSubRoute ? 0.68 : 1.0;
    return userVol * 0.95 * readingScale;
  }

  function syncAudioUI(isOn) {
    const audioBtn = document.getElementById("audio-btn");
    const audioCtl = audioBtn ? audioBtn.closest(".audio-ctl") : null;
    if (audioBtn) {
      audioBtn.classList.toggle("active", isOn);
      audioBtn.setAttribute("aria-pressed", isOn ? "true" : "false");
      audioBtn.setAttribute("title", isOn ? "关闭声音" : "开启声音");
    }
    if (audioCtl) {
      audioCtl.classList.toggle("is-on", isOn);
    }
  }

  function init() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();

    masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.knee.value = 12;
    comp.ratio.value = 4;
    comp.attack.value = 0.005;
    comp.release.value = 0.25;

    gelFilter = ctx.createBiquadFilter();
    gelFilter.type = "lowpass";
    gelFilter.frequency.value = 2200;
    gelFilter.Q.value = 0.55;

    dryBus = ctx.createGain();
    dryBus.gain.value = 0.72;
    wetBus = ctx.createGain();
    wetBus.gain.value = 0.78;

    reverbNode = ctx.createConvolver();
    reverbNode.normalize = false;
    reverbNode.buffer = buildDarkImpulse(ctx);

    foleyBus = ctx.createGain();
    foleyBus.gain.value = 1.05;

    const snapLen = Math.floor(ctx.sampleRate * 0.05);
    switchSnapBuf = ctx.createBuffer(1, snapLen, ctx.sampleRate);
    const snapData = switchSnapBuf.getChannelData(0);
    let seed = 1337;
    for (let i = 0; i < snapLen; i++) {
      seed = (seed * 16807) % 2147483647;
      const rnd = (seed / 1073741823.5) - 1.0;
      snapData[i] = rnd * Math.exp(-i / (ctx.sampleRate * 0.008));
    }

    dryBus.connect(gelFilter);
    wetBus.connect(reverbNode);
    reverbNode.connect(gelFilter);
    gelFilter.connect(comp);
    foleyBus.connect(comp);
    comp.connect(masterGain);
    masterGain.connect(ctx.destination);

    const tapeSrc = ctx.createBufferSource();
    tapeSrc.buffer = buildNoiseBuffer(ctx, 4.0, "tape");
    tapeSrc.loop = true;
    const tapeBP = ctx.createBiquadFilter();
    tapeBP.type = "bandpass";
    tapeBP.frequency.value = 420;
    tapeBP.Q.value = 0.65;
    const tapeGain = ctx.createGain();
    tapeGain.gain.value = 0.055;
    tapeSrc.connect(tapeBP);
    tapeBP.connect(tapeGain);
    tapeGain.connect(dryBus);
    tapeSrc.start();

    const hum110 = ctx.createOscillator();
    hum110.type = "triangle";
    hum110.frequency.value = 110.0;
    const hum165 = ctx.createOscillator();
    hum165.type = "sine";
    hum165.frequency.value = 164.81;
    const hum220 = ctx.createOscillator();
    hum220.type = "sawtooth";
    hum220.frequency.value = 220.35;

    const humLP = ctx.createBiquadFilter();
    humLP.type = "lowpass";
    humLP.frequency.value = 460;
    const g220 = ctx.createGain();
    g220.gain.value = 0.35;

    biasGain = ctx.createGain();
    biasGain.gain.value = 0.024;
    painHumGain = ctx.createGain();
    painHumGain.gain.value = 0.0;

    hum110.connect(humLP);
    hum165.connect(humLP);
    hum220.connect(g220);
    g220.connect(humLP);
    humLP.connect(biasGain);
    biasGain.connect(dryBus);
    humLP.connect(painHumGain);
    painHumGain.connect(dryBus);
    painHumGain.connect(wetBus);

    hum110.start();
    hum165.start();
    hum220.start();

    const staticSrc = ctx.createBufferSource();
    staticSrc.buffer = buildNoiseBuffer(ctx, 3.0, "crackle");
    staticSrc.loop = true;
    const staticBP = ctx.createBiquadFilter();
    staticBP.type = "bandpass";
    staticBP.frequency.value = 1280;
    staticBP.Q.value = 1.1;
    staticGain = ctx.createGain();
    staticGain.gain.value = 0.0;
    staticSrc.connect(staticBP);
    staticBP.connect(staticGain);
    staticGain.connect(dryBus);
    staticSrc.start();
  }

  function playTapeChord() {
    if (!ctx || !enabled || ctx.state !== "running" || document.hidden) return;
    const now = ctx.currentTime;
    const item = VOICINGS[chordIndex % VOICINGS.length];
    chordIndex++;
    if (Math.random() < 0.25) chordIndex++;

    const lfo = ctx.createOscillator();
    const lfoDepth = ctx.createGain();
    lfo.frequency.value = 0.21 + Math.random() * 0.09;
    lfoDepth.gain.value = 0.65;
    lfo.connect(lfoDepth);
    lfo.start(now);
    lfo.stop(now + 9.2);

    item.pad.forEach((freq, idx) => {
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      oscA.type = "triangle";
      oscB.type = "sawtooth";
      oscA.frequency.value = freq;
      oscB.frequency.value = freq * 1.0022;
      lfoDepth.connect(oscA.frequency);
      lfoDepth.connect(oscB.frequency);

      const voiceLP = ctx.createBiquadFilter();
      voiceLP.type = "lowpass";
      voiceLP.frequency.value = 1150 + idx * 240;
      voiceLP.Q.value = 0.65;

      const sawTrim = ctx.createGain();
      sawTrim.gain.value = 0.34;

      const env = ctx.createGain();
      const peak = 0.088 - idx * 0.010;
      const onset = now + idx * 0.16;

      env.gain.setValueAtTime(0.0001, onset);
      env.gain.linearRampToValueAtTime(peak, onset + 1.65);
      env.gain.setTargetAtTime(0.0001, onset + 3.4, 1.45);

      oscA.connect(voiceLP);
      oscB.connect(sawTrim);
      sawTrim.connect(voiceLP);
      voiceLP.connect(env);

      if (ctx.createStereoPanner) {
        const pan = ctx.createStereoPanner();
        pan.pan.value = ((idx / Math.max(1, item.pad.length - 1)) - 0.5) * 0.72;
        env.connect(pan);
        pan.connect(wetBus);
        const drySend = ctx.createGain();
        drySend.gain.value = 0.55;
        pan.connect(drySend);
        drySend.connect(dryBus);
      } else {
        env.connect(wetBus);
        env.connect(dryBus);
      }

      oscA.start(onset);
      oscB.start(onset);
      oscA.stop(onset + 8.8);
      oscB.stop(onset + 8.8);
    });

    if (item.bell && Math.random() < 0.78) {
      const bellOnset = now + 1.1 + Math.random() * 1.4;
      const bOsc = ctx.createOscillator();
      const bOvertone = ctx.createOscillator();
      const bLP = ctx.createBiquadFilter();
      const bEnv = ctx.createGain();

      bOsc.type = "triangle";
      bOvertone.type = "sine";
      bOsc.frequency.value = item.bell;
      bOvertone.frequency.value = item.bell * 2.0;
      lfoDepth.connect(bOsc.frequency);

      bLP.type = "lowpass";
      bLP.frequency.setValueAtTime(2100, bellOnset);
      bLP.frequency.exponentialRampToValueAtTime(680, bellOnset + 2.4);

      const overGain = ctx.createGain();
      overGain.gain.value = 0.18;

      bEnv.gain.setValueAtTime(0.0001, bellOnset);
      bEnv.gain.linearRampToValueAtTime(0.095, bellOnset + 0.035);
      bEnv.gain.exponentialRampToValueAtTime(0.0001, bellOnset + 3.6);

      bOsc.connect(bLP);
      bOvertone.connect(overGain);
      overGain.connect(bLP);
      bLP.connect(bEnv);
      bEnv.connect(wetBus);
      const bellDry = ctx.createGain();
      bellDry.gain.value = 0.38;
      bEnv.connect(bellDry);
      bellDry.connect(dryBus);

      bOsc.start(bellOnset);
      bOvertone.start(bellOnset);
      bOsc.stop(bellOnset + 3.8);
      bOvertone.stop(bellOnset + 3.8);
    }

    const baseWait = isSubRoute ? 12500 : 8200;
    chordTimer = setTimeout(playTapeChord, baseWait + Math.random() * 3000);
  }

  function latchClick(opening = true, forcePlay = false) {
    if (!ctx || ctx.state !== "running" || (!enabled && !forcePlay) || document.hidden) return;
    const nowPerf = performance.now();
    if (nowPerf - lastLatchMs < 28) return;
    lastLatchMs = nowPerf;

    const now = ctx.currentTime;

    const snapSrc = ctx.createBufferSource();
    snapSrc.buffer = switchSnapBuf;
    const snapBP = ctx.createBiquadFilter();
    snapBP.type = "bandpass";
    snapBP.frequency.value = opening ? 1950 : 1480;
    snapBP.Q.value = 1.15;
    const snapG = ctx.createGain();
    snapG.gain.setValueAtTime(0.72, now);
    snapG.gain.exponentialRampToValueAtTime(0.001, now + 0.019);
    snapSrc.connect(snapBP);
    snapBP.connect(snapG);
    snapG.connect(foleyBus);
    snapSrc.start(now);

    const edgeOsc = ctx.createOscillator();
    const edgeG = ctx.createGain();
    edgeOsc.type = "triangle";
    edgeOsc.frequency.setValueAtTime(opening ? 920 : 680, now);
    edgeOsc.frequency.exponentialRampToValueAtTime(opening ? 360 : 240, now + 0.014);
    edgeG.gain.setValueAtTime(0.42, now);
    edgeG.gain.exponentialRampToValueAtTime(0.001, now + 0.016);
    edgeOsc.connect(edgeG);
    edgeG.connect(foleyBus);
    edgeOsc.start(now);
    edgeOsc.stop(now + 0.020);

    const t2 = now + 0.018;
    const bodyOsc = ctx.createOscillator();
    const bodyG = ctx.createGain();
    bodyOsc.type = "triangle";
    bodyOsc.frequency.setValueAtTime(opening ? 410 : 320, t2);
    bodyOsc.frequency.exponentialRampToValueAtTime(opening ? 175 : 132, t2 + 0.036);
    bodyG.gain.setValueAtTime(0.54, t2);
    bodyG.gain.exponentialRampToValueAtTime(0.001, t2 + 0.044);
    bodyOsc.connect(bodyG);
    bodyG.connect(foleyBus);

    const catchSrc = ctx.createBufferSource();
    catchSrc.buffer = switchSnapBuf;
    const catchBP = ctx.createBiquadFilter();
    catchBP.type = "bandpass";
    catchBP.frequency.value = opening ? 1280 : 980;
    catchBP.Q.value = 1.3;
    const catchG = ctx.createGain();
    catchG.gain.setValueAtTime(0.32, t2);
    catchG.gain.exponentialRampToValueAtTime(0.001, t2 + 0.016);
    catchSrc.connect(catchBP);
    catchBP.connect(catchG);
    catchG.connect(foleyBus);
    catchSrc.start(t2);

    const roomSend = ctx.createGain();
    roomSend.gain.value = 0.14;
    bodyG.connect(roomSend);
    roomSend.connect(wetBus);

    bodyOsc.start(t2);
    bodyOsc.stop(t2 + 0.050);
  }

  function disarmIntroAutoWake() {
    pendingIntroWake = false;
    if (cleanupIntroWakeFn) {
      cleanupIntroWakeFn();
      cleanupIntroWakeFn = null;
    }
  }

  function startSwellIn(withLatch = false, delayMs = 0) {
    if (!ctx || userMutedInSession) return;
    enabled = true;
    disarmIntroAutoWake();
    if (swellTimer) { clearTimeout(swellTimer); swellTimer = null; }
    if (chordTimer) { clearTimeout(chordTimer); chordTimer = null; }

    const runSwell = () => {
      if (!ctx || !enabled || userMutedInSession) return;
      const now = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(Math.max(0.0005, masterGain.gain.value), now);
      masterGain.gain.setTargetAtTime(currentTargetMaster(), now, withLatch ? 0.22 : 1.45);
      if (withLatch) latchClick(true, true);
      chordTimer = setTimeout(playTapeChord, withLatch ? 200 : 260);
    };

    if (delayMs > 0) {
      swellTimer = setTimeout(runSwell, delayMs);
    } else {
      runSwell();
    }

    syncAudioUI(true);
  }

  async function bootForSession({ isIntro = false, introSwellDelayMs = 0 } = {}) {
    if (userMutedInSession) return false;
    init();
    if (!ctx) return false;

    try {
      await ctx.resume();
    } catch (_) {}

    if (ctx.state === "running") {
      startSwellIn(false, introSwellDelayMs);
      return true;
    }

    syncAudioUI(false);
    if (!isIntro) return false;

    pendingIntroWake = true;
    const unlockEvents = ["pointerdown", "mousedown", "pointerup", "click", "keydown", "touchend"];
    cleanupIntroWakeFn = () => {
      unlockEvents.forEach((evt) => window.removeEventListener(evt, unlockHandler, true));
    };

    async function unlockHandler(e) {
      if (e.target && e.target.closest && e.target.closest("#audio-btn")) {
        disarmIntroAutoWake();
        return;
      }
      if (!pendingIntroWake || userMutedInSession) {
        disarmIntroAutoWake();
        return;
      }
      try { await ctx.resume(); } catch (_) {}
      if (ctx.state === "running") {
        disarmIntroAutoWake();
        startSwellIn(false, 0);
      }
    }

    unlockEvents.forEach((evt) => window.addEventListener(evt, unlockHandler, { capture: true, passive: true }));
    return false;
  }

  async function toggle() {
    init();
    if (!ctx) return false;
    if (ctx.state === "suspended") {
      try { await ctx.resume(); } catch (_) {}
    }

    if (!enabled) {
      userMutedInSession = false;
      startSwellIn(true, 0);
    } else {
      enabled = false;
      userMutedInSession = true;
      disarmIntroAutoWake();
      if (swellTimer) { clearTimeout(swellTimer); swellTimer = null; }
      if (chordTimer) { clearTimeout(chordTimer); chordTimer = null; }
      latchClick(false, true);
      const now = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(0.0001, now + 0.065, 0.18);
      syncAudioUI(false);
    }
    return enabled;
  }

  function setVolume(pct) {
    userVol = Math.max(0.1, Math.min(1.0, Number(pct) / 100));
    if (ctx && enabled && !document.hidden) {
      masterGain.gain.setTargetAtTime(currentTargetMaster(), ctx.currentTime, 0.08);
    }
  }

  function syncPhysics(nowMs, ledPower, invZ, contactPain, scrollRatio, subRouteVal) {
    if (!ctx || !enabled || ctx.state !== "running" || document.hidden) return;
    if (nowMs - lastAudioSync < 50) return;
    lastAudioSync = nowMs;

    const t = ctx.currentTime;
    const submerge = Math.min(1.0, scrollRatio * 0.65 + subRouteVal * 0.42);
    gelFilter.frequency.setTargetAtTime(Math.max(660, 2250 - submerge * 1450), t, 0.12);
    masterGain.gain.setTargetAtTime(currentTargetMaster(), t, 0.30);

    biasGain.gain.setTargetAtTime(0.010 + 0.036 * ledPower * invZ, t, 0.06);
    painHumGain.gain.setTargetAtTime(contactPain > 0.03 ? (contactPain * (0.09 + 0.18 * ledPower)) : 0.0, t, 0.06);
    staticGain.gain.setTargetAtTime(contactPain > 0.35 ? ((contactPain - 0.35) * 0.22) : 0.0, t, 0.05);
  }

  document.addEventListener("visibilitychange", () => {
    if (!ctx || !enabled) return;
    const t = ctx.currentTime;
    if (document.hidden) {
      masterGain.gain.setTargetAtTime(0.0001, t, 0.2);
      if (chordTimer) { clearTimeout(chordTimer); chordTimer = null; }
    } else {
      masterGain.gain.setTargetAtTime(currentTargetMaster(), t, 0.4);
      if (!chordTimer) chordTimer = setTimeout(playTapeChord, 600);
    }
  });

  /* Ultra-delicate mechanical caliper detent tick (plays ONLY when sound is enabled) */
  function vernierTick(isMajor = false) {
    if (!ctx || ctx.state !== "running" || !enabled || document.hidden) return;
    const nowPerf = performance.now();
    if (nowPerf - lastVernierMs < 24) return;
    lastVernierMs = nowPerf;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    const f = isMajor ? 2150 : 1580;
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 0.36, now + 0.014);
    g.gain.setValueAtTime(isMajor ? 0.22 : 0.085, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.017);
    osc.connect(g);
    g.connect(foleyBus);
    osc.start(now);
    osc.stop(now + 0.020);
  }

  return { toggle, bootForSession, disarmIntroAutoWake, setVolume, latchClick, vernierTick, syncPhysics };
})();

/* Mechanical Tabular Odometer Helper (Number-Flow style) */
function mountOdometer(container, textStr) {
  if (!container) return;
  const prevLen = container.getAttribute("data-odo-len");
  if (prevLen !== String(textStr.length)) {
    container.setAttribute("data-odo-len", String(textStr.length));
    container.innerHTML = "";
    for (const ch of textStr) {
      if (ch >= "0" && ch <= "9") {
        const col = document.createElement("span");
        col.className = "odo-col";
        const strip = document.createElement("span");
        strip.className = "odo-strip";
        for (let d = 0; d <= 9; d++) {
          const s = document.createElement("span");
          s.textContent = String(d);
          strip.appendChild(s);
        }
        strip.style.transform = `translateY(-${Number(ch) * 1.25}em)`;
        col.appendChild(strip);
        container.appendChild(col);
      } else {
        const lit = document.createElement("span");
        lit.textContent = ch;
        container.appendChild(lit);
      }
    }
    return;
  }

  let idx = 0;
  for (const ch of textStr) {
    const el = container.children[idx++];
    if (!el) break;
    if (ch >= "0" && ch <= "9") {
      const strip = el.querySelector(".odo-strip");
      if (strip) {
        strip.style.transform = `translateY(-${Number(ch) * 1.25}em)`;
      } else {
        el.textContent = ch;
      }
    } else if (el.textContent !== ch) {
      el.textContent = ch;
    }
  }
}

/* Interactive 12GB Benchmark Search + Quantization + VRAM Slider + 64-Block KV Matrix */
export function wireBenchmarkControls(root = document) {
  root.querySelectorAll("[data-bench-widget]").forEach((widget) => {
    if (widget.getAttribute("data-wired") === "1") return;
    widget.setAttribute("data-wired", "1");

    const slider = widget.querySelector("[data-bench-vram-slider]");
    const valLabel = widget.querySelector("[data-bench-vram-label]");
    const searchInput = widget.querySelector("[data-bench-search]");
    const quantBtns = widget.querySelectorAll("[data-quant-filter]");
    const countLabel = widget.querySelector("[data-bench-count]");
    const emptyHint = widget.querySelector("[data-bench-empty]");
    const rows = Array.from(widget.querySelectorAll("[data-bench-row]"));

    /* 64-Page VRAM Physical Block Allocation Visualizer */
    const kvGrid = widget.querySelector("[data-kv-grid]");
    const kvModelName = widget.querySelector("[data-kv-model]");
    const kvOdoVram = widget.querySelector("[data-kv-odo-vram]");
    const kvOdoSpeed = widget.querySelector("[data-kv-odo-speed]");
    const kvCells = [];

    if (kvGrid && !kvGrid.children.length) {
      for (let i = 0; i < 64; i++) {
        const cell = document.createElement("div");
        cell.className = "kv-page-cell";
        kvGrid.appendChild(cell);
        kvCells.push(cell);
      }
    }

    const showRowInMatrix = (tr) => {
      if (!tr || !kvCells.length) return;
      const title = tr.getAttribute("data-display-model") || "";
      const peakMib = Number(tr.getAttribute("data-peak-mib") || "6554");
      const weightMib = Number(tr.getAttribute("data-weight-mib") || "4500");
      const speedStr = tr.getAttribute("data-speed") || "94.2";
      const totalMib = 12227;

      const weightBlocks = Math.max(2, Math.min(60, Math.round((weightMib / totalMib) * 64)));
      const totalBlocks = Math.max(weightBlocks + 1, Math.min(64, Math.round((peakMib / totalMib) * 64)));

      if (kvModelName) kvModelName.textContent = title;
      mountOdometer(kvOdoVram, `${peakMib.toLocaleString()} MiB`);
      mountOdometer(kvOdoSpeed, `${speedStr} tok/s`);

      kvCells.forEach((c, idx) => {
        c.style.transitionDelay = `${idx * 3}ms`;
        if (idx < weightBlocks) {
          c.style.background = "rgba(116, 118, 136, 0.52)";
          c.style.borderColor = "rgba(255, 255, 255, 0.18)";
        } else if (idx < totalBlocks) {
          c.style.background = "rgba(220, 40, 40, 0.84)";
          c.style.borderColor = "rgba(255, 126, 122, 0.52)";
        } else {
          c.style.background = "rgba(255, 255, 255, 0.016)";
          c.style.borderColor = "rgba(255, 255, 255, 0.07)";
        }
      });
    };

    if (rows.length > 0) {
      showRowInMatrix(rows[rows.length - 1]);
      rows.forEach((tr) => {
        tr.addEventListener("pointerenter", () => showRowInMatrix(tr));
      });
    }

    let activeQuant = "ALL";

    const applyFilters = () => {
      const limit = slider ? Number(slider.value) : 12;
      const query = searchInput ? searchInput.value.trim().toLowerCase() : "";
      if (valLabel) valLabel.textContent = `≤ ${limit.toFixed(1)} GB`;

      let visible = 0;
      rows.forEach((tr) => {
        const vram = Number(tr.getAttribute("data-vram") || "0");
        const modelStr = tr.getAttribute("data-model") || "";
        const quantStr = tr.getAttribute("data-quant") || "";

        const okVram = vram <= limit;
        const okQuery = !query || modelStr.includes(query) || quantStr.toLowerCase().includes(query);
        const okQuant = activeQuant === "ALL" || quantStr.includes(activeQuant);

        const show = okVram && okQuery && okQuant;
        tr.style.display = show ? "" : "none";
        if (show) visible++;
      });

      if (countLabel) countLabel.textContent = `匹配 ${visible} / ${rows.length} 款`;
      if (emptyHint) emptyHint.style.display = visible === 0 ? "block" : "none";
    };

    if (slider) slider.addEventListener("input", applyFilters);
    if (searchInput) searchInput.addEventListener("input", applyFilters);
    quantBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        activeQuant = btn.getAttribute("data-quant-filter") || "ALL";
        quantBtns.forEach((b) => b.classList.toggle("active", b === btn));
        applyFilters();
      });
    });
  });

  root.querySelectorAll("[data-copy-cmd]").forEach((btn) => {
    if (btn.getAttribute("data-copy-wired") === "1") return;
    btn.setAttribute("data-copy-wired", "1");
    btn.addEventListener("click", () => {
      const cmd = btn.getAttribute("data-copy-cmd") || "";
      if (navigator.clipboard && cmd) navigator.clipboard.writeText(cmd);
      const prev = btn.textContent;
      btn.textContent = "已复制";
      setTimeout(() => { btn.textContent = prev || "复制 vllm 命令"; }, 1200);
    });
  });
}

/* Bidirectional Tech-Stack <-> Engineering Specimen Interactive Topology */
function wireStackTopology(root = document) {
  const consoleEl = root.querySelector("[data-stack-console]");
  if (!consoleEl || consoleEl.getAttribute("data-wired") === "1") return;
  consoleEl.setAttribute("data-wired", "1");

  const stackNodes = Array.from(root.querySelectorAll("[data-stack-node]"));
  const specimens = Array.from(root.querySelectorAll("[data-specimen]"));
  const inlineChips = Array.from(root.querySelectorAll("[data-stack-chip]"));
  const readoutTitle = root.querySelector("[data-stack-readout-title]");
  const readoutDesc = root.querySelector("[data-stack-readout-desc]");
  const readoutList = root.querySelector("[data-stack-readout-list]");
  const clearBtn = root.querySelector("[data-stack-clear]");

  let lockedStack = null;

  function applyStackFocus(stackId, sourceEl = null) {
    if (sourceEl) {
      const rect = sourceEl.getBoundingClientRect();
      const nx = (rect.left + rect.width * 0.5) / Math.max(1, window.innerWidth) - 0.5;
      stackOpticalPull.x = nx * 0.14;
      stackOpticalPull.boost = 0.14;
    } else if (!stackId) {
      stackOpticalPull.x = 0.0;
      stackOpticalPull.boost = 0.0;
    }

    stackNodes.forEach((btn) => {
      const id = btn.getAttribute("data-stack-node");
      btn.classList.toggle("is-active", id === stackId);
      btn.classList.toggle("is-locked", id === lockedStack);
    });

    inlineChips.forEach((chip) => {
      chip.classList.toggle("is-lit", Boolean(stackId && chip.getAttribute("data-stack-chip") === stackId));
    });

    if (clearBtn) {
      clearBtn.hidden = !lockedStack;
    }

    if (!stackId) {
      specimens.forEach((el) => {
        el.classList.remove("is-stack-match", "is-stack-dim");
      });
      if (readoutTitle) readoutTitle.textContent = "悬停或点选上方任一技术节点";
      if (readoutDesc) readoutDesc.textContent = "实时点亮页面中采用该技术栈的上游 PR、工程系统与实测记录，点击条目可直接定位检视。";
      if (readoutList) readoutList.innerHTML = "";
      return;
    }

    const activeBtn = stackNodes.find((b) => b.getAttribute("data-stack-node") === stackId);
    const label = activeBtn ? (activeBtn.getAttribute("data-stack-label") || activeBtn.textContent.trim()) : stackId;
    const desc = activeBtn ? (activeBtn.getAttribute("data-stack-desc") || "") : "";

    const matched = [];
    specimens.forEach((el) => {
      const tags = (el.getAttribute("data-stacks") || "").split(",").map((s) => s.trim());
      const hit = tags.includes(stackId);
      el.classList.toggle("is-stack-match", hit);
      el.classList.toggle("is-stack-dim", !hit);
      if (hit) {
        matched.push({
          el,
          id: el.id,
          title: el.getAttribute("data-title") || "",
          kind: el.getAttribute("data-kind") || "",
          metric: el.getAttribute("data-metric") || ""
        });
      }
    });

    if (readoutTitle) {
      readoutTitle.textContent = `${label} · 关联 ${matched.length} 项实战成果${lockedStack ? "（已锁定）" : ""}`;
    }
    if (readoutDesc) {
      readoutDesc.textContent = desc;
    }
    if (readoutList) {
      readoutList.innerHTML = "";
      matched.forEach((item) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "readout-jump";
        const kindSpan = document.createElement("span");
        kindSpan.className = "readout-jump-kind";
        kindSpan.textContent = item.kind;
        const titleSpan = document.createElement("span");
        titleSpan.className = "readout-jump-title";
        titleSpan.textContent = item.title;
        const metricSpan = document.createElement("span");
        metricSpan.className = "readout-jump-metric";
        metricSpan.textContent = `${item.metric ? item.metric + " " : ""}↗`;
        btn.append(kindSpan, titleSpan, metricSpan);
        btn.addEventListener("click", () => {
          SoundField.latchClick(true);
          item.el.scrollIntoView({ behavior: "smooth", block: "center" });
          const drawer = item.el.querySelector("details.anatomy-drawer");
          if (drawer && !drawer.open) drawer.open = true;
          item.el.classList.add("is-pulse-focus");
          setTimeout(() => item.el.classList.remove("is-pulse-focus"), 1500);
        });
        readoutList.appendChild(btn);
      });
    }
  }

  stackNodes.forEach((btn) => {
    const id = btn.getAttribute("data-stack-node");
    btn.addEventListener("pointerenter", () => {
      if (!lockedStack) applyStackFocus(id, btn);
    });
    btn.addEventListener("pointerleave", () => {
      if (!lockedStack) applyStackFocus(null);
    });
    btn.addEventListener("click", () => {
      lockedStack = lockedStack === id ? null : id;
      applyStackFocus(lockedStack, lockedStack ? btn : null);
    });
  });

  inlineChips.forEach((chip) => {
    chip.addEventListener("click", (e) => {
      const id = chip.getAttribute("data-stack-chip");
      if (!id) return;
      e.preventDefault();
      e.stopPropagation();
      lockedStack = lockedStack === id ? null : id;
      const targetNode = stackNodes.find((b) => b.getAttribute("data-stack-node") === id);
      applyStackFocus(lockedStack, targetNode || chip);
    });
  });

  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      lockedStack = null;
      applyStackFocus(null);
    });
  }

  /* Reverse mapping: hovering a specimen card subtly illuminates its stack nodes */
  specimens.forEach((spec) => {
    const tags = (spec.getAttribute("data-stacks") || "").split(",").map((s) => s.trim()).filter(Boolean);
    spec.addEventListener("pointerenter", () => {
      const rect = spec.getBoundingClientRect();
      const nx = (rect.left + rect.width * 0.5) / Math.max(1, window.innerWidth) - 0.5;
      stackOpticalPull.x = nx * 0.08;
      stackOpticalPull.boost = 0.08;
      stackNodes.forEach((btn) => {
        const id = btn.getAttribute("data-stack-node");
        btn.classList.toggle("is-peer-lit", tags.includes(id));
      });
    });
    spec.addEventListener("pointerleave", () => {
      if (!lockedStack) {
        stackOpticalPull.x = 0.0;
        stackOpticalPull.boost = 0.0;
      }
      stackNodes.forEach((btn) => btn.classList.remove("is-peer-lit"));
    });
  });
}

/* Interactive State-Machine Circuits, Shiki-Style FLIP Code Morph & Vernier Caliper */
function wireInteractiveDrawersAndVernier(root = document) {
  /* 1. Bug vs. Fix Signal-Pulse Circuits */
  root.querySelectorAll("[data-circuit]").forEach((box) => {
    if (box.getAttribute("data-wired") === "1") return;
    box.setAttribute("data-wired", "1");

    const btnBug = box.querySelector("[data-mode='bug']");
    const btnFix = box.querySelector("[data-mode='fix']");
    const gBug = box.querySelector("[data-branch='bug']");
    const gFix = box.querySelector("[data-branch='fix']");
    const statusEl = box.querySelector("[data-circuit-status]");
    const gateLabel = box.querySelector("[data-gate-label]");
    const hangNode = box.querySelector("[data-hang-node]");
    const okNode = box.querySelector("[data-ok-node]");

    const setMode = (fixed) => {
      if (gBug) gBug.style.display = fixed ? "none" : "";
      if (gFix) gFix.style.display = fixed ? "" : "none";
      if (btnBug) btnBug.classList.toggle("active", !fixed);
      if (btnFix) btnFix.classList.toggle("active", fixed);
      if (hangNode) hangNode.setAttribute("opacity", fixed ? "0.26" : "1");
      if (okNode) {
        okNode.setAttribute("opacity", fixed ? "1" : "0.32");
        okNode.setAttribute("stroke", fixed ? "#e44642" : "rgba(255,255,255,0.14)");
      }
      if (statusEl) {
        statusEl.textContent = fixed
          ? (box.getAttribute("data-fix-status") || "")
          : (box.getAttribute("data-bug-status") || "");
      }
      if (gateLabel) {
        gateLabel.textContent = fixed
          ? (box.getAttribute("data-fix-gate") || "")
          : (box.getAttribute("data-bug-gate") || "");
      }
    };

    if (btnBug) btnBug.addEventListener("click", () => setMode(false));
    if (btnFix) btnFix.addEventListener("click", () => setMode(true));
  });

  /* 2. Magic-Move FLIP Code Diff + Mechanical Odometer (vLLM PR #79156) */
  const mmBox = root.querySelector("[data-magic-move-vllm]");
  if (mmBox && mmBox.getAttribute("data-wired") !== "1") {
    mmBox.setAttribute("data-wired", "1");
    const stage = mmBox.querySelector("[data-mm-stage]");
    const btn = mmBox.querySelector("[data-mm-toggle]");
    const badge = mmBox.querySelector("[data-mm-badge]");
    const odo = mmBox.querySelector("[data-mm-odo]");
    const delta = mmBox.querySelector("[data-mm-delta]");

    const BEFORE = [
      [
        { id: "def", text: "def ", cls: "mm-kw" },
        { id: "fn", text: "kernel_warmup", cls: "mm-fn" },
        { id: "sig", text: "(self) -> None:", cls: "mm-dim" }
      ],
      [
        { id: "c1", text: "    # 无条件导入 3,375 行 glm_loop 与顶层 cutlass 依赖", cls: "mm-dim" }
      ],
      [
        { id: "imp1", text: "    from vllm.model_executor.layers.attention.glm_loop import (", cls: "mm-str" }
      ],
      [
        { id: "imp2", text: "        glm_loop_prefill_warmup)", cls: "mm-str" }
      ],
      [
        { id: "call", text: "    glm_loop_prefill_warmup", cls: "mm-std" },
        { id: "par", text: "()", cls: "mm-dim" }
      ]
    ];

    const AFTER = [
      [
        { id: "def", text: "def ", cls: "mm-kw" },
        { id: "fn", text: "kernel_warmup", cls: "mm-fn" },
        { id: "sig", text: "(self) -> None:", cls: "mm-dim" }
      ],
      [
        { id: "g1", text: "    glm_mod = sys.modules.get(", cls: "mm-std" },
        { id: "g2", text: "\"vllm.model_executor.layers.attention.glm_loop\"", cls: "mm-str" },
        { id: "g3", text: ")", cls: "mm-std" }
      ],
      [
        { id: "if", text: "    if ", cls: "mm-kw" },
        { id: "cond", text: "glm_mod is not None:", cls: "mm-std" }
      ],
      [
        { id: "own", text: "        glm_mod.", cls: "mm-dim" },
        { id: "call", text: "glm_loop_prefill_warmup", cls: "mm-fn" },
        { id: "par", text: "()", cls: "mm-dim" }
      ]
    ];

    let patched = true;

    const renderCode = (lines, animate) => {
      if (!stage) return;
      const prev = new Map();
      if (animate) {
        stage.querySelectorAll("[data-tok]").forEach((el) => {
          prev.set(el.getAttribute("data-tok"), el.getBoundingClientRect());
        });
      }
      stage.innerHTML = "";
      lines.forEach((line) => {
        const row = document.createElement("div");
        row.style.whiteSpace = "pre";
        line.forEach((tok) => {
          const s = document.createElement("span");
          s.className = `mm-token ${tok.cls}`;
          s.setAttribute("data-tok", tok.id);
          s.textContent = tok.text;
          row.appendChild(s);
        });
        stage.appendChild(row);
      });
      if (animate && prev.size > 0) {
        stage.querySelectorAll("[data-tok]").forEach((el) => {
          const old = prev.get(el.getAttribute("data-tok"));
          if (old) {
            const cur = el.getBoundingClientRect();
            el.style.transition = "none";
            el.style.transform = `translate(${old.left - cur.left}px, ${old.top - cur.top}px)`;
            requestAnimationFrame(() => {
              el.style.transition = "";
              el.style.transform = "translate(0, 0)";
            });
          } else {
            el.style.transition = "none";
            el.style.opacity = "0";
            el.style.transform = "translateY(7px)";
            requestAnimationFrame(() => {
              el.style.transition = "";
              el.style.opacity = "1";
              el.style.transform = "translateY(0)";
            });
          }
        });
      }
    };

    renderCode(AFTER, false);
    mountOdometer(odo, "31.37 s");

    if (btn) {
      btn.addEventListener("click", () => {
        patched = !patched;
        renderCode(patched ? AFTER : BEFORE, true);
        mountOdometer(odo, patched ? "31.37 s" : "38.14 s");
        if (badge) {
          badge.textContent = patched ? "PR #79156 · sys.modules 架构驻留门控" : "修复前 (HEAD 82a15d0)";
        }
        if (delta) {
          delta.textContent = patched ? "(Δ −6.77 s)" : "(+6.77 s 冗余导入)";
        }
        btn.textContent = patched ? "对比修复前代码 ↔" : "切换至 PR #79156 修复态 ↔";
      });
    }
  }

  /* 3. Rauno-Style Gaussian Vernier Caliper Rail */
  const rail = root.querySelector("[data-vernier-rail]");
  if (rail && rail.getAttribute("data-wired") !== "1") {
    rail.setAttribute("data-wired", "1");
    const slots = Array.from(rail.querySelectorAll(".vernier-slot"));
    let lastTickIdx = -1;

    rail.addEventListener("pointermove", (e) => {
      const r = rail.getBoundingClientRect();
      const rel = Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height)));
      const focusIdx = rel * (slots.length - 1);
      const nearest = Math.round(focusIdx);

      if (nearest !== lastTickIdx) {
        lastTickIdx = nearest;
        const slot = slots[nearest];
        const isMajor = slot && slot.classList.contains("is-major");
        SoundField.vernierTick(Boolean(isMajor));
      }

      slots.forEach((slot, i) => {
        const bar = slot.querySelector(".rail-tick");
        const isMajor = slot.classList.contains("is-major");
        const d = Math.abs(i - focusIdx);
        const gauss = Math.exp(-(d * d) / 12);
        const baseW = isMajor ? 14 : 7;
        const w = baseW + gauss * 24;
        if (bar) {
          bar.style.width = `${w.toFixed(1)}px`;
          bar.style.background = d < 1.1
            ? "#ef3b36"
            : (isMajor ? `rgba(232,72,68,${0.42 + gauss * 0.55})` : `rgba(255,255,255,${0.14 + gauss * 0.55})`);
        }
        slot.classList.toggle("is-near", isMajor && d < 3.6);
      });
    });

    rail.addEventListener("pointerleave", () => {
      lastTickIdx = -1;
      slots.forEach((slot) => {
        const bar = slot.querySelector(".rail-tick");
        slot.classList.remove("is-near");
        if (bar) {
          bar.style.width = "";
          bar.style.background = "";
        }
      });
    });
  }
  /* 4. Live Upstream PR Ledger Filter (ALL / MERGED / OPEN) */
  const prLedger = root.querySelector("[data-pr-ledger]");
  if (prLedger && prLedger.getAttribute("data-wired") !== "1") {
    prLedger.setAttribute("data-wired", "1");
    const filterBtns = Array.from(prLedger.querySelectorAll("[data-pr-filter]"));
    const prRows = Array.from(prLedger.querySelectorAll("[data-pr-state]"));

    filterBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.getAttribute("data-pr-filter") || "ALL";
        filterBtns.forEach((b) => b.classList.toggle("active", b === btn));
        prRows.forEach((row) => {
          const st = row.getAttribute("data-pr-state") || "";
          row.style.display = mode === "ALL" || st === mode ? "" : "none";
        });
      });
    });
  }
}

/* Chapter Rail & Active Section Detection */
function updateActiveChapter() {
  if (isSubRoute) return;
  const chapters = Array.from(document.querySelectorAll("[data-chapter]"));
  if (!chapters.length) return;

  const anchorY = window.innerHeight * 0.42;
  let bestId = chapters[0].getAttribute("data-chapter") || "threshold";
  let bestDist = Infinity;

  chapters.forEach((sec) => {
    const r = sec.getBoundingClientRect();
    const id = sec.getAttribute("data-chapter");
    if (!id) return;
    if (r.top <= anchorY && r.bottom >= anchorY) {
      bestId = id;
      bestDist = 0;
    } else if (bestDist > 0) {
      const d = Math.min(Math.abs(r.top - anchorY), Math.abs(r.bottom - anchorY));
      if (d < bestDist) {
        bestDist = d;
        bestId = id;
      }
    }
  });

  if (bestId !== activeChapterId) {
    activeChapterId = bestId;
  }

  document.querySelectorAll("[data-rail-target]").forEach((tick) => {
    const t = tick.getAttribute("data-rail-target");
    tick.classList.toggle("active", t === activeChapterId);
  });

  document.querySelectorAll(".nav-menu a[data-hash-match]").forEach((link) => {
    const targets = (link.getAttribute("data-hash-match") || "").split(",");
    link.classList.toggle("active", !isSubRoute && targets.includes(activeChapterId));
  });
}

function syncNavHighlight() {
  const path = window.location.pathname;
  isSubRoute = path !== "/" && path !== "/index.html";
  document.querySelectorAll(".nav-menu a").forEach((link) => {
    const prefixes = (link.getAttribute("data-nav-match") || "").split(",").filter(Boolean);
    const matched = isSubRoute && prefixes.some((p) => path.startsWith(p));
    link.classList.toggle("active", Boolean(matched));
  });
  if (!isSubRoute) {
    updateActiveChapter();
  }
}

/* Cursor-Relative 640nm Grazing Rim-Light Updater */
let grazingSurfaces = [];
function refreshGrazingSurfaces() {
  grazingSurfaces = Array.from(document.querySelectorAll("[data-grazing]"));
}

let grazingRafPending = false;
let lastClientX = -9999;
let lastClientY = -9999;

function scheduleGrazingUpdate(cx, cy) {
  lastClientX = cx;
  lastClientY = cy;
  if (grazingRafPending || !grazingSurfaces.length) return;
  grazingRafPending = true;
  requestAnimationFrame(() => {
    grazingRafPending = false;
    const vh = window.innerHeight;
    for (let i = 0; i < grazingSurfaces.length; i++) {
      const el = grazingSurfaces[i];
      const r = el.getBoundingClientRect();
      if (r.bottom < -120 || r.top > vh + 120) continue;
      const x = lastClientX - r.left;
      const y = lastClientY - r.top;
      const near =
        lastClientX >= r.left - 240 &&
        lastClientX <= r.right + 240 &&
        lastClientY >= r.top - 240 &&
        lastClientY <= r.bottom + 240;
      if (near) {
        el.style.setProperty("--gx", `${x.toFixed(1)}px`);
        el.style.setProperty("--gy", `${y.toFixed(1)}px`);
        if (el.getAttribute("data-lit") !== "1") el.setAttribute("data-lit", "1");
      } else if (el.getAttribute("data-lit") === "1") {
        el.removeAttribute("data-lit");
      }
    }
  });
}

function quinticInOut(t) {
  return t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2;
}

export function bootRedReality() {
  syncNavHighlight();
  wireBenchmarkControls(document);
  wireStackTopology(document);
  wireInteractiveDrawersAndVernier(document);
  refreshGrazingSurfaces();

  if (!window.__ykPageLoadListener) {
    window.__ykPageLoadListener = true;
    document.addEventListener("astro:page-load", () => {
      stackOpticalPull = { x: 0.0, y: 0.0, boost: 0.0 };
      syncNavHighlight();
      wireBenchmarkControls(document);
      wireStackTopology(document);
      wireInteractiveDrawersAndVernier(document);
      refreshGrazingSurfaces();
    });
  }

  if (window.__ykRedPersistentBooted) return;
  window.__ykRedPersistentBooted = true;

  const audioBtn = document.getElementById("audio-btn");
  const audioVol = document.getElementById("audio-vol");

  if (audioBtn) {
    audioBtn.addEventListener("click", async () => {
      await SoundField.toggle();
    });
  }

  if (audioVol) {
    audioVol.addEventListener("input", () => SoundField.setVolume(audioVol.value));
  }

  document.addEventListener("click", (e) => {
    const target = e.target.closest("button, a, summary, [data-clickable]");
    if (!target || target.id === "audio-btn") return;
    const isClosing = target.classList.contains("release-btn");
    SoundField.latchClick(!isClosing);
  });

  document.addEventListener("pointerdown", (e) => {
    if (e.target.closest("input[type='range']")) SoundField.latchClick(true);
  }, { passive: true });

  /* ================= ENTRANCE SEQUENCE STATE MACHINE ================= */
  const prefersReducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const htmlEl = document.documentElement;
  let runIntro = htmlEl.classList.contains("intro-pending") && !prefersReducedMotion;
  window.__ykIntroPlayedInTab = true;

  if (!runIntro && htmlEl.classList.contains("intro-pending")) {
    htmlEl.classList.remove("intro-pending");
  }

  let introElapsed = 0.0;
  let introTextRevealed = !runIntro;

  SoundField.bootForSession({
    isIntro: runIntro,
    introSwellDelayMs: runIntro ? 750 : 80
  });

  /* Allow impatient scroll wheel to fast-forward the glide smoothly without trapping the user */
  window.addEventListener("wheel", () => {
    if (runIntro && !introTextRevealed && introElapsed < 6.35) {
      introElapsed = 6.35;
    }
  }, { passive: true });

  /* ================= WEBGL SCP-3001 RED LIGHT RENDERER ================= */
  const canvas = document.getElementById("void-canvas");
  if (!canvas) {
    htmlEl.classList.remove("intro-pending");
    return;
  }
  const rootStyle = htmlEl.style;
  const gl = canvas.getContext("webgl", {
    antialias: false,
    alpha: false,
    depth: false,
    stencil: false,
    powerPreference: "high-performance"
  });

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    canvas.width = Math.max(2, Math.floor(window.innerWidth * dpr));
    canvas.height = Math.max(2, Math.floor(window.innerHeight * dpr));
    if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
    updateActiveChapter();
  }
  window.addEventListener("resize", resize);
  resize();

  let pointer = { x: 0.1, y: 0.1, tx: 0.1, ty: 0.1 };
  let isPressed = false;
  let pulsePhase = 0.0;
  let contactPain = 0.0;
  let waveRadius = 2.0;
  let pageScrollRatio = 0.0;
  let subRouteSmooth = isSubRoute ? 1.0 : 0.0;

  const restTopY = CHAPTER_OPTICS.threshold.oy;
  let originPos = { x: 0.50, y: runIntro ? 0.50 : restTopY };
  let auraLag = { x: 0.50, y: originPos.y };
  let smoothZ = CHAPTER_OPTICS.threshold.z;
  let smoothSpread = CHAPTER_OPTICS.threshold.spread;

  window.addEventListener("pointermove", (e) => {
    pointer.tx = e.clientX / Math.max(1, window.innerWidth);
    pointer.ty = 1.0 - (e.clientY / Math.max(1, window.innerHeight));
    scheduleGrazingUpdate(e.clientX, e.clientY);
  }, { passive: true });

  window.addEventListener("pointerdown", () => {
    isPressed = true;
    if (waveRadius > 0.8) waveRadius = 0.0;
  }, { passive: true });
  window.addEventListener("pointerup", () => { isPressed = false; }, { passive: true });
  window.addEventListener("pointercancel", () => { isPressed = false; }, { passive: true });

  window.addEventListener("scroll", () => {
    const maxS = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    pageScrollRatio = Math.min(1, Math.max(0, window.scrollY / maxS));
    updateActiveChapter();
    if (lastClientX > -999) scheduleGrazingUpdate(lastClientX, lastClientY);
  }, { passive: true });

  if (!gl) {
    htmlEl.classList.remove("intro-pending");
    return;
  }

  const vsSource = `
    attribute vec2 a_pos;
    void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
  `;

  const fsSource = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif

    uniform vec2 u_res;
    uniform float u_time;
    uniform vec2 u_origin;
    uniform vec2 u_aura;
    uniform float u_invZ;
    uniform float u_ledPower;
    uniform float u_pain;
    uniform float u_waveR;
    uniform float u_spread;

    float ign(vec2 p) {
      return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
    }

    void main() {
      vec2 uv = gl_FragCoord.xy / u_res;
      float aspect = u_res.x / u_res.y;
      vec2 scale = vec2(aspect, 1.0);

      vec2 p = (uv - u_origin) * scale;
      vec2 pAura = (uv - u_aura) * scale;

      float r = length(p);
      float rAuraSq = dot(pAura, pAura) / max(0.35, u_spread * u_spread);

      float s = u_invZ;
      float scaledR = r / max(0.18, s);
      float scaledRSq = scaledR * scaledR;

      float dieCore = 1.0 / (1.0 + scaledRSq * 26000.0);
      float rubyCapsule = 1.0 / pow(1.0 + scaledRSq * 2100.0, 1.28);
      float retinalScatter = (1.0 / (1.0 + scaledRSq * (95.0 / u_spread))) * exp(-scaledR * (3.4 / sqrt(u_spread)));
      float gelBleed = (1.0 / (1.0 + rAuraSq * 7.5)) * exp(-sqrt(rAuraSq) * 1.65) * s * u_spread;

      float pupilWhisper = exp(-abs(p.y / max(0.2, s)) * 210.0) * exp(-abs(p.x / max(0.2, s)) * 18.0);
      float waveShell = exp(-pow((r - u_waveR) * 26.0, 2.0)) * (1.0 - smoothstep(0.0, 0.72, u_waveR)) * u_pain;

      vec3 voidBlack = vec3(0.0038, 0.0038, 0.0065);
      vec3 hotDie = vec3(1.0, 0.80, 0.76);
      vec3 pureRed = vec3(0.96, 0.07, 0.08);
      vec3 arterial = vec3(0.56, 0.02, 0.035);
      vec3 venousGel = vec3(0.13, 0.008, 0.015);

      float pwr = u_ledPower;
      vec3 col = voidBlack;

      col += venousGel * (gelBleed * (0.28 * pwr + 0.24 * pwr + 0.35 * u_pain));
      col += arterial * (retinalScatter * 0.72 * pwr * (0.8 + 0.4 * s));
      col += pureRed * (rubyCapsule * 1.28 * pwr);
      col += pureRed * (pupilWhisper * 0.16 * pow(pwr, 2.0) * s);
      col += hotDie * (dieCore * 1.35 * pow(max(pwr, 0.0), 1.35));
      col += vec3(0.65, 0.05, 0.07) * (waveShell * 0.18);

      /* Cone-Masked Tyndall Out-of-Focus Micro-Dust (Visible ONLY inside the downward 640nm beam) */
      if (p.y < 0.03 && p.y > -0.34 && abs(p.x) < 0.24 && pwr > 0.2) {
        float coneSigma = max(0.028, (-p.y) * 0.56 + 0.026);
        float coneMask = exp(-(p.x * p.x) / (2.0 * coneSigma * coneSigma)) * (1.0 - smoothstep(0.02, 0.33, -p.y));
        if (coneMask > 0.015) {
          float dustSum = 0.0;
          for (int i = 0; i < 9; i++) {
            float fi = float(i);
            float mx = sin(u_time * (0.11 + fi * 0.017) + fi * 2.399) * 0.14;
            float my = -fract(fi * 0.137 + u_time * (0.016 + mod(fi, 3.0) * 0.005)) * 0.30 - 0.015;
            vec2 md = p - vec2(mx, my);
            float rad = 0.0038 + mod(fi, 3.0) * 0.0022;
            dustSum += exp(-dot(md, md) / (rad * rad)) * (0.55 + 0.45 * sin(u_time * 0.9 + fi));
          }
          col += vec3(0.86, 0.22, 0.20) * (dustSum * coneMask * pwr * 0.11);
        }
      }

      col = col / (1.0 + col * 0.35);

      float jitter = fract(u_time * 0.618034) * 89.0;
      float d1 = ign(gl_FragCoord.xy + jitter);
      float d2 = ign(gl_FragCoord.xy + jitter + vec2(23.7, 51.3));
      col += (d1 + d2 - 1.0) * (1.9 / 255.0);

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `;

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  }

  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSource));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSource));
  gl.linkProgram(prog);
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
    -1, -1,  1, -1, -1,  1,
    -1,  1,  1, -1,  1,  1
  ]), gl.STATIC_DRAW);

  const aPos = gl.getAttribLocation(prog, "a_pos");
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const uRes = gl.getUniformLocation(prog, "u_res");
  const uTime = gl.getUniformLocation(prog, "u_time");
  const uOrigin = gl.getUniformLocation(prog, "u_origin");
  const uAura = gl.getUniformLocation(prog, "u_aura");
  const uInvZ = gl.getUniformLocation(prog, "u_invZ");
  const uLedPower = gl.getUniformLocation(prog, "u_ledPower");
  const uPain = gl.getUniformLocation(prog, "u_pain");
  const uWaveR = gl.getUniformLocation(prog, "u_waveR");
  const uSpread = gl.getUniformLocation(prog, "u_spread");

  let lastTime = performance.now();
  const t0 = lastTime;

  function tick(now) {
    requestAnimationFrame(tick);
    if (document.hidden) {
      lastTime = now;
      return;
    }

    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001));
    lastTime = now;
    const sec = (now - t0) * 0.001;

    subRouteSmooth += ((isSubRoute ? 1.0 : 0.0) - subRouteSmooth) * (1.0 - Math.exp(-dt * 3.2));
    pointer.x += (pointer.tx - pointer.x) * (1.0 - Math.exp(-dt * 7.0));
    pointer.y += (pointer.ty - pointer.y) * (1.0 - Math.exp(-dt * 7.0));

    let introScale = 1.0;
    let introY = restTopY;
    let introZoom = 1.0;

    if (runIntro) {
      introElapsed += dt;

      if (introElapsed < 0.95) {
        introScale = 0.0;
      } else if (introElapsed < 3.85) {
        const p = (introElapsed - 0.95) / 2.90;
        const s = p * p * (3.0 - 2.0 * p);
        introScale = Math.pow(s, 1.35);
      } else {
        introScale = 1.0;
      }

      if (introElapsed < 4.30) {
        introY = 0.50;
        introZoom = 1.16;
      } else if (introElapsed < 6.90) {
        const g = quinticInOut((introElapsed - 4.30) / 2.60);
        introY = 0.50 + (restTopY - 0.50) * g;
        introZoom = 1.16 + (1.00 - 1.16) * g;
      } else {
        introY = restTopY;
        introZoom = 1.0;
      }

      if (!introTextRevealed && introElapsed >= 6.75) {
        introTextRevealed = true;
        window.scrollTo(0, 0);
        htmlEl.classList.add("intro-reveal");
        htmlEl.classList.remove("intro-pending");
        setTimeout(() => {
          htmlEl.classList.remove("intro-reveal");
          if ("scrollRestoration" in history) {
            history.scrollRestoration = "auto";
          }
          runIntro = false;
          SoundField.disarmIntroAutoWake();
        }, 4000);
      }
    }

    const chOpt = isSubRoute
      ? { ox: 0.80, oy: 0.84, z: 2.35, spread: 0.85 }
      : (CHAPTER_OPTICS[activeChapterId] || CHAPTER_OPTICS.threshold);

    smoothZ += (chOpt.z - smoothZ) * (1.0 - Math.exp(-dt * 2.1));
    smoothSpread += (chOpt.spread - smoothSpread) * (1.0 - Math.exp(-dt * 2.1));

    const aspect = canvas.width / Math.max(1, canvas.height);
    const zDepth = Math.max(0.55, smoothZ) / introZoom;
    const invZ = 1.0 / zDepth;

    const driftX = Math.sin(sec * 0.29) * 0.007 * invZ;
    const driftY = Math.cos(sec * 0.23 + 1.1) * 0.006 * invZ;
    const parallaxX = (pointer.x - 0.5) * 0.024 * invZ;
    const parallaxY = (pointer.y - 0.5) * 0.016 * invZ;

    if (runIntro && introElapsed < 6.90) {
      originPos.x = 0.50 + driftX * 0.35;
      originPos.y = introY + driftY * 0.35;
    } else {
      const targetOx = chOpt.ox + stackOpticalPull.x + parallaxX + driftX;
      const targetOy = chOpt.oy + parallaxY + driftY;
      originPos.x += (targetOx - originPos.x) * (1.0 - Math.exp(-dt * 2.0));
      originPos.y += (targetOy - originPos.y) * (1.0 - Math.exp(-dt * 2.0));
    }

    const auraRate = (runIntro && introElapsed < 6.90) ? 1.25 : 1.5;
    auraLag.x += (originPos.x - auraLag.x) * (1.0 - Math.exp(-dt * auraRate));
    auraLag.y += (originPos.y - auraLag.y) * (1.0 - Math.exp(-dt * auraRate));

    const dx = (pointer.x - originPos.x) * aspect;
    const dy = pointer.y - originPos.y;
    const distToRed = Math.hypot(dx, dy);

    const proximity = (!runIntro || introTextRevealed)
      ? Math.max(0, 1.0 - distToRed / (0.16 * Math.max(0.45, invZ)))
      : 0.0;
    const pressingLight = isPressed && distToRed < 0.18 && (!runIntro || introTextRevealed);
    const targetPain = Math.min(1.0, proximity * proximity * 1.15 + (pressingLight ? 0.78 : 0.0));
    contactPain += (targetPain - contactPain) * (1.0 - Math.exp(-dt * 5.0));

    if (contactPain > 0.38 && waveRadius > 0.75) waveRadius = 0.0;
    if (waveRadius < 1.5) waveRadius += dt * 0.38;

    if (!prefersReducedMotion && contactPain > 0.50) {
      const intensity = (contactPain - 0.50) * 2.0;
      const jx = ((Math.sin(sec * 97.3) + Math.cos(sec * 61.7)) * 0.45 * intensity).toFixed(2);
      const op = (1.0 - Math.max(0, Math.sin(sec * 43.0)) * 0.07 * intensity).toFixed(3);
      rootStyle.setProperty("--hume-jitter-x", `${jx}px`);
      rootStyle.setProperty("--hume-static-op", op);
    } else {
      rootStyle.setProperty("--hume-jitter-x", "0px");
      rootStyle.setProperty("--hume-static-op", "1");
    }

    const freqHz = 0.23 + contactPain * 0.82;
    if (runIntro && introElapsed < 6.90) {
      pulsePhase = 0.18;
    } else {
      pulsePhase += dt * freqHz;
    }
    const cyc = pulsePhase % 1.0;

    let env = 1.0;
    if (cyc < 0.10) {
      const u = cyc / 0.10;
      env = u * u * (3.0 - 2.0 * u);
    } else if (cyc < 0.56) {
      env = 1.0;
    } else if (cyc < 0.84) {
      const u = (cyc - 0.56) / 0.28;
      env = 1.0 - u * u * (3.0 - 2.0 * u);
    } else {
      env = 0.0;
    }

    if (contactPain < 0.25 && (Math.floor(pulsePhase) % 4 === 3) && cyc > 0.86 && cyc < 0.94) {
      env = 0.65;
    }

    const baseBlink = Math.min(1.08, 0.15 + 0.85 * env + stackOpticalPull.boost);
    const ledPower = baseBlink * introScale;

    SoundField.syncPhysics(now, ledPower, invZ, contactPain, pageScrollRatio, subRouteSmooth);

    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uTime, sec);
    gl.uniform2f(uOrigin, originPos.x, originPos.y);
    gl.uniform2f(uAura, auraLag.x, auraLag.y);
    gl.uniform1f(uInvZ, invZ);
    gl.uniform1f(uLedPower, ledPower);
    gl.uniform1f(uPain, contactPain);
    gl.uniform1f(uWaveR, waveRadius);
    gl.uniform1f(uSpread, smoothSpread);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  requestAnimationFrame(tick);
}
