import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { Pause, Volume2, VolumeX, Flame } from 'lucide-react';
import { SHIFT_TUNING } from '../config/tuning';
import { ART_UI } from '../config/art';
import { MAPS } from '../config/maps';
import { useGameStore } from '../state/gameStore';
import { synthAudio } from '../audio/synthEngine';
import type { InputHub } from '../game/input';
import type { ScreenPopupItem } from '../game/scene/GameScene';
import { prefersReducedMotion } from '../game/scene/isSoftwareGl';

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
}

const TouchJoystick: React.FC<{ inputHub: InputHub }> = ({ inputHub }) => {
  const baseRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const activePointerId = useRef<number | null>(null);
  const maxRadius = 38;

  const updateStick = (clientX: number, clientY: number) => {
    if (!baseRef.current || !knobRef.current) return;
    const rect = baseRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    knobRef.current.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    inputHub.setJoystick(true, dx / maxRadius, dy / maxRadius);
  };

  const resetStick = () => {
    activePointerId.current = null;
    if (knobRef.current) {
      knobRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }
    inputHub.setJoystick(false, 0, 0);
  };

  return (
    <div className="pointer-events-auto flex items-end gap-4 md:hidden">
      <div
        ref={baseRef}
        role="application"
        aria-label="Touch steering joystick"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          activePointerId.current = e.pointerId;
          synthAudio.unlock();
          updateStick(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (activePointerId.current === e.pointerId) {
            updateStick(e.clientX, e.clientY);
          }
        }}
        onPointerUp={(e) => {
          if (activePointerId.current === e.pointerId) resetStick();
        }}
        onPointerCancel={resetStick}
        className="lofi-glass relative flex h-28 w-28 items-center justify-center rounded-full"
      >
        <div
          ref={knobRef}
          className="h-12 w-12 rounded-full bg-[#e8b96a] shadow-md ring-2 ring-[#23283b]"
        />
      </div>

      <button
        type="button"
        aria-label="Hold to boost"
        onPointerDown={() => {
          synthAudio.unlock();
          inputHub.setTouchBoost(true);
        }}
        onPointerUp={() => inputHub.setTouchBoost(false)}
        onPointerLeave={() => inputHub.setTouchBoost(false)}
        onPointerCancel={() => inputHub.setTouchBoost(false)}
        className="flex h-16 w-16 items-center justify-center rounded-full bg-[#e8b96a]/92 text-[#23283b] shadow-lg active:scale-95"
      >
        <Flame className="h-7 w-7" />
      </button>
    </div>
  );
};

