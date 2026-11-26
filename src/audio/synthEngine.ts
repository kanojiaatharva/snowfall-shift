/**
 * 100% Web Audio API procedural sound synthesizer for Snowfall Shift — Lofi Softened Pass.
 * Zero audio files. Autoplay-safe lazy initialization on first user interaction.
 * Features gentle master lowpass, procedural snow-muffled ConvolverNode reverb,
 * warm slightly detuned dual oscillators, softened attacks, optional faint vinyl crackle
 * under the ambient pad, and a DynamicsCompressorNode to guarantee zero clipping.
 */

import { AUDIO_TUNING } from '../config/tuning';
import { ART_AUDIO } from '../config/art';

export class SynthAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterLowpass: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private sfxBus: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;

  // Continuous engine hum (warm detuned low sawtooth -> lowpass -> gain)
  private engineOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  // Continuous plow scrape (looping soft pink noise -> bandpass -> gain)
  private scrapeSource: AudioBufferSourceNode | null = null;
  private scrapeFilter: BiquadFilterNode | null = null;
  private scrapeGain: GainNode | null = null;

  // Optional quiet lofi ambient pad + very faint warm vinyl crackle (ducked under SFX)
  private padOsc1: OscillatorNode | null = null;
  private padOsc2: OscillatorNode | null = null;
  private padGain: GainNode | null = null;
  private vinylSource: AudioBufferSourceNode | null = null;
  private vinylGain: GainNode | null = null;

  private volume: number = AUDIO_TUNING.defaultMasterVolume;
  private muted = false;
  private ambientEnabled = true;
  private activeShiftAudio = false;
  private lastCoinTickAt = 0;
  private duckTimeout: number | null = null;

  public unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
        this.setupGraph(this.ctx);
      } catch {
        return;
      }
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  /** Generates a soft snow-muffled stereo impulse response for warm lofi space */
  private createProceduralImpulse(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let prev = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, decay);
        const white = Math.random() * 2 - 1;
        // One-pole lowpass smooths the reverb tail so it feels muffled like falling snow
        prev = prev * 0.72 + white * 0.28;
        data[i] = prev * env;
      }
    }
    return impulse;
  }

  private setupGraph(ctx: AudioContext): void {
    const now = ctx.currentTime;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-15, now);
    compressor.knee.setValueAtTime(20, now);
    compressor.ratio.setValueAtTime(5, now);
    compressor.attack.setValueAtTime(0.008, now);
    compressor.release.setValueAtTime(0.18, now);
    compressor.connect(ctx.destination);
    this.compressor = compressor;

    // Gentle lofi master low-pass to round off any harsh high frequencies
    const masterLowpass = ctx.createBiquadFilter();
    masterLowpass.type = 'lowpass';
    masterLowpass.frequency.setValueAtTime(ART_AUDIO.masterLowpassHz, now);
    masterLowpass.Q.setValueAtTime(0.55, now);
    masterLowpass.connect(compressor);
    this.masterLowpass = masterLowpass;

    const master = ctx.createGain();
    master.gain.setValueAtTime(this.muted ? 0 : this.volume, now);
    master.connect(masterLowpass);
    this.masterGain = master;

    // Procedural short lofi reverb send
    const reverb = ctx.createConvolver();
    reverb.buffer = this.createProceduralImpulse(
      ctx,
      ART_AUDIO.reverbSeconds,
      ART_AUDIO.reverbDecay,
    );
    const reverbSend = ctx.createGain();
    reverbSend.gain.setValueAtTime(ART_AUDIO.reverbWetGain, now);
    reverbSend.connect(reverb);
    reverb.connect(master);
    this.reverbNode = reverb;
    this.reverbSend = reverbSend;

    // SFX bus feeds dry master + subtle warm reverb send
    const sfxBus = ctx.createGain();
    sfxBus.gain.setValueAtTime(1.0, now);
    sfxBus.connect(master);
    sfxBus.connect(reverbSend);
    this.sfxBus = sfxBus;

    // 1. Engine hum: warm rounded sawtooth + soft lowpass
    const engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.setValueAtTime(AUDIO_TUNING.engineBaseFreqHz, now);

    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.setValueAtTime(AUDIO_TUNING.engineBaseCutoffHz * 0.9, now);
    engineFilter.Q.setValueAtTime(1.1, now);

    const engineGain = ctx.createGain();
    engineGain.gain.setValueAtTime(0, now);

    engineOsc.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start(now);

    this.engineOsc = engineOsc;
    this.engineFilter = engineFilter;
    this.engineGain = engineGain;

    // 2. Plow scrape: soft snow-brush pink noise + mellow bandpass
    const noiseLen = ctx.sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < noiseLen; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.065 * white) / 1.065;
      data[i] = last * 2.9;
    }

    const scrapeSource = ctx.createBufferSource();
    scrapeSource.buffer = noiseBuffer;
    scrapeSource.loop = true;

    const scrapeFilter = ctx.createBiquadFilter();
    scrapeFilter.type = 'bandpass';
    scrapeFilter.frequency.setValueAtTime(AUDIO_TUNING.scrapeFilterFreqHz * 0.85, now);
    scrapeFilter.Q.setValueAtTime(0.7, now);

    const scrapeGain = ctx.createGain();
    scrapeGain.gain.setValueAtTime(0, now);

    scrapeSource.connect(scrapeFilter);
    scrapeFilter.connect(scrapeGain);
    scrapeGain.connect(master);
    scrapeSource.start(now);

    this.scrapeSource = scrapeSource;
    this.scrapeFilter = scrapeFilter;
    this.scrapeGain = scrapeGain;

    // 3. Quiet lofi ambient pad (slightly detuned warm fifth) + subtle vinyl crackle
    const padOsc1 = ctx.createOscillator();
    padOsc1.type = 'sine';
    padOsc1.frequency.setValueAtTime(174.61, now); // F3
    padOsc1.detune.setValueAtTime(-ART_AUDIO.detuneCents, now);

    const padOsc2 = ctx.createOscillator();
    padOsc2.type = 'triangle';
    padOsc2.frequency.setValueAtTime(261.63, now); // C4
    padOsc2.detune.setValueAtTime(ART_AUDIO.detuneCents, now);

    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.setValueAtTime(340, now);

    const padGain = ctx.createGain();
    padGain.gain.setValueAtTime(0, now);

    padOsc1.connect(padFilter);
    padOsc2.connect(padFilter);
    padFilter.connect(padGain);
    padGain.connect(master);

    padOsc1.start(now);
    padOsc2.start(now);

    this.padOsc1 = padOsc1;
    this.padOsc2 = padOsc2;
    this.padGain = padGain;

    // Faint warm vinyl crackle buffer (sparse tiny soft clicks, lowpassed)
    const crackleLen = ctx.sampleRate * 3;
    const crackleBuf = ctx.createBuffer(1, crackleLen, ctx.sampleRate);
    const cData = crackleBuf.getChannelData(0);
    for (let i = 0; i < crackleLen; i++) {
      const r = Math.random();
      cData[i] = r > 0.9985 ? (Math.random() * 2 - 1) * 0.45 : (Math.random() * 2 - 1) * 0.015;
    }
    const vinylSource = ctx.createBufferSource();
    vinylSource.buffer = crackleBuf;
    vinylSource.loop = true;

    const vinylFilter = ctx.createBiquadFilter();
    vinylFilter.type = 'bandpass';
    vinylFilter.frequency.setValueAtTime(1400, now);
    vinylFilter.Q.setValueAtTime(0.8, now);

    const vinylGain = ctx.createGain();
    vinylGain.gain.setValueAtTime(0, now);

    vinylSource.connect(vinylFilter);
    vinylFilter.connect(vinylGain);
    vinylGain.connect(master);
    vinylSource.start(now);

    this.vinylSource = vinylSource;
    this.vinylGain = vinylGain;
  }

  public setSettings(volume: number, muted: boolean, ambientEnabled: boolean): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.muted = muted;
    this.ambientEnabled = ambientEnabled;

    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, now, 0.05);

    const playAmbient = this.activeShiftAudio && this.ambientEnabled && !this.muted;
    this.padGain?.gain.setTargetAtTime(playAmbient ? AUDIO_TUNING.ambientPadGain : 0, now, 0.28);
    this.vinylGain?.gain.setTargetAtTime(playAmbient ? ART_AUDIO.vinylCrackleGain : 0, now, 0.28);
  }

  public setActiveGameplay(active: boolean): void {
    this.activeShiftAudio = active;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    if (!active) {
      this.engineGain?.gain.setTargetAtTime(0, now, 0.08);
      this.scrapeGain?.gain.setTargetAtTime(0, now, 0.06);
      this.padGain?.gain.setTargetAtTime(0, now, 0.16);
      this.vinylGain?.gain.setTargetAtTime(0, now, 0.16);
    } else if (this.ambientEnabled && !this.muted) {
      this.padGain?.gain.setTargetAtTime(AUDIO_TUNING.ambientPadGain, now, 0.4);
      this.vinylGain?.gain.setTargetAtTime(ART_AUDIO.vinylCrackleGain, now, 0.4);
    }
  }

  public updateContinuous(
    speedRatio: number,
    isBoosting: boolean,
    cellsClearedRecently: number,
  ): void {
    if (!this.ctx || !this.activeShiftAudio || this.muted) return;
    const now = this.ctx.currentTime;

    const clampedSpeed = Math.max(0, Math.min(1.5, speedRatio));
    const targetFreq =
      AUDIO_TUNING.engineBaseFreqHz +
      (AUDIO_TUNING.engineMaxFreqHz - AUDIO_TUNING.engineBaseFreqHz) *
        Math.min(1, clampedSpeed * 0.8) +
      (isBoosting ? 14 : 0);
    const targetCutoff =
      AUDIO_TUNING.engineBaseCutoffHz * 0.88 +
      (AUDIO_TUNING.engineMaxCutoffHz * 0.78 - AUDIO_TUNING.engineBaseCutoffHz * 0.88) *
        Math.min(1, clampedSpeed) +
      (isBoosting ? 120 : 0);
    const targetEngineGain =
      AUDIO_TUNING.engineMaxGain * 0.85 * (0.3 + 0.7 * Math.min(1, clampedSpeed));

    this.engineOsc?.frequency.setTargetAtTime(targetFreq, now, 0.1);
    this.engineFilter?.frequency.setTargetAtTime(targetCutoff, now, 0.1);
    this.engineGain?.gain.setTargetAtTime(targetEngineGain, now, 0.1);

    const scrapeRatio = Math.min(1, cellsClearedRecently / 4.5);
    const targetScrapeGain = scrapeRatio * AUDIO_TUNING.scrapeMaxGain * 0.88;
    const targetScrapeFreq = AUDIO_TUNING.scrapeFilterFreqHz * 0.82 + scrapeRatio * 340;
    this.scrapeGain?.gain.setTargetAtTime(targetScrapeGain, now, 0.06);
    this.scrapeFilter?.frequency.setTargetAtTime(targetScrapeFreq, now, 0.08);
  }

  private duckAmbient(durationMs = 500): void {
    if (!this.ctx || !this.padGain || !this.activeShiftAudio || !this.ambientEnabled) return;
    const now = this.ctx.currentTime;
    this.padGain.gain.setTargetAtTime(AUDIO_TUNING.ambientDuckGain, now, 0.05);
    this.vinylGain?.gain.setTargetAtTime(ART_AUDIO.vinylCrackleGain * 0.35, now, 0.05);
    if (this.duckTimeout !== null) {
      window.clearTimeout(this.duckTimeout);
    }
    this.duckTimeout = window.setTimeout(() => {
      if (this.ctx && this.padGain && this.activeShiftAudio && this.ambientEnabled) {
        this.padGain.gain.setTargetAtTime(AUDIO_TUNING.ambientPadGain, this.ctx.currentTime, 0.35);
        this.vinylGain?.gain.setTargetAtTime(
          ART_AUDIO.vinylCrackleGain,
          this.ctx.currentTime,
          0.35,
        );
      }
      this.duckTimeout = null;
    }, durationMs);
  }

  /** Warm rounded marimba-like coin tick with soft attack */
  public playCoinTick(comboTier: number): void {
    if (!this.ctx || !this.sfxBus || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastCoinTickAt < 0.065) return;
    this.lastCoinTickAt = now;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const pitchBoost = 1 + (Math.max(1, comboTier) - 1) * 0.06;
    const jitter = 0.985 + Math.random() * 0.03;
    osc.frequency.setValueAtTime(AUDIO_TUNING.coinTickBaseHz * 0.82 * pitchBoost * jitter, now);
    osc.detune.setValueAtTime((Math.random() - 0.5) * ART_AUDIO.detuneCents * 2, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.075, now + ART_AUDIO.softAttackSec * 0.7);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  /** Warm slightly detuned ascending pentatonic chime per combo tier (x1..x5) */
  public playComboChime(tier: number): void {
    if (!this.ctx || !this.sfxBus || this.muted) return;
    const now = this.ctx.currentTime;
    const idx = Math.max(0, Math.min(AUDIO_TUNING.comboPentatonicHz.length - 1, tier - 1));
    const freq = AUDIO_TUNING.comboPentatonicHz[idx];

    this.duckAmbient(600);

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, now);
    osc1.detune.setValueAtTime(-ART_AUDIO.detuneCents, now);
    osc2.frequency.setValueAtTime(freq * 1.5, now);
    osc2.detune.setValueAtTime(ART_AUDIO.detuneCents, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.12, now + ART_AUDIO.softAttackSec);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(this.sfxBus);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.46);
    osc2.stop(now + 0.46);
  }

  /** Cushioned pillowy bump thud */
  public playBumpThud(strength = 0.6): void {
    if (!this.ctx || !this.sfxBus || this.muted) return;
    const now = this.ctx.currentTime;
    const amp = 0.1 + Math.min(1, strength) * 0.12;

    this.duckAmbient(420);

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(AUDIO_TUNING.bumpBaseHz * 0.92, now);
    osc.frequency.exponentialRampToValueAtTime(44, now + 0.16);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(amp, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  /** Warm lofi Fender-Rhodes-like arpeggio on upgrade purchase */
  public playUpgradeArpeggio(): void {
    this.unlock();
    if (!this.ctx || !this.sfxBus || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [440.0, 523.25, 659.25, 783.99]; // warm Am7/C6 lofi voicing

    notes.forEach((freq, i) => {
      if (!this.ctx || !this.sfxBus) return;
      const start = now + i * 0.075;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      osc.detune.setValueAtTime((i % 2 === 0 ? -1 : 1) * ART_AUDIO.detuneCents, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + ART_AUDIO.softAttackSec);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);

      osc.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(start);
      osc.stop(start + 0.45);
    });
  }

  /** Gentle music-box winter cadence at shift end */
  public playShiftEndJingle(stars: number): void {
    if (!this.ctx || !this.sfxBus || this.muted) return;
    const now = this.ctx.currentTime;
    const notes =
      stars >= 2
        ? [440.0, 523.25, 659.25, 783.99, 987.77]
        : [392.0, 440.0, 523.25, 659.25];

    notes.forEach((freq, i) => {
      if (!this.ctx || !this.sfxBus) return;
      const start = now + i * 0.13;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      osc.detune.setValueAtTime((i % 2 === 0 ? -1 : 1) * ART_AUDIO.detuneCents, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.12, start + ART_AUDIO.softAttackSec * 1.2);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.65);

      osc.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(start);
      osc.stop(start + 0.68);
    });
  }

  public dispose(): void {
    if (this.duckTimeout !== null) {
      window.clearTimeout(this.duckTimeout);
      this.duckTimeout = null;
    }
    try {
      this.engineOsc?.stop();
      this.scrapeSource?.stop();
      this.padOsc1?.stop();
      this.padOsc2?.stop();
      this.vinylSource?.stop();
    } catch {
      // already stopped
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

export const synthAudio = new SynthAudioEngine();
