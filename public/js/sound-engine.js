/**
 * Royal Wood Chess - Web Audio API Wooden Sound Synthesizer
 * Generates tactile wooden chess tap, capture thud, castling double-tap,
 * antique brass check chime, promotion flourish, and soft clock ticks.
 * Supports master volume (0..1) and mute toggle via Web Audio GainNode.
 */
(function (root) {
  'use strict';

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.enabled = true;
      this.volume = 0.75; // 0.0 to 1.0
    }

    setVolume(value) {
      const clamped = Math.max(0, Math.min(1, Number(value)));
      this.volume = Number.isFinite(clamped) ? clamped : 0.75;
      if (this.volume > 0 && !this.enabled) {
        this.enabled = true;
      }
      this._syncMasterGain();
    }

    setEnabled(flag) {
      this.enabled = Boolean(flag);
      this._syncMasterGain();
    }

    _syncMasterGain() {
      if (!this.ctx || !this.masterGain) return;
      const target = this.enabled ? this.volume : 0;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.01);
    }

    _ensureContext() {
      if (!this.enabled || this.volume <= 0) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(this.volume, this.ctx.currentTime);
        this.masterGain.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this._syncMasterGain();
      return this.ctx;
    }

    _woodTap(ctx, startTime, freq = 185, gainLevel = 0.42, sharpness = 1400) {
      const out = this.masterGain || ctx.destination;

      // Resonant wooden body thump
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, startTime);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.42, startTime + 0.065);

      oscGain.gain.setValueAtTime(0.001, startTime);
      oscGain.gain.linearRampToValueAtTime(gainLevel, startTime + 0.004);
      oscGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.08);

      osc.connect(oscGain);
      oscGain.connect(out);
      osc.start(startTime);
      osc.stop(startTime + 0.09);

      // Crisp woody click transient (bandpass-filtered noise)
      const bufferSize = Math.floor(ctx.sampleRate * 0.035);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.22));
      }

      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(sharpness, startTime);
      filter.Q.setValueAtTime(2.2, startTime);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(gainLevel * 0.75, startTime);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.035);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(out);
      noise.start(startTime);
    }

    playMove() {
      const ctx = this._ensureContext();
      if (!ctx) return;
      this._woodTap(ctx, ctx.currentTime, 195, 0.36, 1550);
    }

    playCapture() {
      const ctx = this._ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      this._woodTap(ctx, now, 135, 0.55, 1100);
      this._woodTap(ctx, now + 0.025, 290, 0.24, 2100);
    }

    playCastle() {
      const ctx = this._ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      this._woodTap(ctx, now, 185, 0.38, 1500);
      this._woodTap(ctx, now + 0.11, 215, 0.34, 1750);
    }

    playCheck() {
      const ctx = this._ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const out = this.masterGain || ctx.destination;
      this._woodTap(ctx, now, 170, 0.4, 1500);

      // Subtle antique brass alert chime
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, now + 0.02);
      osc.frequency.exponentialRampToValueAtTime(587.33, now + 0.24);
      gain.gain.setValueAtTime(0.001, now + 0.02);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.035);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

      osc.connect(gain);
      gain.connect(out);
      osc.start(now + 0.02);
      osc.stop(now + 0.34);
    }

    playPromote() {
      const ctx = this._ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const out = this.masterGain || ctx.destination;
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        const t = now + idx * 0.065;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.14, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
        osc.connect(gain);
        gain.connect(out);
        osc.start(t);
        osc.stop(t + 0.28);
      });
    }

    playGameOver() {
      const ctx = this._ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const out = this.masterGain || ctx.destination;
      const chord = [293.66, 369.99, 440.0, 587.33];
      chord.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        const t = now + idx * 0.08;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.12, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.75);
        osc.connect(gain);
        gain.connect(out);
        osc.start(t);
        osc.stop(t + 0.8);
      });
    }

    playTick() {
      const ctx = this._ensureContext();
      if (!ctx) return;
      this._woodTap(ctx, ctx.currentTime, 820, 0.08, 3200);
    }
  }

  root.SoundEngine = SoundEngine;
})(typeof window !== 'undefined' ? window : globalThis);
