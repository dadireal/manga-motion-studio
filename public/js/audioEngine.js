/**
 * Cinema Web Audio Architecture v4 — Psychoacoustic Mastering & Spatial Foley Engine
 * Built from our installed audio skills + ear-verified studio recordings:
 *  - 100% real ear-auditioned MP3/OGG recordings (ZERO oscillators/synthetic noise!)
 *  - Load-time Active-Frame Gated RMS Auto-Normalization (consistent perceived loudness across all clips)
 *  - Per-Environment Cinema Distance EQ (HPF + Warmth Shelf + Presence Dip + Distance LPF)
 *  - Seamless Equal-Power Quarter-Sine Crossfades (no loudness dip, no clicks)
 *  - 3 Pre-Built Procedural Shared-Space Convolvers (tight_room / open_air / stadium_bowl)
 *  - Panel-Synced Stereo Panning (RTL spatial imaging) + RTL paper-turn sweep
 *  - Atomic transitionToPanel() with cueEpoch cancellation (zero setTimeout race glitches)
 *  - Mobile Safari / iOS gesture unlock + prewarmPanelSfx() zero-latency decoding
 *  - Scroll-scrub anti-spam (220ms inter-SFX cooldown) & max-2 Foley voice concurrency cap
 *  - Broadcast Master Chain (28Hz HPF -> 8.5kHz -2dB Silk Shelf -> Glue Comp -> Soft Warmth Clipper -> -1.5dB Limiter)
 */

const AMBIENCE_SPECS = {
  silence: null,
  indoor_quiet: {
    file: 'amb_indoor_quiet.mp3',
    loopStart: 0.5,
    loopEnd: 11.5,
    hpf: 95,
    lowShelfFreq: 200,
    lowShelfDb: 0.5,
    dipFreq: 2800,
    dipDb: -2.0,
    lpf: 2600,
    gain: 0.15,
    zone: 'tight_room',
    fadeIn: 1.2,
    fadeOut: 1.1,
  },
  tv_studio: {
    file: 'amb_indoor_quiet.mp3',
    loopStart: 0.5,
    loopEnd: 11.5,
    hpf: 135,
    lowShelfFreq: 240,
    lowShelfDb: 0,
    dipFreq: 3000,
    dipDb: -3.0,
    lpf: 2200,
    gain: 0.11,
    zone: 'tight_room',
    fadeIn: 1.0,
    fadeOut: 1.0,
  },
  stadium_distant: {
    file: 'amb_stadium_distant.mp3',
    loopStart: 1.0,
    loopEnd: 13.5,
    hpf: 130,
    lowShelfFreq: 180,
    lowShelfDb: 2.0,
    dipFreq: 2800,
    dipDb: -4.5,
    lpf: 2100,
    gain: 0.21,
    zone: 'stadium_bowl',
    fadeIn: 1.4,
    fadeOut: 1.2,
  },
  stadium_loud: {
    file: 'amb_stadium_distant.mp3',
    loopStart: 1.0,
    loopEnd: 13.5,
    hpf: 95,
    lowShelfFreq: 160,
    lowShelfDb: 3.0,
    dipFreq: 3000,
    dipDb: -2.5,
    lpf: 3100,
    gain: 0.42,
    zone: 'stadium_bowl',
    fadeIn: 0.85,
    fadeOut: 1.3,
  },
  snow_wind: {
    file: 'amb_snow_wind.mp3',
    loopStart: 1.0,
    loopEnd: 14.0,
    hpf: 90,
    lowShelfFreq: 150,
    lowShelfDb: 1.5,
    dipFreq: 1900,
    dipDb: -5.0,
    lpf: 2400,
    gain: 0.22,
    zone: 'open_air',
    fadeIn: 1.7,
    fadeOut: 1.4,
  },
  outdoor_breeze: {
    file: 'amb_outdoor_breeze.mp3',
    loopStart: 0.4,
    loopEnd: 7.4,
    hpf: 180,
    lowShelfFreq: 240,
    lowShelfDb: 0,
    dipFreq: 3600,
    dipDb: -4.0,
    lpf: 3600,
    gain: 0.14,
    zone: 'open_air',
    fadeIn: 1.6,
    fadeOut: 1.4,
  },
  rain: {
    file: 'amb_rain.mp3',
    loopStart: 0.8,
    loopEnd: 13.5,
    hpf: 120,
    lowShelfFreq: 200,
    lowShelfDb: 1.5,
    dipFreq: 3800,
    dipDb: -5.0,
    lpf: 2400,
    gain: 0.2,
    zone: 'open_air',
    fadeIn: 1.6,
    fadeOut: 1.4,
  },
  fireplace: {
    file: 'amb_fireplace.mp3',
    loopStart: 0.8,
    loopEnd: 22.0,
    hpf: 85,
    lowShelfFreq: 180,
    lowShelfDb: 2.0,
    dipFreq: 3200,
    dipDb: -3.5,
    lpf: 3600,
    gain: 0.22,
    zone: 'tight_room',
    fadeIn: 1.5,
    fadeOut: 1.3,
  },
  night_calm: {
    file: 'amb_night_calm.mp3',
    loopStart: 1.0,
    loopEnd: 38.0,
    hpf: 160,
    lowShelfFreq: 220,
    lowShelfDb: 0,
    dipFreq: 4200,
    dipDb: -5.5,
    lpf: 3400,
    gain: 0.16,
    zone: 'open_air',
    fadeIn: 1.8,
    fadeOut: 1.5,
  },
};

