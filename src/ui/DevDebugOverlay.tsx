import React from 'react';
import { COMBO_TUNING } from '../config/tuning';
import { useGameStore } from '../state/gameStore';

interface DebugSnapshot {
  triangles?: number;
  drawCalls?: number;
  postEnabled?: boolean;
  particleCount?: number;
}

/**
 * Dev-only live combo, render budget & simulation debug overlay.
 * Hidden by default — toggle with backtick (`) in development or ?debug=1.
 * Every number comes straight from live simulation & renderer state.
 */
export const DevDebugOverlay: React.FC = () => {
  const open = useGameStore((s) => s.debugOverlayOpen);
  const hud = useGameStore((s) => s.hud);
  const phase = useGameStore((s) => s.phase);

  const allowDebug =
    import.meta.env.DEV ||
    (typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('debug') === '1');

  if (!allowDebug || !open) return null;

  const nextThreshold =
    hud.comboTier < COMBO_TUNING.maxTier
      ? COMBO_TUNING.tierThresholds[hud.comboTier]
      : 'MAX';

  const dbg =
    typeof window !== 'undefined'
      ? ((window as unknown as Record<string, DebugSnapshot | undefined>).__SNOWFALL_DEBUG__ ??
        {})
      : {};

  return (
    <aside
      data-testid="dev-debug-overlay"
      className="lofi-glass font-mono-num pointer-events-none fixed top-28 left-5 z-40 rounded-2xl p-3.5 text-xs text-[#e0e4ee]"
    >
      <div className="mb-1.5 font-semibold text-[#ffd9a0]">DEV TELEMETRY (` to hide)</div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-0.5">
        <span className="text-[#a4acbe]">Phase</span>
        <span>{phase}</span>
        <span className="text-[#a4acbe]">FPS (live)</span>
        <span>{hud.fps.toFixed(1)}</span>
        <span className="text-[#a4acbe]">Triangles</span>
        <span>{dbg.triangles ?? '—'}</span>
        <span className="text-[#a4acbe]">Draw Calls</span>
        <span>{dbg.drawCalls ?? '—'}</span>
        <span className="text-[#a4acbe]">Post FX</span>
        <span>{dbg.postEnabled ? 'ON' : 'OFF'}</span>
        <span className="text-[#a4acbe]">Combo Tier</span>
        <span>
          x{hud.comboTier} (max x{hud.maxComboTier})
        </span>
        <span className="text-[#a4acbe]">Chain Count</span>
        <span>
          {hud.chainCount} / {nextThreshold}
        </span>
        <span className="text-[#a4acbe]">Grace Window</span>
        <span>
          {hud.graceRemaining.toFixed(2)}s / {hud.graceMax.toFixed(2)}s
        </span>
        <span className="text-[#a4acbe]">Snow Cleared</span>
        <span>
          {hud.clearedCells}/{hud.totalClearableCells} ({hud.clearPercent.toFixed(1)}%)
        </span>
        <span className="text-[#a4acbe]">Speed</span>
        <span>{hud.speed.toFixed(2)} u/s</span>
      </div>
    </aside>
  );
};
