/**
 * Hybrid Audio Engine: Google AI Studio (Lyria 4) Soundtrack & Nature Ambience + Procedural Web Audio!
 * - Loads and seamlessly loops the Google AI Studio Lyria 4 MP3 tracks (`assets/audio/soundtrack.mp3`
 *   & `assets/audio/ambient.mp3`), unlocked synchronously inside the user's first tap/click for
 *   100% iOS Safari & Android Chrome compatibility.
 * - Layers live procedural Web Audio bicycle & countryside physics on top: gleaming brass bell,
 *   rainwater puddle splashes, dirt/grass tire whisper, speed-reactive breeze, vintage freewheel
 *   coasting clicks, daytime meadowlark birdsong, and nighttime rhythmic summer crickets!
 * - Automatically falls back to a warm procedural Dmaj9/Bm7/Gmaj9/A6sus4 fingerpicked soundtrack
 *   if the external MP3 files are unavailable.
 */
(function (global) {
  'use strict';

  const NS = (global.Sunflowers = global.Sunflowers || {});

  class BikeAudio {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.started = false;
      this.musicVolume = 0.65;
      this.ambienceVolume = 0.75;

      this.noiseBuf = null;
      this.noiseGain = null;
      this.noiseFilter = null;
      this.windGain = null;
      this.windFilter = null;

      // Pre-create HTML5 Audio elements for Google AI Studio Lyria 4 tracks so play() succeeds
      // synchronously inside mobile iOS/Android tap gestures!
      this.musicEl = this._createLoopTrack('assets/audio/soundtrack.mp3', () => {
        this.hasExternalMusic = false;
      });
      this.ambientEl = this._createLoopTrack('assets/audio/ambient.mp3', () => {
        this.hasExternalAmbient = false;
      });
      this.hasExternalMusic = Boolean(this.musicEl);
      this.hasExternalAmbient = Boolean(this.ambientEl);
      this.fadeIn = 0.0;

      // Procedural fallback soundtrack & nature timers
      this.padGain = null;
      this.clickAccum = 0;
      this.birdTimer = 4.0;
      this.cricketTimer = 0.6;
      this.noteTimer = 0.9;
      this.chordIdx = 0;
      this.noteStep = 0;
    }

    _createLoopTrack(src, onFail) {
      try {
        const el = new Audio();
        el.src = src;
        el.loop = true;
        el.preload = 'auto';
        el.volume = 0;
        el.setAttribute('playsinline', '');
        el.addEventListener('error', () => onFail && onFail(), { once: true });
        return el;
      } catch (_) {
        return null;
      }
    }

    init() {
      // Unlock HTML5 Audio synchronously on the user gesture (essential on iOS Safari & mobile Chrome!)
      this._unlockExternalTracks();

      if (this.started) {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }

      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return;

      try {
        const ctx = new AudioCtx();
        this.ctx = ctx;
        this.started = true;
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});

        // Shared 2-second procedural pink noise buffer for wind, tires & puddle splashes
        const len = ctx.sampleRate * 2;
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + white * 0.029;
          b1 = 0.985 * b1 + white * 0.032;
          b2 = 0.950 * b2 + white * 0.048;
          data[i] = (b0 + b1 + b2 + white * 0.08) * 0.45;
        }
        this.noiseBuf = buf;

        // 1. Dirt / grass tire rolling whisper
        const tireSrc = ctx.createBufferSource();
        tireSrc.buffer = buf;
        tireSrc.loop = true;
        const tireFilter = ctx.createBiquadFilter();
        tireFilter.type = 'bandpass';
        tireFilter.frequency.value = 520;
        tireFilter.Q.value = 0.85;
        const tireGain = ctx.createGain();
        tireGain.gain.value = 0.0;
        tireSrc.connect(tireFilter).connect(tireGain).connect(ctx.destination);
        tireSrc.start();
        this.noiseFilter = tireFilter;
        this.noiseGain = tireGain;

        // 2. Speed-reactive warm meadow breeze
        const windSrc = ctx.createBufferSource();
        windSrc.buffer = buf;
        windSrc.loop = true;
        const windFilter = ctx.createBiquadFilter();
        windFilter.type = 'lowpass';
        windFilter.frequency.value = 340;
        windFilter.Q.value = 0.6;
        const windGain = ctx.createGain();
        windGain.gain.value = 0.0;
        windSrc.connect(windFilter).connect(windGain).connect(ctx.destination);
        windSrc.start();
        this.windFilter = windFilter;
        this.windGain = windGain;

        // 3. Warm strings/pad fallback (muted automatically whenever Lyria 4 soundtrack plays)
        const padFilter = ctx.createBiquadFilter();
        padFilter.type = 'lowpass';
        padFilter.frequency.value = 520;
        const padGain = ctx.createGain();
        padGain.gain.value = 0.0;
        padFilter.connect(padGain).connect(ctx.destination);
        for (const f of [146.83, 220.0, 293.66, 369.99]) {
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.value = f;
          const g = ctx.createGain();
          g.gain.value = 0.16;
          osc.connect(g).connect(padFilter);
          osc.start();
        }
        this.padGain = padGain;
      } catch (_) {}
    }

    _unlockExternalTracks() {
      if (this.musicEl && this.hasExternalMusic) {
        this.musicEl.muted = this.muted;
        if (!this.muted && this.musicEl.paused) {
          this.musicEl.play().catch(() => {});
        }
      }
      if (this.ambientEl && this.hasExternalAmbient) {
        this.ambientEl.muted = this.muted;
        if (!this.muted && this.ambientEl.paused) {
          this.ambientEl.play().catch(() => {});
        }
      }
    }

    _syncVolumes() {
      const f = this.fadeIn;
      if (this.musicEl && this.hasExternalMusic) {
        this.musicEl.muted = this.muted;
        this.musicEl.volume = this.muted ? 0 : Math.min(1, this.musicVolume * 0.56 * f);
      }
      if (this.ambientEl && this.hasExternalAmbient) {
        this.ambientEl.muted = this.muted;
        this.ambientEl.volume = this.muted ? 0 : Math.min(1, this.ambienceVolume * 0.48 * f);
      }
    }

    setVolumes(musicVol, ambVol) {
      this.musicVolume = musicVol;
      this.ambienceVolume = ambVol;
      this._syncVolumes();
    }

    setMuted(m) {
      this.muted = m;
      if (!m) this._unlockExternalTracks();
      this._syncVolumes();
      if (this.ctx && this.noiseGain && this.windGain && m) {
        const now = this.ctx.currentTime;
        this.noiseGain.gain.setTargetAtTime(0, now, 0.05);
        this.windGain.gain.setTargetAtTime(0, now, 0.05);
        if (this.padGain) this.padGain.gain.setTargetAtTime(0, now, 0.08);
      }
    }

    ringBell() {
      this.init();
      if (!this.ctx || this.muted) return;
      const strike = (delaySec, amp) => {
        const t0 = this.ctx.currentTime + delaySec;
        const freqs = [1880, 1889, 5140, 8920];
        const gains = [0.10 * amp, 0.085 * amp, 0.035 * amp, 0.014 * amp];
        const decays = [1.35, 1.25, 0.42, 0.16];
        for (let i = 0; i < freqs.length; i++) {
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freqs[i], t0);
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.exponentialRampToValueAtTime(gains[i], t0 + 0.003);
          g.gain.exponentialRampToValueAtTime(0.00008, t0 + decays[i]);
          osc.connect(g).connect(this.ctx.destination);
          osc.start(t0);
          osc.stop(t0 + decays[i] + 0.02);
        }
      };
      strike(0.0, 1.0);
      strike(0.115, 0.85);
    }

    // Serene resonant harmonic shimmer when gliding through a Glowing Triangular Portal!
    playPortalWhoosh(destWorld) {
      this.init();
      if (!this.ctx || this.muted) return;
      const t0 = this.ctx.currentTime;
      const chord =
        destWorld === 2
          ? [293.66, 440.0, 554.37, 659.25, 880.0]   // Alien World: shimmering Lydian-crystalline glow
          : destWorld === 1
            ? [261.63, 392.0, 493.88, 587.33, 783.99] // Lavender Field: dreamy velvet Cmaj9 bloom
            : destWorld === 3
              ? [246.94, 369.99, 440.0, 554.37, 739.99] // Crimson Poppies: warm resonant Bm9 sunset
              : destWorld === 4
                ? [329.63, 415.30, 493.88, 659.25, 830.61] // Dutch Tulips: bright pastel E major spring
                : destWorld === 5
                  ? [293.66, 440.0, 587.33, 739.99, 987.77] // Dandelion Meadow: airy pearlescent open 5th
                  : destWorld === 6
                    ? [329.63, 493.88, 659.25, 783.99, 1174.66] // Snowy Alpine: crystalline winter Em9 celesta
                    : [293.66, 369.99, 440.0, 587.33, 739.99]; // Sunflowers: warm radiant D major sunrise
      chord.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = i % 2 === 0 ? 'sine' : 'triangle';
        const st = t0 + i * 0.045;
        osc.frequency.setValueAtTime(freq * 0.96, st);
        osc.frequency.exponentialRampToValueAtTime(freq, st + 0.35);
        g.gain.setValueAtTime(0.0001, st);
        g.gain.linearRampToValueAtTime(0.032 * this.ambienceVolume, st + 0.14);
        g.gain.exponentialRampToValueAtTime(0.00008, st + 1.85);
        osc.connect(g).connect(this.ctx.destination);
        osc.start(st);
        osc.stop(st + 1.9);
      });
    }

    playPuddleSplash(speed) {
      if (!this.ctx || !this.noiseBuf || this.muted) return;
      const t0 = this.ctx.currentTime;
      const amp = Math.min(1.0, Math.max(0.25, speed / 7.0)) * this.ambienceVolume;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(1400, t0);
      filt.frequency.exponentialRampToValueAtTime(480, t0 + 0.36);
      filt.Q.value = 1.1;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.11 * amp, t0 + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);
      src.connect(filt).connect(g).connect(this.ctx.destination);
      src.start(t0, Math.random() * 1.2, 0.45);
    }

    _playPastoralNote(nightAmt) {
      if (!this.ctx || this.muted || this.musicVolume <= 0.01) return;
      const chords = [
        [293.66, 369.99, 440.0, 554.37, 659.25], // Dmaj9
        [246.94, 293.66, 369.99, 440.0, 587.33], // Bm7
        [196.00, 293.66, 369.99, 440.0, 493.88], // Gmaj9
        [220.00, 293.66, 329.63, 440.0, 587.33], // A6sus4
      ];
      const pattern = [0, 2, 1, 3, 2, 4, 3, 1];
      const chord = chords[this.chordIdx % chords.length];
      const freq = chord[pattern[this.noteStep % pattern.length]] * (nightAmt > 0.5 ? 0.5 : 1.0);

      this.noteStep++;
      if (this.noteStep % 8 === 0) this.chordIdx = (this.chordIdx + 1) % chords.length;

      const t0 = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const filt = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();

      osc.type = 'triangle';
      osc2.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      osc2.frequency.setValueAtTime(freq * 2.0, t0);

      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(nightAmt > 0.5 ? 950 : 1450, t0);
      filt.frequency.exponentialRampToValueAtTime(420, t0 + 1.8);

      const g2 = this.ctx.createGain();
      g2.gain.value = 0.22;

      const peak = 0.036 * this.musicVolume;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + 0.014);
      g.gain.exponentialRampToValueAtTime(0.00008, t0 + 2.3);

      osc.connect(filt);
      osc2.connect(g2).connect(filt);
      filt.connect(g).connect(this.ctx.destination);

      osc.start(t0);
      osc2.start(t0);
      osc.stop(t0 + 2.4);
      osc2.stop(t0 + 2.4);
    }

    _playDistantBirdsong() {
      if (!this.ctx || this.muted || this.ambienceVolume <= 0.01) return;
      const t0 = this.ctx.currentTime;
      const base = 2400 + Math.random() * 750;
      const notes = [
        [0.0, 0.14, base, base * 1.18],
        [0.19, 0.22, base * 1.12, base * 0.88],
      ];
      for (const [off, dur, fStart, fEnd] of notes) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(fStart, t0 + off);
        osc.frequency.exponentialRampToValueAtTime(fEnd, t0 + off + dur);
        g.gain.setValueAtTime(0.0001, t0 + off);
        g.gain.linearRampToValueAtTime(0.009 * this.ambienceVolume, t0 + off + 0.025);
        g.gain.exponentialRampToValueAtTime(0.00008, t0 + off + dur);
        osc.connect(g).connect(this.ctx.destination);
        osc.start(t0 + off);
        osc.stop(t0 + off + dur + 0.02);
      }
    }

    _playNightCricket(nightAmt) {
      if (!this.ctx || this.muted || this.ambienceVolume <= 0.01) return;
      const t0 = this.ctx.currentTime;
      const baseFreq = 4150 + Math.random() * 260;
      const pulses = 3 + Math.floor(Math.random() * 2);
      for (let i = 0; i < pulses; i++) {
        const pt = t0 + i * 0.055;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(baseFreq, pt);
        g.gain.setValueAtTime(0.0001, pt);
        g.gain.linearRampToValueAtTime(0.008 * nightAmt * this.ambienceVolume, pt + 0.008);
        g.gain.exponentialRampToValueAtTime(0.00008, pt + 0.038);
        osc.connect(g).connect(this.ctx.destination);
        osc.start(pt);
        osc.stop(pt + 0.045);
      }
    }

    _playFreewheelClick() {
      if (!this.ctx || this.muted) return;
      const t0 = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(3400 + Math.random() * 450, t0);
      osc.frequency.exponentialRampToValueAtTime(1100, t0 + 0.009);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.015 * this.ambienceVolume, t0 + 0.0012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.011);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.014);
    }

    update(dt, speed, isPedaling, offPath, nightAmt) {
      if (!this.started) return;

      // Gentle 1.5s fade-in for Lyria 4 soundtrack & meadow ambience
      if (!this.muted && this.fadeIn < 1.0) {
        this.fadeIn = Math.min(1.0, this.fadeIn + dt * 0.65);
        this._syncVolumes();
      }

      if (!this.ctx) return;
      const now = this.ctx.currentTime;

      if (this.muted) {
        this.noiseGain.gain.setTargetAtTime(0, now, 0.06);
        this.windGain.gain.setTargetAtTime(0, now, 0.06);
        if (this.padGain) this.padGain.gain.setTargetAtTime(0, now, 0.08);
        return;
      }

      const absSpd = Math.abs(speed);
      const spdNorm = Math.min(1.0, absSpd / 9.5);
      const amb = this.ambienceVolume;

      const tireTarget = Math.pow(spdNorm, 1.15) * (offPath ? 0.072 : 0.045) * amb;
      const tireFreq = offPath ? 420 + spdNorm * 450 : 600 + spdNorm * 650;
      this.noiseGain.gain.setTargetAtTime(tireTarget, now, 0.08);
      this.noiseFilter.frequency.setTargetAtTime(tireFreq, now, 0.1);

      const windTarget = (0.010 + Math.pow(spdNorm, 1.7) * 0.052) * amb;
      this.windGain.gain.setTargetAtTime(windTarget, now, 0.12);
      this.windFilter.frequency.setTargetAtTime(220 + spdNorm * 560, now, 0.12);

      // Only run procedural fallback soundtrack if external Lyria 4 MP3 isn't actively playing
      const externalMusicPlaying =
        this.hasExternalMusic && this.musicEl && !this.musicEl.paused && !this.musicEl.ended;
      if (!externalMusicPlaying) {
        if (this.padGain) {
          this.padGain.gain.setTargetAtTime(0.020 * this.musicVolume, now, 0.5);
        }
        this.noteTimer -= dt;
        if (this.noteTimer <= 0) {
          this._playPastoralNote(nightAmt);
          this.noteTimer = 0.72 + Math.random() * 0.35;
        }
      } else if (this.padGain) {
        this.padGain.gain.setTargetAtTime(0, now, 0.25);
      }

      // Vintage freewheel clicks when coasting
      if (!isPedaling && speed > 1.1) {
        const clicksPerSec = Math.min(28.0, speed * 3.4);
        this.clickAccum += dt * clicksPerSec;
        if (this.clickAccum >= 1.0) {
          this.clickAccum -= Math.floor(this.clickAccum);
          this._playFreewheelClick();
        }
      } else {
        this.clickAccum = 0;
      }

      // Subtle dynamic day/night accents layered over the meadow ambient recording
      if (nightAmt < 0.50) {
        this.birdTimer -= dt;
        if (this.birdTimer <= 0) {
          this._playDistantBirdsong();
          this.birdTimer = 8.0 + Math.random() * 10.0;
        }
      }
      if (nightAmt > 0.25) {
        this.cricketTimer -= dt;
        if (this.cricketTimer <= 0) {
          this._playNightCricket(nightAmt);
          this.cricketTimer = 0.70 + Math.random() * 1.45;
        }
      }
    }
  }

  NS.BikeAudio = BikeAudio;
})(window);