const SFX_SPECS = {
  crowdRoar: { file: 'sfx_crowdRoar.mp3', startOffset: 0.0, gain: 0.56, maxDur: 4.5, fadeIn: 0.16, fadeOut: 1.2, hpf: 85, lpf: 3400, duck: 0.42, interruptible: true },
  applause: { file: 'sfx_applause.mp3', startOffset: 0.15, gain: 0.44, maxDur: 2.8, fadeIn: 0.12, fadeOut: 0.8, hpf: 180, lpf: 3200, interruptible: true },
  ballKick: { file: 'sfx_ballKick.mp3', startOffset: 0.0, gain: 0.62, maxDur: 0.9, fadeIn: 0.006, fadeOut: 0.18, hpf: 55, lpf: 3600, interruptible: false },
  turfSprint: { file: 'sfx_turfSprint.mp3', startOffset: 1.04, rate: 1.38, gain: 0.4, maxDur: 1.8, fadeIn: 0.1, fadeOut: 0.45, hpf: 120, lpf: 2600, interruptible: true },
  snowSteps: { file: 'sfx_snowSteps.mp3', startOffset: 0.0, gain: 0.44, maxDur: 2.4, fadeIn: 0.12, fadeOut: 0.65, hpf: 130, lpf: 2900, interruptible: true },
  pencilWrite: { file: 'sfx_pencilWrite.mp3', startOffset: 0.0, gain: 0.44, maxDur: 1.7, fadeIn: 0.05, fadeOut: 0.35, hpf: 220, lpf: 3400, interruptible: true },
  whistle: { file: 'sfx_whistle.mp3', startOffset: 0.0, gain: 0.34, maxDur: 1.1, fadeIn: 0.01, fadeOut: 0.2, hpf: 300, lpf: 4800, interruptible: false },
  breathBlow: { file: 'sfx_breathBlow.mp3', startOffset: 0.1, rate: 0.88, gain: 0.48, maxDur: 0.98, fadeIn: 0.08, fadeOut: 0.3, hpf: 140, lpf: 3000, interruptible: true },
  doorKnock: { file: 'sfx_doorKnock.mp3', startOffset: 0.0, gain: 0.66, maxDur: 2.0, fadeIn: 0.008, fadeOut: 0.25, hpf: 75, lpf: 3400, duck: 0.35, interruptible: false },
  doorPound: { file: 'sfx_doorPound.mp3', startOffset: 0.0, gain: 0.76, maxDur: 1.2, fadeIn: 0.005, fadeOut: 0.22, hpf: 50, lpf: 2400, duck: 0.2, doubleHitDelay: 0.27, interruptible: false },
  doorOpen: { file: 'sfx_doorOpen.mp3', startOffset: 0.25, gain: 0.6, maxDur: 1.75, fadeIn: 0.03, fadeOut: 0.42, hpf: 90, lpf: 3200, duck: 0.18, interruptible: true },
  twitchFocus: { file: 'sfx_twitchFocus.ogg', startOffset: 0.0, gain: 0.28, maxDur: 0.34, fadeIn: 0.008, fadeOut: 0.12, hpf: 80, lpf: 1800, duck: 0.25, interruptible: false },
  heartThump: { file: 'sfx_heartThump.mp3', startOffset: 0.0, gain: 0.48, maxDur: 2.8, fadeIn: 0.14, fadeOut: 0.75, hpf: 38, lpf: 420, duck: 0.35, interruptible: true },
  dramaticReveal: { file: 'sfx_dramaticReveal.ogg', startOffset: 0.0, gain: 0.64, maxDur: 1.3, fadeIn: 0.008, fadeOut: 0.4, hpf: 36, lpf: 1600, duck: 0.18, interruptible: false },
};

const PAGE_TURN_VARIANTS = [
  { file: 'sfx_pageTurn.mp3', offset: 0.0, dur: 0.65 },
  { file: 'sfx_pageTurn_2.mp3', offset: 0.0, dur: 0.82 },
  { file: 'sfx_pageTurn_2.mp3', offset: 1.24, dur: 0.92 },
];
const PAGE_TURN_FILE = 'sfx_pageTurn.mp3';

const REVERB_ZONES = {
  tight_room: { dur: 0.42, preDelay: 0.01, decay: 3.2, alpha: 0.24, wetGain: 0.17 },
  open_air: { dur: 0.38, preDelay: 0.016, decay: 3.8, alpha: 0.18, wetGain: 0.12 },
  stadium_bowl: { dur: 1.35, preDelay: 0.028, decay: 2.6, alpha: 0.21, wetGain: 0.24 },
};

