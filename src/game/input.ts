import type { InputState } from './types';

/**
 * Decoupled keyboard + touch joystick input manager.
 * Zero per-frame allocations; clears all held inputs on window blur / tab hide.
 */
export class InputHub {
  private readonly heldKeys = new Set<string>();
  private touchBoost = false;
  private joystickActive = false;
  private joystickX = 0;
  private joystickY = 0;

  private readonly state: InputState = {
    throttle: 0,
    steer: 0,
    boost: false,
    joystickActive: false,
    joystickX: 0,
    joystickY: 0,
  };

  private onPauseEdge?: () => void;
  private onMuteEdge?: () => void;
  private onDebugEdge?: () => void;
  private onAnyInteraction?: () => void;

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundBlur: () => void;
  private boundVisChange: () => void;
  private attached = false;

  constructor(callbacks?: {
    onPause?: () => void;
    onMute?: () => void;
    onDebug?: () => void;
    onAnyInteraction?: () => void;
  }) {
    this.onPauseEdge = callbacks?.onPause;
    this.onMuteEdge = callbacks?.onMute;
    this.onDebugEdge = callbacks?.onDebug;
    this.onAnyInteraction = callbacks?.onAnyInteraction;

    this.boundKeyDown = (e: KeyboardEvent) => {
      this.onAnyInteraction?.();
      const code = e.code;

      if (
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'Space'
      ) {
        // Prevent viewport scroll during gameplay
        if (document.body.dataset.state === 'playing') {
          e.preventDefault();
        }
      }

      if (!e.repeat) {
        if (code === 'Escape' || code === 'KeyP') {
          this.onPauseEdge?.();
          return;
        }
        if (code === 'KeyM') {
          this.onMuteEdge?.();
          return;
        }
        if (code === 'Backquote') {
          this.onDebugEdge?.();
          return;
        }
      }

      this.heldKeys.add(code);
    };

    this.boundKeyUp = (e: KeyboardEvent) => {
      this.heldKeys.delete(e.code);
    };

    this.boundBlur = () => {
      this.clearHeld();
    };

    this.boundVisChange = () => {
      if (document.hidden) {
        this.clearHeld();
      }
    };
  }

  attach(): void {
    if (this.attached || typeof window === 'undefined') return;
    this.attached = true;
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundBlur);
    document.addEventListener('visibilitychange', this.boundVisChange);
  }

  detach(): void {
    if (!this.attached || typeof window === 'undefined') return;
    this.attached = false;
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundBlur);
    document.removeEventListener('visibilitychange', this.boundVisChange);
    this.clearHeld();
  }

  clearHeld(): void {
    this.heldKeys.clear();
    this.touchBoost = false;
    this.joystickActive = false;
    this.joystickX = 0;
    this.joystickY = 0;
  }

  setJoystick(active: boolean, x: number, y: number): void {
    if (active) this.onAnyInteraction?.();
    this.joystickActive = active;
    this.joystickX = Math.max(-1, Math.min(1, x));
    this.joystickY = Math.max(-1, Math.min(1, y));
  }

  setTouchBoost(active: boolean): void {
    if (active) this.onAnyInteraction?.();
    this.touchBoost = active;
  }

  /**
   * Returns a reused InputState object populated with current frame intents.
   * Zero allocations.
   */
  sample(): InputState {
    const up = this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp');
    const down = this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown');
    const left = this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft');
    const right = this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight');
    const boostKey =
      this.heldKeys.has('ShiftLeft') ||
      this.heldKeys.has('ShiftRight') ||
      this.heldKeys.has('Space');

    this.state.throttle = (up ? 1 : 0) - (down ? 1 : 0);
    this.state.steer = (left ? 1 : 0) - (right ? 1 : 0);
    this.state.boost = boostKey || this.touchBoost;
    this.state.joystickActive = this.joystickActive;
    this.state.joystickX = this.joystickX;
    this.state.joystickY = this.joystickY;

    return this.state;
  }
}
