import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { Play, RotateCcw, Home, Volume2, VolumeX, Music, Flag } from 'lucide-react';
import { ART_UI } from '../config/art';
import { useGameStore } from '../state/gameStore';
import { synthAudio } from '../audio/synthEngine';
import { prefersReducedMotion } from '../game/scene/isSoftwareGl';

export const PauseModal: React.FC<{
  onRestart: () => void;
  onFinishEarly: () => void;
}> = ({ onRestart, onFinishEarly }) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const resumeShift = useGameStore((s) => s.resumeShift);
  const returnToTitle = useGameStore((s) => s.returnToTitle);
  const audio = useGameStore((s) => s.audio);
  const setVolume = useGameStore((s) => s.setVolume);
  const toggleMute = useGameStore((s) => s.toggleMute);
  const toggleAmbient = useGameStore((s) => s.toggleAmbient);

  useEffect(() => {
    if (!cardRef.current || prefersReducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        cardRef.current,
        { opacity: 0, scale: 0.96, y: 10 },
        { opacity: 1, scale: 1, y: 0, duration: ART_UI.gsapDuration, ease: 'power2.out' },
      );
    }, cardRef);
    return () => ctx.revert();
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Shift Paused"
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#23273d]/55 p-5"
    >
      <div
        ref={cardRef}
        className="lofi-glass-modal w-full max-w-sm rounded-3xl p-7 text-[#f3f1ec]"
      >
        <h2 className="font-display text-center text-2xl font-semibold">Shift Paused</h2>
        <p className="mt-1 text-center text-sm text-[#c7cdd9]">
          Engine idling softly in the snow.
        </p>

        {/* Audio settings */}
        <div className="mt-6 space-y-3 rounded-2xl bg-[#161b2b]/52 p-4">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium text-[#e0e4ee]">Master Volume</span>
            <span className="font-mono-num text-xs text-[#ffd9a0]">
              {audio.muted ? 'Muted' : `${Math.round(audio.volume * 100)}%`}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                synthAudio.unlock();
                toggleMute();
              }}
              aria-label={audio.muted ? 'Unmute audio' : 'Mute audio'}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2a314a] text-[#f3f1ec] transition-colors duration-300 hover:bg-[#353d5c]"
            >
              {audio.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(audio.volume * 100)}
              aria-label="Master audio volume"
              onChange={(e) => {
                synthAudio.unlock();
                setVolume(Number(e.target.value) / 100);
              }}
              className="cozy-slider w-full"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              synthAudio.unlock();
              toggleAmbient();
            }}
            className="flex w-full items-center justify-between rounded-xl bg-[#232a40]/80 px-3.5 py-2.5 text-xs font-medium text-[#d8dce6] transition-colors duration-300 hover:bg-[#2d3550]"
          >
            <span className="flex items-center gap-2">
              <Music className="h-3.5 w-3.5 text-[#ffd9a0]" />
              Lofi Winter Ambient Pad
            </span>
            <span className="font-mono-num font-semibold text-[#ffd9a0]">
              {audio.ambientEnabled ? 'On' : 'Off'}
            </span>
          </button>
        </div>

        {/* Actions */}
        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => {
              synthAudio.unlock();
              resumeShift();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#e8b96a] px-5 py-3 text-sm font-semibold text-[#23283b] transition-colors duration-300 hover:bg-[#f0c77e]"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>Resume Shift</span>
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onRestart}
              className="flex items-center justify-center gap-1.5 rounded-2xl bg-[#2c334c]/85 px-4 py-2.5 text-sm font-medium text-[#f3f1ec] transition-colors duration-300 hover:bg-[#38405e]"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Restart</span>
            </button>

            <button
              type="button"
              onClick={onFinishEarly}
              className="flex items-center justify-center gap-1.5 rounded-2xl bg-[#2c334c]/85 px-4 py-2.5 text-sm font-medium text-[#ffd9a0] transition-colors duration-300 hover:bg-[#38405e]"
            >
              <Flag className="h-4 w-4" />
              <span>End Shift</span>
            </button>
          </div>

          <button
            type="button"
            onClick={returnToTitle}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-transparent px-4 py-2.5 text-sm font-medium text-[#c7cdd9] transition-colors duration-300 hover:bg-[#2a314a]/70 hover:text-[#f3f1ec]"
          >
            <Home className="h-4 w-4" />
            <span>Main Menu</span>
          </button>
        </div>
      </div>
    </div>
  );
};
