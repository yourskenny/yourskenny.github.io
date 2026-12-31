/* ==========================================================================
 * SCP-3001 "RED REALITY" RUNTIME ENGINE (WebGL + Generative Audio + Z-Chamber)
 * - Solitary 640nm Red Recording LED PSF (<0.08ms/frame, 0 stripes/patterns)
 * - Disintegrating Dream-Pop Tape Soundscape (-14 LUFS calibrated)
 * - Universal Proximate Two-Stage LSS Mechanical Latch Foley (foleyBus)
 * - Continuous 3D Z-Depth Camera + Meridian Mode + PushState In-Situ Reader
 * ========================================================================== */

let activeManifestIdx = null;
let layoutMode = "z";
let isStandalonePage = false;

export const SoundField = (() => {
  let ctx = null;
  let enabled = false;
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

  function isReadingMode() {
    return isStandalonePage || activeManifestIdx !== null;
  }

  function currentTargetMaster() {
    const readingScale = isReadingMode() ? 0.65 : 1.0;
    return userVol * 0.95 * readingScale;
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
    if (!ctx || !enabled || document.hidden) return;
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

    const baseWait = isReadingMode() ? 13000 : 8200;
    chordTimer = setTimeout(playTapeChord, baseWait + Math.random() * 3000);
  }

  function latchClick(opening = true, forcePlay = false, softScale = 1.0) {
    if (!ctx || (!enabled && !forcePlay) || document.hidden) return;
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
    snapG.gain.setValueAtTime(0.72 * softScale, now);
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
    edgeG.gain.setValueAtTime(0.42 * softScale, now);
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
    bodyG.gain.setValueAtTime(0.54 * softScale, t2);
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
    catchG.gain.setValueAtTime(0.32 * softScale, t2);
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

  function depthSwell(goingDeep = true) {
    if (!ctx || !enabled || document.hidden) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = "triangle";
    osc.frequency.setValueAtTime(goingDeep ? 196.0 : 130.81, now);
    osc.frequency.exponentialRampToValueAtTime(goingDeep ? 110.0 : 174.61, now + 0.46);
    lp.type = "lowpass";
    lp.frequency.value = 520;

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);

    osc.connect(lp);
    lp.connect(g);
    g.connect(wetBus);
    osc.start(now);
    osc.stop(now + 0.56);
  }

  async function toggle() {
    init();
    if (!ctx) return false;
    if (ctx.state === "suspended") {
      try { await ctx.resume(); } catch (_) {}
    }
    enabled = !enabled;
    const now = ctx.currentTime;
    if (chordTimer) { clearTimeout(chordTimer); chordTimer = null; }

    if (enabled) {
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(Math.max(0.25, masterGain.gain.value), now);
      masterGain.gain.setTargetAtTime(currentTargetMaster(), now, 0.16);
      latchClick(true, true);
      chordTimer = setTimeout(playTapeChord, 220);
    } else {
      latchClick(false, true);
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(0.0001, now + 0.065, 0.18);
    }
    return enabled;
  }

  function setVolume(pct) {
    userVol = Math.max(0.1, Math.min(1.0, Number(pct) / 100));
    if (ctx && enabled && !document.hidden) {
      masterGain.gain.setTargetAtTime(currentTargetMaster(), ctx.currentTime, 0.08);
    }
  }

  function syncPhysics(nowMs, ledPower, invZ, contactPain, depthRatio, manifestOpenVal) {
    if (!ctx || !enabled || document.hidden) return;
    if (nowMs - lastAudioSync < 50) return;
    lastAudioSync = nowMs;

    const t = ctx.currentTime;
    const submerge = Math.min(1.0, depthRatio * 0.72 + manifestOpenVal * 0.45);
    gelFilter.frequency.setTargetAtTime(Math.max(620, 2250 - submerge * 1500), t, 0.12);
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

  return { toggle, setVolume, latchClick, depthSwell, syncPhysics };
})();

/* Wire Interactive 12GB Benchmark Table Filtering & CLI Copy inside any container */
export function wireBenchmarkControls(root = document) {
  const slider = root.querySelector("[data-bench-vram-slider]");
  const valLabel = root.querySelector("[data-bench-vram-label]");
  const rows = root.querySelectorAll("[data-bench-row]");

  if (slider && rows.length) {
    const applyFilter = () => {
      const limit = Number(slider.value);
      if (valLabel) valLabel.textContent = `≤ ${limit.toFixed(1)} GB`;
      rows.forEach((tr) => {
        const vram = Number(tr.getAttribute("data-vram") || "0");
        tr.style.display = vram <= limit ? "" : "none";
      });
    };
    slider.addEventListener("input", applyFilter);
  }

  root.querySelectorAll("[data-copy-cmd]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const cmd = btn.getAttribute("data-copy-cmd") || "";
      if (navigator.clipboard && cmd) navigator.clipboard.writeText(cmd);
      const prev = btn.textContent;
      btn.textContent = "已复制";
      setTimeout(() => { btn.textContent = prev || "复制参数"; }, 1200);
    });
  });
}