/**
 * Gated Active-Frame RMS + Peak Ceiling Normalizer (ITU-R BS.1770 inspired)
 * Ensures every decoded recording has consistent perceived loudness with zero clipping.
 */
function computeAutoNormGain(audioBuffer, targetDbfs = -18, maxBoostDb = 11, peakCeilingDb = -1.5) {
  let sumSq = 0;
  let activeCount = 0;
  let peak = 0;
  const gate = 0.0056; // -45 dBFS silence gate
  const step = Math.max(1, Math.floor(audioBuffer.sampleRate / 12000));

  for (let ch = 0; ch < audioBuffer.numberOfChannels; ch++) {
    const data = audioBuffer.getChannelData(ch);
    for (let i = 0; i < data.length; i += step) {
      const a = Math.abs(data[i]);
      if (a > peak) peak = a;
      if (a > gate) {
        sumSq += a * a;
        activeCount++;
      }
    }
  }
  if (!activeCount || peak < 1e-5) return 1.0;

  const activeRms = Math.sqrt(sumSq / activeCount);
  const targetLin = Math.pow(10, targetDbfs / 20);
  const rawGain = targetLin / activeRms;
  const peakSafeGain = Math.pow(10, peakCeilingDb / 20) / peak;
  const maxBoostLin = Math.pow(10, maxBoostDb / 20);
  return Math.max(0.05, Math.min(rawGain, peakSafeGain, maxBoostLin));
}

function makeEqualPowerCurve(fromGain, toGain, steps = 64) {
  const curve = new Float32Array(steps);
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const w = toGain >= fromGain ? Math.sin(t * Math.PI * 0.5) : Math.cos(t * Math.PI * 0.5);
    curve[i] = toGain >= fromGain ? fromGain + (toGain - fromGain) * w : toGain + (fromGain - toGain) * w;
  }
  return curve;
}

function makeSoftClipCurve(samples = 1024) {
  const curve = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    // Linear below 0.72, smooth analog tanh knee above
    curve[i] = Math.abs(x) < 0.72 ? x : Math.sign(x) * (0.72 + 0.28 * Math.tanh((Math.abs(x) - 0.72) / 0.28));
  }
  return curve;
}

