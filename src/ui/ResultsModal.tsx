import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { Star, Wrench, RotateCcw, Sparkles } from 'lucide-react';
import { ART_UI } from '../config/art';
import { MAPS } from '../config/maps';
import { useGameStore } from '../state/gameStore';
import { prefersReducedMotion } from '../game/scene/isSoftwareGl';

export const ResultsModal: React.FC<{
  onReplay: () => void;
}> = ({ onReplay }) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const starsRef = useRef<HTMLDivElement>(null);
  const result = useGameStore((s) => s.lastResult);
  const totalCoins = useGameStore((s) => s.coins);
  const openShop = useGameStore((s) => s.openShop);
  const returnToTitle = useGameStore((s) => s.returnToTitle);

  useEffect(() => {
    if (!cardRef.current || prefersReducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        cardRef.current,
        { opacity: 0, scale: 0.96, y: 12 },
        { opacity: 1, scale: 1, y: 0, duration: ART_UI.gsapDuration + 0.04, ease: 'power2.out' },
      );
      if (starsRef.current) {
        gsap.fromTo(
          starsRef.current.children,
          { scale: 0.8, opacity: 0 },
          {
            scale: 1,
            opacity: 1,
            duration: 0.42,
            stagger: 0.14,
            ease: 'power2.out',
            delay: 0.18,
          },
        );
      }
    }, cardRef);
    return () => ctx.revert();
  }, [result]);

  if (!result) return null;

  const map = MAPS[result.mapId];
  const unlockedMap = result.newlyUnlockedMapId ? MAPS[result.newlyUnlockedMapId] : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Shift Complete"
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#23273d]/58 p-5"
    >
      <div
        ref={cardRef}
        className="lofi-glass-modal w-full max-w-md rounded-3xl p-8 text-[#f3f1ec]"
      >
        <div className="text-center">
          <div className="text-xs font-medium tracking-wider text-[#c7cdd9] uppercase">
            {map.name}
          </div>
          <h2 className="font-display mt-1 text-3xl font-semibold">Shift Complete</h2>

          {/* Real 1..3 Stars */}
          <div
            ref={starsRef}
            className="mt-5 flex items-center justify-center gap-3.5"
            aria-label={`Earned ${result.stars} out of 3 stars`}
          >
            {[1, 2, 3].map((n) => (
              <Star
                key={n}
                className={`h-11 w-11 ${
                  result.stars >= n
                    ? 'fill-[#e8b96a] text-[#e8b96a]'
                    : 'text-[#4e5570]'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Real Shift Telemetry Tiles */}
        <div className="mt-7 grid grid-cols-3 gap-3">
          <div className="rounded-2xl bg-[#161b2b]/52 p-3.5 text-center">
            <div className="text-[11px] font-medium tracking-wider text-[#a4acbe] uppercase">
              Cleared
            </div>
            <div className="font-mono-num mt-1 text-xl font-semibold text-[#f3f1ec]">
              {Math.round(result.clearPercent)}%
            </div>
            <div className="font-mono-num mt-0.5 text-[11px] text-[#969fb5]">
              {result.clearedCells}/{result.totalClearableCells}
            </div>
          </div>

          <div className="rounded-2xl bg-[#161b2b]/52 p-3.5 text-center">
            <div className="text-[11px] font-medium tracking-wider text-[#a4acbe] uppercase">
              Earned
            </div>
            <div className="font-mono-num mt-1 text-xl font-semibold text-[#ffd9a0]">
              +{result.totalCoinsEarned}
            </div>
            <div className="font-mono-num mt-0.5 text-[11px] text-[#969fb5]">
              Bank {totalCoins}
            </div>
          </div>

          <div className="rounded-2xl bg-[#161b2b]/52 p-3.5 text-center">
            <div className="text-[11px] font-medium tracking-wider text-[#a4acbe] uppercase">
              Best Combo
            </div>
            <div className="font-mono-num mt-1 text-xl font-semibold text-[#f3f1ec]">
              x{result.maxComboTier}
            </div>
            <div className="font-mono-num mt-0.5 text-[11px] text-[#969fb5]">
              +{result.starBonusCoins} bonus
            </div>
          </div>
        </div>

        {unlockedMap && (
          <div className="mt-5 flex items-center gap-3 rounded-2xl bg-[#2c334d]/80 px-4 py-3 text-sm text-[#f3f1ec] ring-1 ring-[#e8b96a]/45">
            <Sparkles className="h-5 w-5 shrink-0 text-[#ffd9a0]" />
            <div>
              <span className="font-semibold text-[#ffd9a0]">New Neighborhood Unlocked:</span>{' '}
              {unlockedMap.name}
            </div>
          </div>
        )}

        {/* Primary CTA: Visit Upgrade Garage -> Next Shift */}
        <div className="mt-7 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={openShop}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#e8b96a] px-5 py-3.5 text-sm font-semibold text-[#23283b] transition-colors duration-300 hover:bg-[#f0c77e]"
          >
            <Wrench className="h-4 w-4" />
            <span>Upgrade Garage</span>
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              data-start="true"
              onClick={onReplay}
              className="flex items-center justify-center gap-2 rounded-2xl bg-[#2c334c]/85 px-4 py-2.5 text-sm font-medium text-[#f3f1ec] transition-colors duration-300 hover:bg-[#38405e]"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Plow Again</span>
            </button>

            <button
              type="button"
              onClick={returnToTitle}
              className="rounded-2xl bg-[#22283d]/75 px-4 py-2.5 text-sm font-medium text-[#c7cdd9] transition-colors duration-300 hover:bg-[#2d3550] hover:text-[#f3f1ec]"
            >
              Main Menu
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