export function bootRedReality() {
  const zChamberEl = document.getElementById("z-chamber");
  const meridianEl = document.getElementById("meridian-stream");
  const overlayEl = document.getElementById("manifest-overlay");
  const sheetEl = document.getElementById("manifest-sheet");
  const whisperEl = document.getElementById("z-whisper");
  const previewEl = document.getElementById("depth-preview");
  const audioBtn = document.getElementById("audio-btn");
  const audioVol = document.getElementById("audio-vol");
  const modeBtn = document.getElementById("mode-btn");
  const brandStamp = document.getElementById("brand-origin-link");

  isStandalonePage = !zChamberEl;

  /* Restore layout mode preference within session */
  const savedMode = sessionStorage.getItem("yk_axis_mode");
  if (!isStandalonePage && savedMode === "meridian") {
    layoutMode = "meridian";
    document.body.classList.add("mode-meridian");
    if (modeBtn) modeBtn.textContent = "轴式 : 子午线";
  }

  if (audioBtn) {
    audioBtn.addEventListener("click", async () => {
      const active = await SoundField.toggle();
      audioBtn.textContent = active ? "声场 : 开" : "声场 : 关";
      audioBtn.classList.toggle("active", active);
      if (audioVol) audioVol.classList.toggle("show", active);
    });
  }

  if (audioVol) {
    audioVol.addEventListener("input", () => SoundField.setVolume(audioVol.value));
  }

  /* Universal Proximate Mechanical Latch Foley on ALL Clickable Controls */
  document.addEventListener("click", (e) => {
    const target = e.target.closest("button, a, summary, .z-stratum.interactive, .m-node, [data-clickable]");
    if (!target || target.id === "audio-btn") return;
    const isClosing = target.classList.contains("release-btn") || target.id === "brand-origin-link";
    SoundField.latchClick(!isClosing);
  });

  document.addEventListener("pointerdown", (e) => {
    if (e.target.closest("input[type='range']")) SoundField.latchClick(true);
  }, { passive: true });

  wireBenchmarkControls(document);

  /* Chamber Z-Depth State */
  const stratumEls = zChamberEl ? Array.from(zChamberEl.querySelectorAll(".z-stratum")) : [];
  const tickEls = Array.from(document.querySelectorAll(".d-tick"));
  const strataCount = stratumEls.length;

  let camZ = 0.0;
  let targetCamZ = 0.0;
  let snapTimer = null;
  let lastActiveTick = 0;
  let manifestTimer = null;
  let targetManifestOpen = isStandalonePage ? 1.0 : 0.0;
  let manifestOpenVal = targetManifestOpen;
  let pageScrollRatio = 0.0;

  function openManifest(idx, pushUrl = true) {
    if (!overlayEl || !sheetEl) return;
    const tpl = document.getElementById(`tpl-stratum-${idx}`);
    if (!tpl) return;
    if (manifestTimer) clearTimeout(manifestTimer);

    const wasOpen = activeManifestIdx !== null;
    activeManifestIdx = idx;
    targetCamZ = idx;
    targetManifestOpen = 1.0;
    document.body.classList.add("has-manifest");
    SoundField.depthSwell(true);

    const route = tpl.getAttribute("data-route") || "/";
    if (pushUrl && window.location.pathname !== route) {
      try { window.history.pushState({ stratumIdx: idx }, "", route); } catch (_) {}
    }

    const mount = () => {
      overlayEl.classList.add("visible");
      sheetEl.classList.remove("exiting", "entering");
      sheetEl.innerHTML = tpl.innerHTML;
      const isWide = tpl.getAttribute("data-wide") === "true";
      sheetEl.classList.toggle("wide", isWide);
      wireManifestButtons(sheetEl);
      wireBenchmarkControls(sheetEl);
      overlayEl.scrollTo({ top: 0, behavior: "instant" });
      void sheetEl.offsetWidth;
      sheetEl.classList.add("entering");
    };

    if (wasOpen) {
      sheetEl.classList.remove("entering");
      sheetEl.classList.add("exiting");
      manifestTimer = setTimeout(mount, 180);
    } else {
      mount();
    }
  }

  function closeManifest(pushHome = true) {
    if (activeManifestIdx === null || !overlayEl || !sheetEl) return;
    if (manifestTimer) clearTimeout(manifestTimer);

    activeManifestIdx = null;
    targetManifestOpen = 0.0;
    document.body.classList.remove("has-manifest");
    SoundField.depthSwell(false);

    if (pushHome && window.location.pathname !== "/") {
      try { window.history.pushState(null, "", "/"); } catch (_) {}
    }

    sheetEl.classList.remove("entering");
    sheetEl.classList.add("exiting");
    manifestTimer = setTimeout(() => {
      overlayEl.classList.remove("visible");
      sheetEl.classList.remove("exiting", "wide");
      sheetEl.innerHTML = "";
    }, 220);
  }

  function wireManifestButtons(container) {
    container.querySelectorAll("[data-close-manifest]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        closeManifest(true);
      });
    });
    container.querySelectorAll("[data-jump-stratum]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        const nextIdx = Number(btn.getAttribute("data-jump-stratum"));
        if (!Number.isNaN(nextIdx)) openManifest(nextIdx, true);
      });
    });
  }

  if (!isStandalonePage) {
    /* Home Z-Chamber & Meridian Event Wiring */
    stratumEls.forEach((el, idx) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        const focalIdx = Math.round(camZ);
        if (idx !== focalIdx) {
          targetCamZ = idx;
        } else {
          openManifest(idx, true);
        }
      });
    });

    if (meridianEl) {
      meridianEl.querySelectorAll(".m-node").forEach((node, idx) => {
        node.addEventListener("click", (e) => {
          e.preventDefault();
          openManifest(idx, true);
        });
      });

      if ("IntersectionObserver" in window) {
        const io = new IntersectionObserver((entries) => {
          entries.forEach((ent) => ent.target.classList.toggle("in-band", ent.isIntersecting));
        }, { rootMargin: "-18% 0px -18% 0px", threshold: 0.2 });
        meridianEl.querySelectorAll(".m-node").forEach((el) => io.observe(el));
      }
    }

    tickEls.forEach((tick, idx) => {
      tick.addEventListener("mouseenter", () => {
        if (previewEl) {
          previewEl.textContent = tick.getAttribute("data-short") || "";
          previewEl.classList.add("show");
        }
      });
      tick.addEventListener("mouseleave", () => {
        if (previewEl) previewEl.classList.remove("show");
      });
      tick.addEventListener("click", (e) => {
        e.preventDefault();
        if (activeManifestIdx !== null) {
          openManifest(idx, true);
        } else if (layoutMode === "z") {
          targetCamZ = idx;
        } else if (meridianEl) {
          const nodes = meridianEl.querySelectorAll(".m-node");
          if (nodes[idx]) nodes[idx].scrollIntoView({ behavior: "smooth", block: "center" });
        }
      });
    });

    if (modeBtn) {
      modeBtn.addEventListener("click", () => {
        if (activeManifestIdx !== null) closeManifest(true);
        layoutMode = layoutMode === "z" ? "meridian" : "z";
        sessionStorage.setItem("yk_axis_mode", layoutMode);
        document.body.classList.toggle("mode-meridian", layoutMode === "meridian");
        modeBtn.textContent = layoutMode === "z" ? "轴式 : Z-深潜" : "轴式 : 子午线";
        window.scrollTo({ top: 0, behavior: "instant" });
      });
    }

    if (brandStamp) {
      brandStamp.addEventListener("click", (e) => {
        e.preventDefault();
        if (activeManifestIdx !== null) closeManifest(true);
        targetCamZ = 0.0;
        if (layoutMode === "meridian") window.scrollTo({ top: 0, behavior: "smooth" });
      });
    }

    if (overlayEl) {
      overlayEl.addEventListener("click", (e) => {
        if (e.target === overlayEl && activeManifestIdx !== null) {
          SoundField.latchClick(false);
          closeManifest(true);
        }
      });
    }

    window.addEventListener("popstate", (e) => {
      if (e.state && typeof e.state.stratumIdx === "number") {
        openManifest(e.state.stratumIdx, false);
      } else if (activeManifestIdx !== null) {
        closeManifest(false);
      }
    });

    window.addEventListener("wheel", (e) => {
      if (layoutMode !== "z" || activeManifestIdx !== null || strataCount === 0) return;
      const maxIdx = strataCount - 1;
      const base = Math.round(targetCamZ);
      targetCamZ = Math.max(0, Math.min(maxIdx, targetCamZ + e.deltaY * 0.0072));

      if (snapTimer) clearTimeout(snapTimer);
      const dir = e.deltaY > 0 ? 1 : -1;
      snapTimer = setTimeout(() => {
        const diff = targetCamZ - base;
        if (dir > 0 && diff > 0.18) targetCamZ = Math.min(maxIdx, Math.ceil(targetCamZ));
        else if (dir < 0 && diff < -0.18) targetCamZ = Math.max(0, Math.floor(targetCamZ));
        else targetCamZ = Math.round(targetCamZ);
      }, 170);
    }, { passive: true });

    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && activeManifestIdx !== null) {
        SoundField.latchClick(false);
        closeManifest(true);
        return;
      }
      if (layoutMode === "z" && activeManifestIdx === null && strataCount > 0) {
        const maxIdx = strataCount - 1;
        if (e.key === "ArrowDown" || e.key === "PageDown") {
          e.preventDefault();
          targetCamZ = Math.min(maxIdx, Math.round(targetCamZ) + 1);
          SoundField.latchClick(true, false, 0.55);
        } else if (e.key === "ArrowUp" || e.key === "PageUp") {
          e.preventDefault();
          targetCamZ = Math.max(0, Math.round(targetCamZ) - 1);
          SoundField.latchClick(false, false, 0.55);
        } else if (e.key === "Enter") {
          e.preventDefault();
          SoundField.latchClick(true);
          openManifest(Math.round(camZ), true);
        }
      }
    });

    let touchStartY = 0;
    window.addEventListener("touchstart", (e) => {
      if (e.touches.length) touchStartY = e.touches[0].clientY;
    }, { passive: true });
    window.addEventListener("touchend", (e) => {
      if (layoutMode !== "z" || activeManifestIdx !== null || !e.changedTouches.length || strataCount === 0) return;
      const dy = touchStartY - e.changedTouches[0].clientY;
      if (Math.abs(dy) > 42) {
        const maxIdx = strataCount - 1;
        targetCamZ = Math.max(0, Math.min(maxIdx, Math.round(targetCamZ) + (dy > 0 ? 1 : -1)));
      }
    }, { passive: true });
  }

  window.addEventListener("scroll", () => {
    const maxS = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    pageScrollRatio = window.scrollY / maxS;
  }, { passive: true });

  /* ================= WEBGL SCP-3001 RED LIGHT RENDERER ================= */
  const canvas = document.getElementById("void-canvas");
  if (!canvas) return;
  const rootStyle = document.documentElement.style;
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
  let originPos = { x: 0.50, y: isStandalonePage ? 0.80 : 0.66 };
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

  const prefersReducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!gl) return;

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

      col += venousGel * (gelBleed * (0.28 + 0.24 * pwr + 0.35 * u_pain));
      col += arterial * (retinalScatter * 0.72 * pwr * (0.8 + 0.4 * s));
      col += pureRed * (rubyCapsule * 1.28 * pwr);
      col += pureRed * (pupilWhisper * 0.16 * pow(pwr, 2.0) * s);
      col += hotDie * (dieCore * 1.35 * pow(pwr, 1.35));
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

    camZ += (targetCamZ - camZ) * (1.0 - Math.exp(-dt * 6.2));
    manifestOpenVal += (targetManifestOpen - manifestOpenVal) * (1.0 - Math.exp(-dt * 3.5));

    if (!isStandalonePage && strataCount > 0) {
      const nearestIdx = Math.round(camZ);
      if (nearestIdx !== lastActiveTick) {
        if (layoutMode === "z" && activeManifestIdx === null) {
          SoundField.latchClick(nearestIdx > lastActiveTick, false, 0.42);
        }
        lastActiveTick = nearestIdx;
        tickEls.forEach((b, i) => b.classList.toggle("active", i === nearestIdx));
      }

      if (whisperEl) whisperEl.style.opacity = camZ < 0.35 ? "1" : "0";

      if (layoutMode === "z") {
        for (let i = 0; i < stratumEls.length; i++) {
          const el = stratumEls[i];
          const dz = i - camZ;
          if (dz < -0.78 || dz > 2.35) {
            el.style.opacity = "0";
            el.classList.remove("interactive", "focal");
            continue;
          }

          let op = 0.0;
          let sc = 1.0;
          let yOff = 0.0;

          if (dz >= 0) {
            sc = 1.0 / (1.0 + dz * 0.34);
            yOff = dz * 112.0;
            op = Math.exp(-dz * 2.15);
            if (dz > 0.45) op *= 0.65;
          } else {
            sc = 1.0 + (-dz) * 0.28;
            yOff = dz * 145.0;
            op = Math.max(0, 1.0 + dz * 1.45);
          }

          el.style.opacity = op.toFixed(3);
          el.style.transform = `translate3d(-50%, calc(-50% + ${yOff.toFixed(1)}px), 0) scale(${sc.toFixed(3)})`;
          el.classList.toggle("focal", Math.abs(dz) < 0.38);
          el.classList.toggle("interactive", dz > -0.35 && dz < 1.35);
        }
      }
    }

    const depthRatio = (!isStandalonePage && layoutMode === "z" && strataCount > 1)
      ? (camZ / (strataCount - 1))
      : pageScrollRatio;

    pointer.x += (pointer.tx - pointer.x) * (1.0 - Math.exp(-dt * 7.0));
    pointer.y += (pointer.ty - pointer.y) * (1.0 - Math.exp(-dt * 7.0));

    const aspect = canvas.width / Math.max(1, canvas.height);
    const zDepth = 1.0 + depthRatio * 1.85 + manifestOpenVal * 2.25;
    const invZ = 1.0 / zDepth;

    const driftX = Math.sin(sec * 0.29) * 0.007 * invZ;
    const driftY = Math.cos(sec * 0.23 + 1.1) * 0.006 * invZ;

    const baseY = (!isStandalonePage && layoutMode === "z") ? 0.66 : 0.60;
    const targetOx = 0.50 + driftX;
    const targetOy = baseY + depthRatio * 0.08 + manifestOpenVal * 0.14 + driftY;

    originPos.x += (targetOx - originPos.x) * (1.0 - Math.exp(-dt * 4.0));
    originPos.y += (targetOy - originPos.y) * (1.0 - Math.exp(-dt * 4.0));

    auraLag.x += (originPos.x - auraLag.x) * (1.0 - Math.exp(-dt * 1.4));
    auraLag.y += (originPos.y - auraLag.y) * (1.0 - Math.exp(-dt * 1.4));

    const dx = (pointer.x - originPos.x) * aspect;
    const dy = pointer.y - originPos.y;
    const distToRed = Math.hypot(dx, dy);

    const proximity = Math.max(0, 1.0 - distToRed / (0.18 * Math.max(0.45, invZ)));
    const pressingLight = isPressed && distToRed < 0.25 && !isStandalonePage && activeManifestIdx === null;
    const targetPain = Math.min(1.0, proximity * proximity * 1.15 + (pressingLight ? 0.78 : 0.0));
    contactPain += (targetPain - contactPain) * (1.0 - Math.exp(-dt * 5.0));

    if (contactPain > 0.38 && waveRadius > 0.75) waveRadius = 0.0;
    if (waveRadius < 1.5) waveRadius += dt * 0.38;

    if (!prefersReducedMotion && contactPain > 0.45) {
      const intensity = (contactPain - 0.45) * 2.4;
      const jx = ((Math.sin(sec * 97.3) + Math.cos(sec * 61.7)) * 0.55 * intensity).toFixed(2);
      const op = (1.0 - Math.max(0, Math.sin(sec * 43.0)) * 0.09 * intensity).toFixed(3);
      rootStyle.setProperty("--hume-jitter-x", `${jx}px`);
      rootStyle.setProperty("--hume-static-op", op);
    } else {
      rootStyle.setProperty("--hume-jitter-x", "0px");
      rootStyle.setProperty("--hume-static-op", "1");
    }

    const freqHz = 0.23 + contactPain * 0.82;
    pulsePhase += dt * freqHz;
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

    const ledPower = 0.15 + 0.85 * env;

    SoundField.syncPhysics(now, ledPower, invZ, contactPain, depthRatio, manifestOpenVal);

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
