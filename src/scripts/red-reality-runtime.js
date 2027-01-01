/* ==========================================================================
 * SCP-3001 "RED REALITY" PERSISTENT RUNTIME (WebGL + Tape Audio + Intro + Tools)
 * - Slow Darkroom Film-Opening Sequence on initial `/` load:
 *   0.00s-0.95s: Pure pitch black (#010102) stillness
 *   0.95s-3.85s: Solitary 640nm Red Dot slowly ignites from faint ember at (0.50, 0.50)
 *                with ultra-slow swelling Dream-Pop tape score
 *   3.85s-4.30s: Brief suspended gaze at center
 *   4.30s-6.90s: Red Dot drifts upward through viscous gel to resting sky (0.50, 0.81)
 *   6.75s-10.5s: Typography & navigation develop slowly in darkroom waves
 * ========================================================================== */

let isSubRoute = false;
let isNocturneRoute = false;
let customDepthOffset = 0.0;
let customTapeFlutter = 0.0;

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
    const readingScale = (isSubRoute && !isNocturneRoute) ? 0.68 : 1.0;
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

  /* Balanced entrance audio flow:
   * 1. If browser already permits autoplay -> start automatically with the red dot.
   * 2. If browser suspends cold-tab autoplay -> never stall the visual entrance;
   *    if the user clicks/interacts WHILE the slow intro is playing, treat it as engagement and swell the music in;
   *    if the user never clicks during the intro, disarm cleanly when intro ends and proceed silently. */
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
    const submerge = Math.min(1.0, scrollRatio * 0.70 + subRouteVal * 0.42 + customTapeFlutter * 0.55);
    gelFilter.frequency.setTargetAtTime(Math.max(540, 2250 - submerge * 1550), t, 0.12);
    masterGain.gain.setTargetAtTime(currentTargetMaster(), t, 0.30);

    biasGain.gain.setTargetAtTime(0.010 + 0.036 * ledPower * invZ + customTapeFlutter * 0.022, t, 0.06);
    painHumGain.gain.setTargetAtTime(contactPain > 0.03 ? (contactPain * (0.09 + 0.18 * ledPower)) : 0.0, t, 0.06);
    staticGain.gain.setTargetAtTime(
      contactPain > 0.35 ? ((contactPain - 0.35) * 0.22) : (customTapeFlutter * 0.045),
      t,
      0.05
    );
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

  async function wakeIfUnmuted() {
    if (userMutedInSession || enabled) return enabled;
    init();
    if (!ctx) return false;
    try { await ctx.resume(); } catch (_) {}
    if (ctx.state === "running") {
      startSwellIn(false, 0);
      return true;
    }
    return false;
  }

  return { toggle, bootForSession, disarmIntroAutoWake, wakeIfUnmuted, setVolume, latchClick, syncPhysics };
})();

/* Interactive 12GB Benchmark Search + Quantization + VRAM Slider + Copy */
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

function wireNocturneControls(root = document) {
  const lightsBtn = root.querySelector("[data-lights-out-btn]");
  if (lightsBtn && lightsBtn.getAttribute("data-wired") !== "1") {
    lightsBtn.setAttribute("data-wired", "1");
    lightsBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      SoundField.wakeIfUnmuted();
      setTimeout(() => {
        document.documentElement.classList.add("lights-out");
      }, 30);
    });
  }

  const depthInput = root.querySelector("[data-nocturne-depth]");
  if (depthInput && depthInput.getAttribute("data-wired") !== "1") {
    depthInput.setAttribute("data-wired", "1");
    depthInput.value = String(Math.round((0.5 - customDepthOffset) * 100));
    depthInput.addEventListener("input", () => {
      customDepthOffset = 0.5 - Number(depthInput.value) / 100;
    });
  }

  const flutterInput = root.querySelector("[data-nocturne-flutter]");
  if (flutterInput && flutterInput.getAttribute("data-wired") !== "1") {
    flutterInput.setAttribute("data-wired", "1");
    flutterInput.value = String(Math.round(customTapeFlutter * 100));
    flutterInput.addEventListener("input", () => {
      customTapeFlutter = Math.max(0, Math.min(1, Number(flutterInput.value) / 100));
    });
  }
}