export const GameHUD: React.FC<{
  inputHub: InputHub;
  popups: ScreenPopupItem[];
}> = ({ inputHub, popups }) => {
  const hud = useGameStore((s) => s.hud);
  const bankCoins = useGameStore((s) => s.coins);
  const audio = useGameStore((s) => s.audio);
  const pauseShift = useGameStore((s) => s.pauseShift);
  const toggleMute = useGameStore((s) => s.toggleMute);

  const comboCardRef = useRef<HTMLDivElement>(null);
  const prevTierRef = useRef<number>(1);

  // Soft, slow eased pulse on combo tier climb (no elastic snapping)
  useEffect(() => {
    if (hud.comboTier > prevTierRef.current && comboCardRef.current && !prefersReducedMotion()) {
      gsap.fromTo(
        comboCardRef.current,
        { scale: 1.09 },
        { scale: 1, duration: ART_UI.gsapDuration, ease: 'power2.out' },
      );
    }
    prevTierRef.current = hud.comboTier;
  }, [hud.comboTier]);

  const map = MAPS[hud.mapId];
  const graceFraction =
    hud.graceMax > 0 ? Math.max(0, Math.min(1, hud.graceRemaining / hud.graceMax)) : 0;
  const ringRadius = 25;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - graceFraction);

  const boostPct =
    hud.boostMax > 0 ? Math.max(0, Math.min(100, (hud.boostFuel / hud.boostMax) * 100)) : 0;
  const clearPct = Math.max(0, Math.min(100, hud.clearPercent));
  const lowTime = hud.timeRemaining <= 15 && hud.timeRemaining > 0;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-5 sm:p-7">
      {/* Floating "+N" coin numbers projected softly above the plow blade */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        {popups.map((p) => {
          const opacity = Math.max(0, 1 - Math.pow(p.progress, 1.9));
          const scale = 0.92 + Math.min(0.22, p.tier * 0.045);
          return (
            <div
              key={p.id}
              style={{
                transform: `translate3d(${Math.round(p.x)}px, ${Math.round(p.y)}px, 0) translate(-50%, -50%) scale(${scale})`,
                opacity,
              }}
              className="font-mono-num hud-text-shadow absolute top-0 left-0 font-semibold text-[#ffd9a0]"
            >
              +{p.amount}
            </div>
          );
        })}
      </div>

      {/* TOP PERIMETER BAR */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-Left: Coins & Real Snow Clear Progress */}
        <div className="lofi-glass rounded-3xl px-5 py-3.5 text-[#f3f1ec]">
          <div className="flex items-baseline gap-4">
            <div>
              <div className="text-[11px] font-medium tracking-wider text-[#c7cdd9] uppercase">
                Shift Coins
              </div>
              <div
                data-testid="hud-coins"
                className="font-mono-num text-2xl leading-tight font-semibold text-[#ffd9a0]"
              >
                {Math.round(hud.shiftCoins)}
              </div>
            </div>
            <div className="border-l border-[#eef0f5]/15 pl-4">
              <div className="text-[11px] font-medium tracking-wider text-[#c7cdd9] uppercase">
                Cleared
              </div>
              <div
                data-testid="hud-clear-percent"
                className="font-mono-num text-2xl leading-tight font-semibold text-[#f3f1ec]"
              >
                {Math.round(clearPct)}%
              </div>
            </div>
          </div>

          {/* Clear progress bar with 1 / 2 / 3 star threshold ticks (single warm amber accent) */}
          <div className="relative mt-2.5 h-2 w-44 overflow-hidden rounded-full bg-[#191e30]/75">
            <div
              style={{ transform: `scaleX(${clearPct / 100})`, transformOrigin: 'left center' }}
              className="h-full w-full rounded-full bg-[#e8b96a] transition-transform duration-300"
            />
            <span
              style={{ left: `${SHIFT_TUNING.starThresholds.one}%` }}
              className="absolute top-0 bottom-0 w-0.5 bg-[#f3f1ec]/55"
            />
            <span
              style={{ left: `${SHIFT_TUNING.starThresholds.two}%` }}
              className="absolute top-0 bottom-0 w-0.5 bg-[#f3f1ec]/55"
            />
            <span
              style={{ left: `${SHIFT_TUNING.starThresholds.three}%` }}
              className="absolute top-0 bottom-0 w-0.5 bg-[#f3f1ec]/80"
            />
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] text-[#a4acbe]">
            <span>Bank {bankCoins}</span>
            <span className="font-mono-num">
              {hud.clearedCells}/{hud.totalClearableCells}
            </span>
          </div>
        </div>

        {/* Top-Center: Shift Timer & Neighborhood */}
        <div className="lofi-glass rounded-3xl px-6 py-3 text-center text-[#f3f1ec]">
          <div className="text-[11px] font-medium tracking-wider text-[#c7cdd9] uppercase">
            {map.name}
          </div>
          <div
            data-testid="hud-timer"
            className={`font-mono-num text-2xl leading-tight font-semibold sm:text-3xl ${
              lowTime ? 'text-[#ffd9a0]' : 'text-[#f3f1ec]'
            }`}
          >
            {formatClock(hud.timeRemaining)}
          </div>
        </div>

        {/* Top-Right: Compact Rounded Utility Controls */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            tabIndex={-1}
            aria-label={audio.muted ? 'Unmute audio' : 'Mute audio'}
            onClick={(e) => {
              e.currentTarget.blur();
              synthAudio.unlock();
              toggleMute();
            }}
            className="lofi-glass pointer-events-auto flex h-11 w-11 items-center justify-center rounded-2xl text-[#f3f1ec] transition-colors duration-300 hover:bg-[#313954]/80"
          >
            {audio.muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Pause shift"
            onClick={(e) => {
              e.currentTarget.blur();
              pauseShift();
            }}
            className="lofi-glass pointer-events-auto flex h-11 w-11 items-center justify-center rounded-2xl text-[#f3f1ec] transition-colors duration-300 hover:bg-[#313954]/80"
          >
            <Pause className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* BOTTOM PERIMETER BAR */}
      <div className="flex items-end justify-between gap-4">
        {/* Bottom-Left: Boost Gauge + Mobile Touch Joystick */}
        <div className="flex flex-col gap-3">
          <TouchJoystick inputHub={inputHub} />

          <div className="lofi-glass rounded-3xl px-5 py-3 text-[#f3f1ec]">
            <div className="flex items-center justify-between gap-4 text-[11px] font-medium tracking-wider text-[#c7cdd9] uppercase">
              <span>Boost · Shift</span>
              <span className="font-mono-num text-[#f3f1ec]">{Math.round(boostPct)}%</span>
            </div>
            <div className="mt-2 h-2 w-36 overflow-hidden rounded-full bg-[#191e30]/75">
              <div
                style={{ transform: `scaleX(${boostPct / 100})`, transformOrigin: 'left center' }}
                className={`h-full w-full rounded-full transition-colors duration-300 ${
                  hud.isBoosting ? 'bg-[#ffd9a0]' : 'bg-[#e8b96a]'
                }`}
              />
            </div>
          </div>
        </div>

        {/* Bottom-Right: Combo Multiplier & Visible Grace-Timer Ring */}
        <div
          ref={comboCardRef}
          data-testid="hud-combo"
          className="lofi-glass flex items-center gap-4 rounded-3xl px-5 py-3.5 text-[#f3f1ec]"
        >
          <div className="relative flex h-16 w-16 items-center justify-center">
            <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90">
              <circle
                cx="32"
                cy="32"
                r={ringRadius}
                fill="none"
                stroke="rgba(238, 240, 245, 0.16)"
                strokeWidth="4.5"
              />
              <circle
                cx="32"
                cy="32"
                r={ringRadius}
                fill="none"
                stroke={hud.comboTier >= 3 ? '#ffd9a0' : '#e8b96a'}
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
              />
            </svg>
            <span className="font-mono-num absolute text-xl font-semibold text-[#f3f1ec]">
              x{hud.comboTier}
            </span>
          </div>

          <div className="pr-1">
            <div className="text-[11px] font-medium tracking-wider text-[#c7cdd9] uppercase">
              Combo Chain
            </div>
            <div className="font-mono-num text-lg font-semibold text-[#ffd9a0]">
              {hud.chainCount} cells
            </div>
            <div className="font-mono-num text-xs text-[#a4acbe]">
              {hud.graceRemaining > 0
                ? `${hud.graceRemaining.toFixed(1)}s grace`
                : 'Sweep snow to chain'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