export class MangaAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterBusIn = null;
    this.masterGain = null;
    this.foleyBusGain = null;
    this.pageBusGain = null;
    this.ambienceUserGain = null;
    this.ambienceDuckGain = null;
    this.reverbSendIn = null;
    this.reverbReturns = {};
    this.mediaDest = null;

    this.bufferCache = new Map(); // key -> { buffer, normGain }
    this.loadingPromises = new Map();

    this.activeAmbience = null; // { envName, src, fadeGain, lpf, nodes }
    this.activeFoleyVoices = []; // All active Foley voices (capped at maxConcurrentFoleyVoices)
    this.activeInterruptibleSfx = [];
    this.activeZone = 'tight_room';

    this.maxConcurrentFoleyVoices = 2;
    this.minSfxCooldownMs = 220;

    this.currentAmbience = 'silence';
    this.moodOverride = 'paper_only'; // 'paper_only' | 'rain' | 'fireplace' | 'night_calm' | 'outdoor_breeze' | 'story'
    this.isActive = false;
    this.muted = true; // Muted by default per user preference
    this.pageTurnEnabled = true;
    this.hapticsEnabled = true;
    this._pageTurnIdx = 0;

    this.cueEpoch = 0;
    this.lastPageTurnTs = -Infinity;
    this.lastSfxTs = -Infinity;

    this._gestureUnlockBound = false;
    this._audioUnlocked = false;

    this.volumes = {
      master: 0.9,
      sfx: 0.82,
      ambience: 0.55,
    };
  }

  ensureContext() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();

    // === MASTER BUS (Broadcast Cinema Chain) ===
    this.masterBusIn = this.ctx.createGain();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volumes.master;

    const subSonicHPF = this.ctx.createBiquadFilter();
    subSonicHPF.type = 'highpass';
    subSonicHPF.frequency.value = 28;
    subSonicHPF.Q.value = 0.707;

    const cinemaAirShelf = this.ctx.createBiquadFilter();
    cinemaAirShelf.type = 'highshelf';
    cinemaAirShelf.frequency.value = 8500;
    cinemaAirShelf.gain.value = -2.0;

    const glueComp = this.ctx.createDynamicsCompressor();
    glueComp.threshold.value = -18;
    glueComp.knee.value = 20;
    glueComp.ratio.value = 2.2;
    glueComp.attack.value = 0.015;
    glueComp.release.value = 0.24;

    const softClipper = this.ctx.createWaveShaper();
    softClipper.curve = makeSoftClipCurve();
    softClipper.oversample = '2x';

    const truePeakLimiter = this.ctx.createDynamicsCompressor();
    truePeakLimiter.threshold.value = -1.5;
    truePeakLimiter.knee.value = 0;
    truePeakLimiter.ratio.value = 20;
    truePeakLimiter.attack.value = 0.001;
    truePeakLimiter.release.value = 0.07;

    this.masterBusIn.connect(this.masterGain);
    this.masterGain.connect(subSonicHPF);
    subSonicHPF.connect(cinemaAirShelf);
    cinemaAirShelf.connect(glueComp);
    glueComp.connect(softClipper);
    softClipper.connect(truePeakLimiter);
    truePeakLimiter.connect(this.ctx.destination);

    this.mediaDest = this.ctx.createMediaStreamDestination();
    truePeakLimiter.connect(this.mediaDest);

    // === STEM BUSES ===
    this.foleyBusGain = this.ctx.createGain();
    this.foleyBusGain.gain.value = this.volumes.sfx;
    this.foleyBusGain.connect(this.masterBusIn);

    this.pageBusGain = this.ctx.createGain();
    this.pageBusGain.gain.value = this.volumes.sfx * 0.72;
    this.pageBusGain.connect(this.masterBusIn);

    this.ambienceUserGain = this.ctx.createGain();
    this.ambienceUserGain.gain.value = this.volumes.ambience;

    this.ambienceDuckGain = this.ctx.createGain();
    this.ambienceDuckGain.gain.value = 1.0;

    this.ambienceUserGain.connect(this.ambienceDuckGain);
    this.ambienceDuckGain.connect(this.masterBusIn);

    // === 3 PRE-BUILT SHARED-SPACE CONVOLVERS (No buffer swapping = zero clicks!) ===
    this.reverbSendIn = this.ctx.createGain();
    this.reverbSendIn.gain.value = 1.0;

    for (const [zoneName, cfg] of Object.entries(REVERB_ZONES)) {
      const convolver = this.ctx.createConvolver();
      convolver.buffer = this._buildWarmImpulse(cfg.dur, cfg.preDelay, cfg.decay, cfg.alpha);

      const wetHPF = this.ctx.createBiquadFilter();
      wetHPF.type = 'highpass';
      wetHPF.frequency.value = 180;

      const wetLPF = this.ctx.createBiquadFilter();
      wetLPF.type = 'lowpass';
      wetLPF.frequency.value = 2400;

      const returnGain = this.ctx.createGain();
      returnGain.gain.value = zoneName === this.activeZone ? cfg.wetGain : 0.0001;

      this.reverbSendIn.connect(convolver);
      convolver.connect(wetHPF);
      wetHPF.connect(wetLPF);
      wetLPF.connect(returnGain);
      returnGain.connect(this.foleyBusGain);

      this.reverbReturns[zoneName] = { returnGain, targetWet: cfg.wetGain };
    }

    return this.ctx;
  }

  /**
   * Mobile Safari / iOS & Chrome autoplay unlock.
   * Registers one-time passive pointerdown / touchstart / keydown listeners that
   * silently resume AudioContext and trigger a 1-sample silent buffer if suspended.
   */
  unlockOnFirstGesture() {
    if (typeof window === 'undefined' || this._gestureUnlockBound || this._audioUnlocked) return;
    this._gestureUnlockBound = true;

    const events = ['pointerdown', 'touchstart', 'keydown'];
    const cleanup = () => {
      for (const ev of events) {
        window.removeEventListener(ev, onGesture, { capture: true });
      }
      this._gestureUnlockBound = false;
    };

    const onGesture = () => {
      if (this._audioUnlocked) {
        cleanup();
        return;
      }
      try {
        const ctx = this.ensureContext();
        if (!ctx) return;

        const needsResume = ctx.state === 'suspended' || ctx.state === 'interrupted';
        const resumePromise = needsResume ? ctx.resume() : null;

        // Play a 1-sample silent buffer synchronously inside the user gesture stack
        const silentBuf = ctx.createBuffer(1, 1, ctx.sampleRate || 22050);
        const silentSrc = ctx.createBufferSource();
        silentSrc.buffer = silentBuf;
        silentSrc.connect(ctx.destination);
        silentSrc.onended = () => {
          try { silentSrc.disconnect(); } catch {}
        };
        silentSrc.start(0);

        if (resumePromise) {
          resumePromise
            .then(() => {
              if (ctx.state === 'running') {
                this._audioUnlocked = true;
                cleanup();
              }
            })
            .catch(() => {});
        } else if (ctx.state === 'running') {
          this._audioUnlocked = true;
          cleanup();
        }
      } catch {
        // Keep listeners armed for the next gesture if blocked
      }
    };

    for (const ev of events) {
      window.addEventListener(ev, onGesture, { passive: true, capture: true });
    }
  }

  _buildWarmImpulse(durSec, preDelaySec, decayExp, lpfAlpha) {
    const sr = this.ctx.sampleRate;
    const len = Math.max(64, Math.floor(sr * durSec));
    const preSamples = Math.floor(sr * preDelaySec);
    const ir = this.ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      let lp = 0;
      for (let i = preSamples; i < len; i++) {
        const tNorm = (i - preSamples) / Math.max(1, len - preSamples);
        const env = Math.pow(1 - tNorm, decayExp);
        const raw = (Math.random() * 2 - 1) * env;
        lp += lpfAlpha * (raw - lp);
        data[i] = lp * 0.9;
      }
    }
    return ir;
  }

  _setAcousticZone(zoneName) {
    if (!this.ctx || !REVERB_ZONES[zoneName] || this.activeZone === zoneName) return;
    this.activeZone = zoneName;
    const now = this.ctx.currentTime;
    for (const [name, z] of Object.entries(this.reverbReturns)) {
      z.returnGain.gain.setTargetAtTime(name === zoneName ? z.targetWet : 0.0001, now, 0.14);
    }
  }

  getAudioStream() {
    this.ensureContext();
    return this.mediaDest ? this.mediaDest.stream : null;
  }

  async _loadNormalized(filename, targetDbfs = -18, maxBoostDb = 11) {
    if (!filename) return null;
    const key = `${filename}@${targetDbfs}`;
    if (this.bufferCache.has(key)) return this.bufferCache.get(key);
    if (this.loadingPromises.has(key)) return this.loadingPromises.get(key);

    const ctx = this.ensureContext();
    const promise = fetch(`/api/audio/${encodeURIComponent(filename)}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((arr) => ctx.decodeAudioData(arr))
      .then((buffer) => {
        const normGain = computeAutoNormGain(buffer, targetDbfs, maxBoostDb);
        const entry = { buffer, normGain };
        this.bufferCache.set(key, entry);
        this.loadingPromises.delete(key);
        return entry;
      })
      .catch((err) => {
        console.warn('[Audio v4] Failed loading:', filename, err);
        this.loadingPromises.delete(key);
        return null;
      });

    this.loadingPromises.set(key, promise);
    return promise;
  }

  preloadCoreSamples() {
    this.ensureContext();
    this._loadNormalized('sfx_pageTurn.mp3', -24, 6);
    this._loadNormalized('sfx_pageTurn_2.mp3', -24, 6);
    const seenAmb = new Set();
    for (const spec of Object.values(AMBIENCE_SPECS)) {
      if (spec && !seenAmb.has(spec.file)) {
        seenAmb.add(spec.file);
        this._loadNormalized(spec.file, -20, 8);
      }
    }
  }

  /**
   * Decode & cache an upcoming panel's SFX ahead of time for zero-latency triggering.
   */
  prewarmPanelSfx(sfxName) {
    const name = typeof sfxName === 'string' ? sfxName : sfxName?.sfx;
    if (!name || name === 'none') return Promise.resolve(null);
    try {
      if (name === 'pageTurn') {
        return this._loadNormalized(PAGE_TURN_FILE, -24, 6);
      }
      const spec = SFX_SPECS[name];
      if (!spec) return Promise.resolve(null);
      return this._loadNormalized(spec.file, -18, 12);
    } catch {
      return Promise.resolve(null);
    }
  }

  setVolume(channel, value) {
    const v = Math.max(0, Math.min(1, Number(value)));
    this.volumes[channel] = v;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (channel === 'master' && !this.muted) {
      this.masterGain.gain.setTargetAtTime(v, now, 0.04);
    } else if (channel === 'sfx') {
      this.foleyBusGain.gain.setTargetAtTime(v, now, 0.04);
      this.pageBusGain.gain.setTargetAtTime(v * 0.72, now, 0.04);
    } else if (channel === 'ambience') {
      this.ambienceUserGain.gain.setTargetAtTime(v, now, 0.07);
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (!this.ctx) return;
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volumes.master, this.ctx.currentTime, 0.04);
  }

  startSoundscape(initialAmbience = 'silence') {
    this.ensureContext();
    this.isActive = true;
    this.preloadCoreSamples();
    this.setAmbience(initialAmbience);
  }

  stopSoundscape() {
    this.isActive = false;
    this.cueEpoch++;
    this.fadeOutInterruptibleSfx(0.18);
    // Fade out any remaining non-interruptible Foley tails cleanly on stop
    const remaining = this.activeFoleyVoices.slice();
    for (const voice of remaining) {
      this._fadeOutVoice(voice, 0.18);
    }
    this._fadeOutActiveAmbience(0.45, false);
  }

  setMoodOverride(mood = 'paper_only') {
    this.moodOverride = mood || 'paper_only';
    if (!this.isActive) return;
    if (this.moodOverride === 'paper_only' || this.moodOverride === 'silence') {
      this.setAmbience('silence');
    } else if (this.moodOverride !== 'story') {
      this.setAmbience(this.moodOverride);
    }
  }

  triggerHaptic(kind = 'page') {
    if (!this.hapticsEnabled) return;
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    try {
      if (kind === 'impact') navigator.vibrate([16, 26, 28]);
      else if (kind === 'tension') navigator.vibrate([12, 65, 14]);
      else if (kind === 'page') navigator.vibrate(10);
    } catch {}
  }

  /**
   * Atomic panel audio transition:
   * - Respects Reader Mood Override (paper_only / rain / fireplace / night_calm / outdoor_breeze / story)
   * - Plays gentle rotating tactile paper-turn on page changes
   * - Triggers subtle mobile Haptics on big impacts without noisy guessed SFX!
   */
  transitionToPanel({ ambience = 'silence', sfx = 'none', panelX = 0.5, pageTurn = false, haptic = 'none', directed = false } = {}) {
    const mood = this.moodOverride || 'paper_only';
    const effectiveAmb =
      mood === 'paper_only' || mood === 'silence'
        ? 'silence'
        : mood === 'story'
          ? (directed ? ambience : 'silence')
          : mood;

    if (!this.isActive) this.startSoundscape(effectiveAmb);
    this.ensureContext();
    const epoch = ++this.cueEpoch;

    this.fadeOutInterruptibleSfx(0.2);
    this.setAmbience(effectiveAmb);

    let sfxDelay = 0.01;
    if (pageTurn && this.pageTurnEnabled) {
      this._playPageTurn(epoch);
      this.triggerHaptic('page');
      sfxDelay = 0.18;
    }

    if (haptic && haptic !== 'none') {
      this.triggerHaptic(haptic);
    }

    // Only play scene Foley if explicitly in 'story' mode AND the panel is genuinely AI/script-directed!
    if (mood === 'story' && directed && sfx && sfx !== 'none') {
      this.playSfx(sfx, { panelX, delaySec: sfxDelay, epoch });
    }
  }

  _fadeOutActiveAmbience(fadeSec = 1.1, sweepLpfDown = false) {
    if (!this.activeAmbience || !this.ctx) return;
    const prev = this.activeAmbience;
    this.activeAmbience = null;
    try {
      const now = this.ctx.currentTime;
      const startVal = Math.max(0.0001, prev.fadeGain.gain.value);
      prev.fadeGain.gain.cancelScheduledValues(now);
      prev.fadeGain.gain.setValueCurveAtTime(makeEqualPowerCurve(startVal, 0.0001), now, fadeSec);
      if (sweepLpfDown && prev.lpf) {
        prev.lpf.frequency.cancelScheduledValues(now);
        prev.lpf.frequency.setValueAtTime(prev.lpf.frequency.value, now);
        prev.lpf.frequency.exponentialRampToValueAtTime(260, now + fadeSec);
      }
      prev.src.stop(now + fadeSec + 0.06);
      prev.src.onended = () => {
        for (const n of prev.nodes) {
          try { n.disconnect(); } catch {}
        }
      };
    } catch {}
  }

  async setAmbience(envName) {
    const targetEnv = Object.prototype.hasOwnProperty.call(AMBIENCE_SPECS, envName) ? envName : 'silence';
    if (this.currentAmbience === targetEnv && (targetEnv === 'silence' || this.activeAmbience?.envName === targetEnv)) {
      return;
    }
    this.currentAmbience = targetEnv;
    if (!this.isActive || !this.ctx) return;

    const spec = AMBIENCE_SPECS[targetEnv];
    if (!spec) {
      this._setAcousticZone('tight_room');
      this._fadeOutActiveAmbience(1.25, true);
      return;
    }

    this._setAcousticZone(spec.zone);
    const loaded = await this._loadNormalized(spec.file, -20, 8);
    if (!loaded || !this.isActive || this.currentAmbience !== targetEnv) return;

    this._fadeOutActiveAmbience(spec.fadeOut || 1.2, false);

    const { buffer, normGain } = loaded;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const safeStart = Math.min(spec.loopStart || 0.2, Math.max(0, buffer.duration - 1.0));
    const safeEnd = Math.min(spec.loopEnd || buffer.duration - 0.25, buffer.duration - 0.1);
    if (safeEnd - safeStart > 1.2) {
      src.loopStart = safeStart;
      src.loopEnd = safeEnd;
    }

    const fadeGain = this.ctx.createGain();
    const targetGain = Math.max(0.001, normGain * spec.gain);
    fadeGain.gain.setValueCurveAtTime(makeEqualPowerCurve(0.0001, targetGain), now, spec.fadeIn || 1.3);

    // Per-Environment Cinema Distance EQ Chain
    const hpf = this.ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.value = spec.hpf || 90;
    hpf.Q.value = 0.71;

    const lowShelf = this.ctx.createBiquadFilter();
    lowShelf.type = 'lowshelf';
    lowShelf.frequency.value = spec.lowShelfFreq || 180;
    lowShelf.gain.value = spec.lowShelfDb || 0;

    const presenceDip = this.ctx.createBiquadFilter();
    presenceDip.type = 'peaking';
    presenceDip.frequency.value = spec.dipFreq || 2800;
    presenceDip.Q.value = 1.0;
    presenceDip.gain.value = spec.dipDb || -3.0;

    const lpf = this.ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = spec.lpf || 2200;
    lpf.Q.value = 0.68;

    src.connect(fadeGain);
    fadeGain.connect(hpf);
    hpf.connect(lowShelf);
    lowShelf.connect(presenceDip);
    presenceDip.connect(lpf);
    lpf.connect(this.ambienceUserGain);

    src.start(now, safeStart);
    this.activeAmbience = {
      envName: targetEnv,
      src,
      fadeGain,
      lpf,
      nodes: [src, fadeGain, hpf, lowShelf, presenceDip, lpf],
    };
  }

  _fadeOutVoice(voice, fadeSec = 0.075) {
    if (!voice || voice.fadingOut || !this.ctx) return;
    voice.fadingOut = true;

    const fIdx = this.activeFoleyVoices.indexOf(voice);
    if (fIdx >= 0) this.activeFoleyVoices.splice(fIdx, 1);
    const iIdx = this.activeInterruptibleSfx.indexOf(voice);
    if (iIdx >= 0) this.activeInterruptibleSfx.splice(iIdx, 1);

    try {
      const now = this.ctx.currentTime;
      voice.envGain.gain.cancelScheduledValues(now);
      if (voice.startTime > now + 0.005) {
        // Voice has not started playing yet — cancel cleanly with zero output
        voice.envGain.gain.setValueAtTime(0.0001, now);
        voice.src.stop(now);
      } else {
        voice.envGain.gain.setValueAtTime(Math.max(0.0001, voice.envGain.gain.value), now);
        voice.envGain.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
        voice.src.stop(now + fadeSec + 0.04);
      }
    } catch {}
  }

  fadeOutInterruptibleSfx(fadeSec = 0.2) {
    if (!this.ctx || !this.activeInterruptibleSfx.length) return;
    const list = this.activeInterruptibleSfx.slice();
    for (const item of list) {
      this._fadeOutVoice(item, fadeSec);
    }
  }

  _duckAmbienceForHeroHit(duckLevel, holdSec = 0.75) {
    if (!this.ambienceDuckGain || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.ambienceDuckGain.gain.cancelScheduledValues(now);
    this.ambienceDuckGain.gain.setTargetAtTime(duckLevel, now, 0.025);
    this.ambienceDuckGain.gain.setTargetAtTime(1.0, now + holdSec, 0.35);
  }

  async _playPageTurn(epoch) {
    const perfNow = performance.now();
    if (perfNow - this.lastPageTurnTs < 320) return; // Cooldown guard on rapid page skips
    this.lastPageTurnTs = perfNow;

    // Cycle organically through 3 distinct ear-verified real manga paper turn recordings
    this._pageTurnIdx = ((this._pageTurnIdx || 0) + 1) % PAGE_TURN_VARIANTS.length;
    const variant = PAGE_TURN_VARIANTS[this._pageTurnIdx];
    const loaded = await this._loadNormalized(variant.file, -24, 6);
    if (!loaded || epoch !== this.cueEpoch) return;

    const now = this.ctx.currentTime + 0.005;
    const src = this.ctx.createBufferSource();
    src.buffer = loaded.buffer;
    src.playbackRate.value = 0.95 + Math.random() * 0.09;

    const startOffset = Math.min(variant.offset || 0, Math.max(0, loaded.buffer.duration - 0.18));
    const playDur = Math.min(variant.dur || 0.7, Math.max(0.15, loaded.buffer.duration - startOffset));

    const envGain = this.ctx.createGain();
    const g = loaded.normGain * 0.25;
    envGain.gain.setValueAtTime(0.0001, now);
    envGain.gain.linearRampToValueAtTime(g, now + 0.018);
    envGain.gain.setValueAtTime(g, now + Math.max(0.04, playDur - 0.16));
    envGain.gain.exponentialRampToValueAtTime(0.0001, now + playDur);

    const hpf = this.ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.value = 210;

    const notch = this.ctx.createBiquadFilter();
    notch.type = 'peaking';
    notch.frequency.value = 3400;
    notch.Q.value = 1.2;
    notch.gain.value = -4.5;

    const lpf = this.ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 3400;

    // Gentle RTL spatial sweep (+0.22 right -> -0.22 left)
    const panner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.setValueAtTime(0.22, now);
      panner.pan.linearRampToValueAtTime(-0.22, now + Math.min(0.45, playDur));
    }

    src.connect(envGain);
    envGain.connect(hpf);
    hpf.connect(notch);
    notch.connect(lpf);
    if (panner) {
      lpf.connect(panner);
      panner.connect(this.pageBusGain);
    } else {
      lpf.connect(this.pageBusGain);
    }

    src.start(now, startOffset);
    src.stop(now + playDur + 0.04);
    src.onended = () => {
      [src, envGain, hpf, notch, lpf, panner].forEach((n) => {
        if (n) try { n.disconnect(); } catch {}
      });
    };
  }

  _scheduleFoleyVoice(loaded, spec, startDelaySec, panVal, rateMult = 1.0) {
    // Enforce max concurrent Foley voices (smoothly fade oldest if a 3rd arrives)
    while (this.activeFoleyVoices.length >= this.maxConcurrentFoleyVoices) {
      const oldest = this.activeFoleyVoices[0];
      if (!oldest) break;
      this._fadeOutVoice(oldest, 0.075);
    }

    const now = this.ctx.currentTime + startDelaySec;
    const { buffer, normGain } = loaded;
    const startOffset = Math.min(spec.startOffset || 0, Math.max(0, buffer.duration - 0.15));
    const jitter = 0.985 + Math.random() * 0.03;
    const rate = (spec.rate || 1.0) * rateMult * jitter;

    const available = Math.max(0.1, (buffer.duration - startOffset) / rate);
    const effectiveDur = Math.min(available, spec.maxDur || available);
    const fadeIn = Math.min(spec.fadeIn || 0.01, effectiveDur * 0.25);
    const fadeOut = Math.min(spec.fadeOut || 0.22, effectiveDur * 0.45);
    const peakGain = normGain * (spec.gain || 0.55);

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;

    const envGain = this.ctx.createGain();
    envGain.gain.setValueAtTime(0.0001, now);
    envGain.gain.linearRampToValueAtTime(peakGain, now + fadeIn);
    const fadeStart = Math.max(now + fadeIn + 0.015, now + effectiveDur - fadeOut);
    envGain.gain.setValueAtTime(peakGain, fadeStart);
    envGain.gain.exponentialRampToValueAtTime(0.0001, now + effectiveDur);

    const hpf = this.ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.value = spec.hpf || 60;

    const lpf = this.ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = spec.lpf || 3400;

    const panner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.value = Math.max(-0.36, Math.min(0.36, panVal));
    }

    src.connect(envGain);
    envGain.connect(hpf);
    hpf.connect(lpf);

    const outNode = panner || lpf;
    if (panner) lpf.connect(panner);
    outNode.connect(this.foleyBusGain);
    outNode.connect(this.reverbSendIn); // Shared acoustic space!

    src.start(now, startOffset);
    src.stop(now + effectiveDur + 0.05);

    const nodes = [src, envGain, hpf, lpf, panner];
    const voice = {
      src,
      envGain,
      startTime: now,
      interruptible: Boolean(spec.interruptible),
      fadingOut: false,
    };
    this.activeFoleyVoices.push(voice);
    if (voice.interruptible) {
      this.activeInterruptibleSfx.push(voice);
    }

    src.onended = () => {
      const fIdx = this.activeFoleyVoices.indexOf(voice);
      if (fIdx >= 0) this.activeFoleyVoices.splice(fIdx, 1);
      if (voice.interruptible) {
        const iIdx = this.activeInterruptibleSfx.indexOf(voice);
        if (iIdx >= 0) this.activeInterruptibleSfx.splice(iIdx, 1);
      }
      nodes.forEach((n) => {
        if (n) try { n.disconnect(); } catch {}
      });
    };
  }

  async playSfx(type, options = {}) {
    if (!type || type === 'none') return;
    if (type === 'pageTurn') {
      this.ensureContext();
      this._playPageTurn(this.cueEpoch);
      return;
    }

    const spec = SFX_SPECS[type];
    if (!spec) return;

    // Anti-spam cooldown during rapid scroll-scrubbing (220ms min inter-SFX spacing)
    const perfNow = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!options.bypassCooldown && perfNow - this.lastSfxTs < this.minSfxCooldownMs) {
      return;
    }
    this.lastSfxTs = perfNow;

    this.ensureContext();
    if (this.ctx.state !== 'running') {
      await this.ctx.resume().catch(() => {});
    }

    const expectedEpoch = options.epoch ?? this.cueEpoch;
    const loaded = await this._loadNormalized(spec.file, -18, 12);
    if (!loaded || expectedEpoch !== this.cueEpoch) return;

    const panelX = typeof options.panelX === 'number' ? options.panelX : 0.5;
    const panVal = (panelX - 0.5) * 0.72;
    const baseDelay = options.delaySec ?? 0.01;

    // Hero Hit Isolation (60ms pre-carve ambience ducking)
    if (spec.duck) {
      this._duckAmbienceForHeroHit(spec.duck, Math.min(1.2, (spec.maxDur || 1.2) * 0.55));
    }

    const lead = baseDelay + (spec.duck ? 0.06 : 0);
    this._scheduleFoleyVoice(loaded, spec, lead, panVal, 1.0);

    if (spec.doubleHitDelay) {
      this._scheduleFoleyVoice(loaded, { ...spec, gain: spec.gain * 0.92 }, lead + spec.doubleHitDelay, panVal, 0.93);
    }
  }
}