function syncNavHighlight() {
  const path = window.location.pathname;
  isSubRoute = path !== "/" && path !== "/index.html";
  isNocturneRoute = path.startsWith("/nocturne");
  if (!isNocturneRoute) {
    document.documentElement.classList.remove("lights-out");
    customDepthOffset = 0.0;
    customTapeFlutter = 0.0;
  }
  document.querySelectorAll(".nav-menu a[data-nav-match]").forEach((link) => {
    const prefix = link.getAttribute("data-nav-match") || "";
    const matched =
      isSubRoute &&
      prefix &&
      (path.startsWith(prefix) || (prefix === "/notes" && path.startsWith("/blog")));
    link.classList.toggle("active", Boolean(matched));
  });
}

/* Smooth quintic ease-in-out for viscous black-gel glide */
function quinticInOut(t) {
  return t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2;
}

export function bootRedReality() {
  syncNavHighlight();
  wireBenchmarkControls(document);
  wireNocturneControls(document);

  if (!window.__ykPageLoadListener) {
    window.__ykPageLoadListener = true;
    document.addEventListener("astro:page-load", () => {
      syncNavHighlight();
      wireBenchmarkControls(document);
      wireNocturneControls(document);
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

  /* Exit Pure Darkroom "Lights Out" mode on click or Escape/Space */
  window.addEventListener("click", () => {
    if (document.documentElement.classList.contains("lights-out")) {
      document.documentElement.classList.remove("lights-out");
      SoundField.latchClick(false);
    }
  });
  window.addEventListener("keydown", (e) => {
    if (
      document.documentElement.classList.contains("lights-out") &&
      (e.key === "Escape" || e.key === " " || e.key === "Enter")
    ) {
      document.documentElement.classList.remove("lights-out");
      SoundField.latchClick(false);
    }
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
  }
  window.addEventListener("resize", resize);
  resize();

  let pointer = { x: 0.1, y: 0.1, tx: 0.1, ty: 0.1 };
  let isPressed = false;
  let pulsePhase = 0.0;
  let contactPain = 0.0;
  let waveRadius = 2.0;
  let hoveringRedLight = false;
  window.addEventListener("click", (e) => {
    if (document.documentElement.classList.contains("lights-out")) return;
    if (!isSubRoute && (!runIntro || introTextRevealed) && hoveringRedLight) {
      const hitInteractive = e.target && e.target.closest && e.target.closest("a, button, input, summary");
      if (!hitInteractive) {
        const portalLink = document.getElementById("red-light-threshold");
        if (portalLink) {
          SoundField.latchClick(true);
          portalLink.click();
        }
      }
    }
  });
  let pageScrollRatio = 0.0;
  let subRouteSmooth = (isSubRoute && !isNocturneRoute) ? 1.0 : 0.0;
  let nocturneSmooth = isNocturneRoute ? 1.0 : 0.0;
  let lightsOutSmooth = 0.0;

  /* Start dead-center (0.50, 0.50) during entrance, or at resting sky (0.50, 0.81) otherwise */
  let originPos = { x: 0.50, y: runIntro ? 0.50 : 0.81 };
  let auraLag = { x: 0.50, y: originPos.y };

  window.addEventListener("pointermove", (e) => {
    pointer.tx = e.clientX / Math.max(1, window.innerWidth);
    pointer.ty = 1.0 - (e.clientY / Math.max(1, window.innerHeight));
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
      float rAuraSq = dot(pAura, pAura);

      float s = u_invZ;
      float scaledR = r / max(0.18, s);
      float scaledRSq = scaledR * scaledR;

      float dieCore = 1.0 / (1.0 + scaledRSq * 26000.0);
      float rubyCapsule = 1.0 / pow(1.0 + scaledRSq * 2100.0, 1.28);
      float retinalScatter = (1.0 / (1.0 + scaledRSq * 95.0)) * exp(-scaledR * 3.4);
      float gelBleed = (1.0 / (1.0 + rAuraSq * 7.5)) * exp(-sqrt(rAuraSq) * 1.65) * s;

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

    const isLightsOut = htmlEl.classList.contains("lights-out");
    const targetSub = (isSubRoute && !isNocturneRoute) ? 1.0 : 0.0;
    subRouteSmooth += (targetSub - subRouteSmooth) * (1.0 - Math.exp(-dt * 3.5));
    nocturneSmooth += ((isNocturneRoute ? 1.0 : 0.0) - nocturneSmooth) * (1.0 - Math.exp(-dt * 3.2));
    lightsOutSmooth += ((isLightsOut ? 1.0 : 0.0) - lightsOutSmooth) * (1.0 - Math.exp(-dt * 2.4));
    pointer.x += (pointer.tx - pointer.x) * (1.0 - Math.exp(-dt * 7.0));
    pointer.y += (pointer.ty - pointer.y) * (1.0 - Math.exp(-dt * 7.0));

    let introScale = 1.0;
    let introY = 0.81;
    let introZoom = 1.0;

    if (runIntro) {
      introElapsed += dt;

      /* Phase 1 (0.00s - 0.95s): Pure pitch-black stillness
       * Phase 2 (0.95s - 3.85s): Slow ember-to-ruby ignition at dead center (0.50, 0.50)
       * Phase 2.5 (3.85s - 4.30s): Suspended still gaze at center before moving */
      if (introElapsed < 0.95) {
        introScale = 0.0;
      } else if (introElapsed < 3.85) {
        const p = (introElapsed - 0.95) / 2.90;
        const s = p * p * (3.0 - 2.0 * p);
        /* Gentle power curve lingers longer in faint ember range before blooming */
        introScale = Math.pow(s, 1.35);
      } else {
        introScale = 1.0;
      }

      /* Phase 3 (4.30s - 6.90s): Slow viscous upward drift from center (0.50) to upper sky (0.81) */
      if (introElapsed < 4.30) {
        introY = 0.50;
        introZoom = 1.18;
      } else if (introElapsed < 6.90) {
        const g = quinticInOut((introElapsed - 4.30) / 2.60);
        introY = 0.50 + (0.81 - 0.50) * g;
        introZoom = 1.18 + (1.00 - 1.18) * g;
      } else {
        introY = 0.81;
        introZoom = 1.0;
      }

      /* Phase 4 (6.75s): Develop typography & navigation in slow darkroom waves */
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
          /* Intro finished without user interaction -> retire auto-wake and proceed cleanly in silent mode */
          SoundField.disarmIntroAutoWake();
        }, 4000);
      }
    }

    const aspect = canvas.width / Math.max(1, canvas.height);
    const baseDepth =
      1.0 +
      pageScrollRatio * (1.8 * (1.0 - lightsOutSmooth)) +
      subRouteSmooth * 1.65 -
      nocturneSmooth * 0.16 -
      lightsOutSmooth * 0.18 +
      customDepthOffset * 0.75;
    const zDepth = Math.max(0.48, baseDepth) / introZoom;
    const invZ = 1.0 / zDepth;

    const driftX = Math.sin(sec * 0.29) * 0.007 * invZ;
    const driftY = Math.cos(sec * 0.23 + 1.1) * 0.006 * invZ;

    if (runIntro && introElapsed < 6.90) {
      originPos.x = 0.50 + driftX * 0.35;
      originPos.y = introY + driftY * 0.35;
    } else {
      const targetOx = 0.50 + subRouteSmooth * 0.32 + driftX;
      const baseOy = 0.81 - nocturneSmooth * 0.04 - lightsOutSmooth * 0.23;
      const targetOy = baseOy + pageScrollRatio * 0.08 * (1.0 - lightsOutSmooth) + subRouteSmooth * 0.05 + driftY;
      originPos.x += (targetOx - originPos.x) * (1.0 - Math.exp(-dt * 3.2));
      originPos.y += (targetOy - originPos.y) * (1.0 - Math.exp(-dt * 3.2));
    }

    const auraRate = (runIntro && introElapsed < 6.90) ? 1.25 : 1.8;
    auraLag.x += (originPos.x - auraLag.x) * (1.0 - Math.exp(-dt * auraRate));
    auraLag.y += (originPos.y - auraLag.y) * (1.0 - Math.exp(-dt * auraRate));

    const dx = (pointer.x - originPos.x) * aspect;
    const dy = pointer.y - originPos.y;
    const distToRed = Math.hypot(dx, dy);

    const canClickLight = !isSubRoute && (!runIntro || introTextRevealed) && !isLightsOut && distToRed < 0.042;
    if (canClickLight !== hoveringRedLight) {
      hoveringRedLight = canClickLight;
      document.body.style.cursor = canClickLight ? "pointer" : "";
    }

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
      /* Anchor inside the full-radiance plateau (0.10..0.56) during ignition & glide so handoff to breathing is C1-continuous */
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

    const baseBlink = 0.15 + 0.85 * env;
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

    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  requestAnimationFrame(tick);
}
