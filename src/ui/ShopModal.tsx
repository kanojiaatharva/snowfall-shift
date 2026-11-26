import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ArrowLeft, Play, Lock, Star, Trash2, Check } from 'lucide-react';
import {
  UPGRADE_ORDER,
  UPGRADE_TUNING,
  type MapId,
  type UpgradeTrackId,
} from '../config/tuning';
import { ART_UI } from '../config/art';
import { MAP_ORDER, MAPS } from '../config/maps';
import {
  canAffordUpgrade,
  getNextUpgradeCost,
  getUpgradeValue,
  isMapUnlocked,
} from '../game/rules';
import { useGameStore } from '../state/gameStore';
import { synthAudio } from '../audio/synthEngine';
import { prefersReducedMotion } from '../game/scene/isSoftwareGl';

function formatStatValue(track: UpgradeTrackId, val: number): string {
  const unit = UPGRADE_TUNING[track].unit;
  if (track === 'bladeWidth') return `${val.toFixed(2)}m`;
  if (track === 'enginePower') return `${Math.round(val * 100)}%`;
  if (track === 'coinValue') return `${val.toFixed(2)}x`;
  if (track === 'comboGrace') return `${val.toFixed(1)}s`;
  return `${Math.round(val)} ${unit}`;
}

export const ShopModal: React.FC<{
  onStartShift: (mapId?: MapId) => void;
}> = ({ onStartShift }) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const coins = useGameStore((s) => s.coins);
  const upgrades = useGameStore((s) => s.upgrades);
  const selectedMapId = useGameStore((s) => s.selectedMapId);
  const mapProgress = useGameStore((s) => s.mapProgress);
  const buyUpgrade = useGameStore((s) => s.buyUpgrade);
  const selectMap = useGameStore((s) => s.selectMap);
  const returnToTitle = useGameStore((s) => s.returnToTitle);
  const resetSave = useGameStore((s) => s.resetSave);

  useEffect(() => {
    if (!panelRef.current || prefersReducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        panelRef.current,
        { opacity: 0, y: 12 },
        { opacity: 1, y: 0, duration: ART_UI.gsapDuration, ease: 'power2.out' },
      );
    }, panelRef);
    return () => ctx.revert();
  }, []);

  const handleBuy = (track: UpgradeTrackId, btnEl: HTMLButtonElement | null) => {
    const bought = buyUpgrade(track);
    if (bought) {
      synthAudio.playUpgradeArpeggio();
      if (btnEl && !prefersReducedMotion()) {
        gsap.fromTo(
          btnEl,
          { scale: 1.06 },
          { scale: 1, duration: 0.32, ease: 'power2.out' },
        );
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Upgrade Garage"
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#23273d]/62 p-4 sm:p-6"
    >
      <div
        ref={panelRef}
        className="lofi-glass-modal flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl text-[#f3f1ec]"
      >
        {/* Garage Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#eef0f5]/14 px-6 py-4">
          <div className="flex items-center gap-3.5">
            <button
              type="button"
              onClick={returnToTitle}
              aria-label="Back to main menu"
              className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#2a314a] text-[#f3f1ec] transition-colors duration-300 hover:bg-[#353d5c]"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div>
              <h2 className="font-display text-2xl font-semibold">Plow Garage</h2>
              <p className="text-xs text-[#c7cdd9]">
                Upgrades apply immediately on your next neighborhood shift.
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-[#161b2b]/56 px-4 py-2 text-right">
            <div className="text-[11px] font-medium tracking-wider text-[#a4acbe] uppercase">
              Coin Bank
            </div>
            <div
              data-testid="shop-coins"
              className="font-mono-num text-xl font-semibold text-[#ffd9a0]"
            >
              {coins}
            </div>
          </div>
        </div>

        {/* Scrollable Content: 5 Upgrade Tracks + Map Picker */}
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4">
          {/* 5 Upgrade Tracks */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {UPGRADE_ORDER.map((track) => {
              const cfg = UPGRADE_TUNING[track];
              const level = upgrades[track];
              const isMax = level >= cfg.maxLevel;
              const cost = getNextUpgradeCost(track, level);
              const affordable = canAffordUpgrade(coins, track, level);
              const currentVal = getUpgradeValue(track, level);
              const nextVal = isMax ? currentVal : getUpgradeValue(track, level + 1);

              return (
                <div
                  key={track}
                  data-testid={`upgrade-${track}`}
                  className="flex flex-col justify-between rounded-2xl bg-[#161b2b]/50 p-3.5 ring-1 ring-[#eef0f5]/10"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[#f3f1ec]">{cfg.name}</h3>
                      <span className="font-mono-num text-xs font-medium text-[#ffd9a0]">
                        Lv {level}/{cfg.maxLevel}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#a4acbe]">
                      {cfg.description}
                    </p>

                    {/* 5 Level Pips */}
                    <div className="mt-3 flex gap-1.5" aria-hidden="true">
                      {Array.from({ length: cfg.maxLevel }).map((_, i) => (
                        <div
                          key={i}
                          className={`h-1.5 flex-1 rounded-full ${
                            i < level ? 'bg-[#e8b96a]' : 'bg-[#2f3652]'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-3">
                    <div className="font-mono-num text-xs text-[#c7cdd9]">
                      <span>{formatStatValue(track, currentVal)}</span>
                      {!isMax && (
                        <>
                          <span className="mx-1.5 text-[#7f88a3]">→</span>
                          <span className="font-semibold text-[#ffd9a0]">
                            {formatStatValue(track, nextVal)}
                          </span>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={isMax || !affordable}
                      onClick={(e) => handleBuy(track, e.currentTarget)}
                      aria-label={
                        isMax
                          ? `${cfg.name} maxed`
                          : `Upgrade ${cfg.name} for ${cost} coins`
                      }
                      className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors duration-300 ${
                        isMax
                          ? 'cursor-default bg-[#252c44] text-[#9ea6bc]'
                          : affordable
                            ? 'bg-[#e8b96a] text-[#23283b] hover:bg-[#f0c77e]'
                            : 'cursor-not-allowed bg-[#23293f] text-[#7c849e]'
                      }`}
                    >
                      {isMax ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>Maxed</span>
                        </>
                      ) : (
                        <span className="font-mono-num">Buy · {cost}</span>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Neighborhood Selector Strip */}
          <div>
            <div className="mb-2.5 text-xs font-medium tracking-wider text-[#c7cdd9] uppercase">
              Next Shift Route
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {MAP_ORDER.map((id) => {
                const m = MAPS[id];
                const unlocked = isMapUnlocked(id, mapProgress);
                const rec = mapProgress[id];
                const selected = selectedMapId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => selectMap(id)}
                    className={`rounded-2xl px-4 py-3 text-left transition-colors duration-300 ${
                      !unlocked
                        ? 'cursor-not-allowed bg-[#161b2b]/45 text-[#7e869f]'
                        : selected
                          ? 'bg-[#313854]/85 text-[#f3f1ec] ring-1 ring-[#e8b96a]/85'
                          : 'bg-[#1a2034]/65 text-[#d8dce6] hover:bg-[#272e47]/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-sm font-semibold">
                      <span className="truncate">{m.name}</span>
                      {!unlocked && <Lock className="h-3.5 w-3.5 shrink-0" />}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-xs text-[#a4acbe]">
                      <span className="font-mono-num">{Math.round(rec.bestPercent)}% best</span>
                      <span className="flex gap-0.5">
                        {[1, 2, 3].map((n) => (
                          <Star
                            key={n}
                            className={`h-3.5 w-3.5 ${
                              rec.bestStars >= n
                                ? 'fill-[#e8b96a] text-[#e8b96a]'
                                : 'text-[#555d78]'
                            }`}
                          />
                        ))}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Garage Footer: Reset Save + Start Next Shift */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#eef0f5]/14 bg-[#161b2b]/52 px-7 py-4">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-[#a4acbe] transition-colors duration-300 hover:bg-[#2a314a] hover:text-[#e3b8a0]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Reset Save</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#e3b8a0]">Erase all progress?</span>
              <button
                type="button"
                onClick={() => {
                  resetSave();
                  setConfirmReset(false);
                }}
                className="rounded-xl bg-[#b86761] px-3 py-1.5 text-xs font-semibold text-[#f3f1ec] transition-colors hover:bg-[#c87670]"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded-xl bg-[#2c334c] px-3 py-1.5 text-xs font-medium text-[#d8dce6]"
              >
                Cancel
              </button>
            </div>
          )}

          <button
            type="button"
            data-start="true"
            onClick={() => {
              synthAudio.unlock();
              onStartShift(selectedMapId);
            }}
            className="flex items-center gap-2 rounded-2xl bg-[#e8b96a] px-6 py-3 text-sm font-semibold text-[#23283b] transition-colors duration-300 hover:bg-[#f0c77e]"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>Start Shift · {MAPS[selectedMapId].name}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
