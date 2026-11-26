import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { Volume2, VolumeX, Lock, Star, Wrench, Play } from 'lucide-react';
import { GAME_TITLE, type MapId } from '../config/tuning';
import { ART_PALETTE, ART_UI } from '../config/art';
import { MAP_ORDER, MAPS } from '../config/maps';
import { isMapUnlocked } from '../game/rules';
import { useGameStore } from '../state/gameStore';
import { synthAudio } from '../audio/synthEngine';
import { prefersReducedMotion } from '../game/scene/isSoftwareGl';

export const TitleScreen: React.FC<{ onStartShift: (mapId?: MapId) => void }> = ({
  onStartShift,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const selectedMapId = useGameStore((s) => s.selectedMapId);
  const mapProgress = useGameStore((s) => s.mapProgress);
  const coins = useGameStore((s) => s.coins);
  const audio = useGameStore((s) => s.audio);
  const selectMap = useGameStore((s) => s.selectMap);
  const openShop = useGameStore((s) => s.openShop);
  const toggleMute = useGameStore((s) => s.toggleMute);

  useEffect(() => {
    if (!panelRef.current || prefersReducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        panelRef.current,
        { opacity: 0, x: -14 },
        { opacity: 1, x: 0, duration: ART_UI.gsapDuration + 0.08, ease: 'power2.out' },
      );
    }, panelRef);
    return () => ctx.revert();
  }, []);

  // Enter / Space starts the shift directly from Title screen
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        if (document.activeElement && document.activeElement.tagName === 'BUTTON') {
          return;
        }
        e.preventDefault();
        synthAudio.unlock();
        onStartShift(selectedMapId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onStartShift, selectedMapId]);

  const totalStars =
    mapProgress['cul-de-sac'].bestStars +
    mapProgress['main-street'].bestStars +
    mapProgress['town-square'].bestStars;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-6 sm:p-10">
      {/* Top-right compact audio button */}
      <div className="flex items-start justify-end">
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            synthAudio.unlock();
            toggleMute();
          }}
          aria-label={audio.muted ? 'Unmute audio' : 'Mute audio'}
          className="lofi-glass pointer-events-auto flex h-11 w-11 items-center justify-center rounded-2xl text-[#f3f1ec] transition-colors duration-300 hover:bg-[#313954]/80 focus-visible:outline-2 focus-visible:outline-[#e8b96a]"
        >
          {audio.muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
        </button>
      </div>

      {/* Left-third asymmetric snow-globe title & neighborhood selector */}
      <div
        ref={panelRef}
        className="lofi-glass pointer-events-auto max-w-md rounded-3xl p-7 text-[#f3f1ec] sm:p-8"
      >
        {/* Bespoke inline SVG Lofi Snow-Globe Title Lockup */}
        <div className="mb-6">
          <svg
            viewBox="0 0 380 84"
            className="h-auto w-full max-w-[336px]"
            role="img"
            aria-label={GAME_TITLE.workingTitle}
          >
            {/* Soft snowglobe crest icon using ART_PALETTE */}
            <g transform="translate(4, 6)">
              <circle
                cx="32"
                cy="32"
                r="27"
                fill={ART_PALETTE.roofSlate}
                stroke={ART_UI.accent}
                strokeWidth="2"
              />
              <path
                d="M12 43 Q32 35 52 43 A24 24 0 0 1 12 43 Z"
                fill={ART_PALETTE.snowLit}
              />
              {/* Soft rounded cottage silhouette */}
              <polygon points="32,17 20,28 44,28" fill={ART_PALETTE.plowAccent} />
              <rect
                x="23"
                y="28"
                width="18"
                height="12"
                rx="2.5"
                fill={ART_PALETTE.plowBody}
              />
              <rect
                x="29"
                y="31"
                width="6"
                height="6"
                rx="1.5"
                fill={ART_PALETTE.windowGlow}
              />
              {/* Gentle snowflakes */}
              <circle cx="19" cy="21" r="1.6" fill={ART_PALETTE.snowLit} opacity="0.88" />
              <circle cx="45" cy="19" r="1.4" fill={ART_PALETTE.snowLit} opacity="0.8" />
              <circle cx="47" cy="31" r="1.5" fill={ART_PALETTE.snowLit} opacity="0.82" />
              {/* Rounded snowglobe base */}
              <rect
                x="15"
                y="57"
                width="34"
                height="8"
                rx="4"
                fill={ART_PALETTE.trunk}
                stroke={ART_UI.accent}
                strokeWidth="1.2"
              />
            </g>
            <text
              x="78"
              y="44"
              fill={ART_UI.textPrimary}
              fontFamily="Nunito, system-ui, sans-serif"
              fontWeight="700"
              fontSize="33"
              letterSpacing="-0.4"
            >
              {GAME_TITLE.workingTitle}
            </text>
            <text
              x="80"
              y="66"
              fill={ART_UI.textMuted}
              fontFamily="Nunito, system-ui, sans-serif"
              fontWeight="500"
              fontSize="12.5"
              letterSpacing="0.3"
            >
              Quiet Evening Plowing · Working Title
            </text>
          </svg>
        </div>

        {/* Real player progress readout (shown cleanly as unboxed metadata) */}
        {(coins > 0 || totalStars > 0) && (
          <div className="mb-5 flex items-center gap-3 text-sm text-[#c7cdd9]">
            <span className="font-mono-num font-medium text-[#ffd9a0]">{coins} Coins</span>
            <span aria-hidden="true" className="text-[#8e96ae]">
              ·
            </span>
            <span className="font-mono-num">{totalStars} / 9 Stars</span>
          </div>
        )}

        {/* Neighborhood Selector */}
        <div className="mb-6 space-y-2.5" role="radiogroup" aria-label="Select neighborhood">
          {MAP_ORDER.map((id) => {
            const blueprint = MAPS[id];
            const unlocked = isMapUnlocked(id, mapProgress);
            const rec = mapProgress[id];
            const isSelected = selectedMapId === id;

            return (
              <button
                key={id}
                type="button"
                disabled={!unlocked}
                onClick={() => {
                  synthAudio.unlock();
                  selectMap(id);
                }}
                className={`flex w-full items-center justify-between rounded-2xl px-4 py-3.5 text-left transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-[#e8b96a] ${
                  !unlocked
                    ? 'cursor-not-allowed bg-[#181d2e]/50 text-[#868ea6]'
                    : isSelected
                      ? 'bg-[#313854]/85 text-[#f3f1ec] ring-1 ring-[#e8b96a]/85'
                      : 'bg-[#20263b]/60 text-[#d8dce6] hover:bg-[#2a314a]/75'
                }`}
              >
                <div className="min-w-0 pr-3">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <span className="truncate">{blueprint.name}</span>
                    {!unlocked && <Lock className="h-3.5 w-3.5 shrink-0 text-[#8e96ae]" />}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-[#a4acbe]">
                    {unlocked
                      ? rec.shiftsCompleted > 0
                        ? `Best ${Math.round(rec.bestPercent)}% cleared · ${blueprint.shiftDurationSec}s shift`
                        : `${blueprint.shiftDurationSec}s shift · Ready to plow`
                      : `Earn 1 star on ${MAPS[blueprint.unlockRequirement!.mapId].name} to unlock`}
                  </p>
                </div>

                {/* Real earned stars */}
                <div
                  className="flex shrink-0 items-center gap-1"
                  aria-label={`${rec.bestStars} of 3 stars`}
                >
                  {[1, 2, 3].map((n) => (
                    <Star
                      key={n}
                      className={`h-4 w-4 ${
                        rec.bestStars >= n
                          ? 'fill-[#e8b96a] text-[#e8b96a]'
                          : 'text-[#5b627b]'
                      }`}
                    />
                  ))}
                </div>
              </button>
            );
          })}
        </div>

        {/* Primary & Secondary Actions */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              synthAudio.unlock();
              onStartShift(selectedMapId);
            }}
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#e8b96a] px-6 py-3.5 text-sm font-semibold text-[#23283b] transition-colors duration-300 hover:bg-[#f0c77e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f3f1ec]"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>Start Shift</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              synthAudio.unlock();
              openShop();
            }}
            className="flex items-center justify-center gap-2 rounded-2xl bg-[#2c334c]/85 px-4 py-3.5 text-sm font-medium text-[#f3f1ec] transition-colors duration-300 hover:bg-[#38405e] focus-visible:outline-2 focus-visible:outline-[#e8b96a]"
          >
            <Wrench className="h-4 w-4 text-[#ffd9a0]" />
            <span>Garage</span>
          </button>
        </div>
      </div>

      {/* Flat bottom control hint line with frosted-glass contrast scrim */}
      <div className="flex justify-center">
        <p className="lofi-glass rounded-2xl px-5 py-2 text-center text-xs font-medium tracking-wide text-[#e8ebf2] sm:text-sm">
          WASD / Arrows Drive · Shift or Space Boost · Esc / P Pause · M Mute
        </p>
      </div>
    </div>
  );
};
