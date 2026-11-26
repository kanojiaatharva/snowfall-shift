import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type MapId } from './config/tuning';
import { useGameStore } from './state/gameStore';
import { InputHub } from './game/input';
import { PlowSimulation } from './game/simulation';
import { synthAudio } from './audio/synthEngine';
import { GameScene, type ScreenPopupItem } from './game/scene/GameScene';
import { TitleScreen } from './ui/TitleScreen';
import { GameHUD } from './ui/GameHUD';
import { PauseModal } from './ui/PauseModal';
import { ResultsModal } from './ui/ResultsModal';
import { ShopModal } from './ui/ShopModal';
import { DevDebugOverlay } from './ui/DevDebugOverlay';

export default function App() {
  const phase = useGameStore((s) => s.phase);
  const selectedMapId = useGameStore((s) => s.selectedMapId);
  const upgrades = useGameStore((s) => s.upgrades);
  const audio = useGameStore((s) => s.audio);
  const shiftRunId = useGameStore((s) => s.shiftRunId);
  const startShiftStore = useGameStore((s) => s.startShift);
  const pauseShift = useGameStore((s) => s.pauseShift);
  const resumeShift = useGameStore((s) => s.resumeShift);
  const toggleMute = useGameStore((s) => s.toggleMute);
  const toggleDebugOverlay = useGameStore((s) => s.toggleDebugOverlay);
  const completeShift = useGameStore((s) => s.completeShift);

  const [popups, setPopups] = useState<ScreenPopupItem[]>([]);

  // Decoupled simulation instance held in ref (never triggers full canvas remount)
  const simKey = `${selectedMapId}:${shiftRunId}`;
  const lastSimKeyRef = useRef<string>('');
  const simRef = useRef<PlowSimulation | null>(null);
  if (!simRef.current || lastSimKeyRef.current !== simKey) {
    simRef.current = new PlowSimulation(selectedMapId, upgrades);
    lastSimKeyRef.current = simKey;
  }

  useEffect(() => {
    setPopups([]);
  }, [simKey]);

  // Keep live audio settings synced to synth engine
  useEffect(() => {
    synthAudio.setSettings(audio.volume, audio.muted, audio.ambientEnabled);
  }, [audio.volume, audio.muted, audio.ambientEnabled]);

  // Mirror game state machine to document.body.dataset.state & sync continuous audio loops
  useEffect(() => {
    const mappedState =
      phase === 'results' || phase === 'shop' ? 'gameover' : phase;
    document.body.dataset.state = mappedState;

    if (phase === 'playing') {
      synthAudio.setActiveGameplay(true);
    } else {
      synthAudio.setActiveGameplay(false);
    }
  }, [phase]);

  // Unified input hub
  const inputHub = useMemo(
    () =>
      new InputHub({
        onAnyInteraction: () => synthAudio.unlock(),
        onPause: () => {
          const cur = useGameStore.getState().phase;
          if (cur === 'playing') pauseShift();
          else if (cur === 'paused') resumeShift();
        },
        onMute: () => {
          synthAudio.unlock();
          toggleMute();
        },
        onDebug: () => {
          toggleDebugOverlay();
        },
      }),
    [pauseShift, resumeShift, toggleMute, toggleDebugOverlay],
  );

  useEffect(() => {
    inputHub.attach();
    return () => {
      inputHub.detach();
      synthAudio.dispose();
    };
  }, [inputHub]);

  // Clear held keys whenever leaving playing state
  useEffect(() => {
    if (phase !== 'playing') {
      inputHub.clearHeld();
    }
  }, [phase, inputHub]);

  // Support ?autostart=1 and ?debug=1 URL query flags for direct testing
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('debug') === '1' && !useGameStore.getState().debugOverlayOpen) {
      toggleDebugOverlay();
    }
    if (params.get('autostart') === '1') {
      startShiftStore();
    }
  }, [startShiftStore, toggleDebugOverlay]);

  const handleStartShift = useCallback(
    (mapId?: MapId) => {
      inputHub.clearHeld();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      startShiftStore(mapId);
    },
    [inputHub, startShiftStore],
  );

  const handleFinishEarly = useCallback(() => {
    const sim = simRef.current!;
    sim.shiftEnded = true;
    synthAudio.setActiveGameplay(false);
    const res = completeShift({
      mapId: sim.map.id,
      clearedCells: sim.grid.clearedCells,
      totalClearableCells: sim.grid.totalClearableCells,
      clearPercent: sim.getClearPercent(),
      plowedCoins: sim.shiftCoins,
      maxComboTier: sim.combo.maxTierReached,
    });
    synthAudio.playShiftEndJingle(res.stars);
  }, [completeShift]);

  const handlePopupsFrame = useCallback((items: ScreenPopupItem[]) => {
    setPopups((prev) => {
      if (prev.length === 0 && items.length === 0) return prev;
      return items;
    });
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#23283b]">
      {/* Isolated 3D Isometric World Canvas */}
      <GameScene
        simRef={simRef as React.MutableRefObject<PlowSimulation>}
        inputHub={inputHub}
        onPopupsFrame={handlePopupsFrame}
      />

      {/* Screen-specific Cozy UI Shells */}
      {phase === 'title' && <TitleScreen onStartShift={handleStartShift} />}

      {phase === 'playing' && (
        <GameHUD inputHub={inputHub} popups={popups} />
      )}

      {phase === 'paused' && (
        <PauseModal
          onRestart={() => handleStartShift(selectedMapId)}
          onFinishEarly={handleFinishEarly}
        />
      )}

      {phase === 'results' && (
        <ResultsModal onReplay={() => handleStartShift(selectedMapId)} />
      )}

      {phase === 'shop' && <ShopModal onStartShift={handleStartShift} />}

      {/* Dev-only combo/FPS telemetry overlay (hidden by default) */}
      <DevDebugOverlay />
    </main>
  );
}
