import { calculateTargetTotalTime, getNextPhase } from '../shared/timer-logic.ts';
import type { TimerPhase, WorkoutConfig } from '../shared/types.ts';

export interface TimerSnapshot {
  isRunning: boolean;
  isPaused: boolean;
  isCompleted: boolean;
  currentPhase: TimerPhase;
  breakMode: 'timed' | 'manual' | null;
  displaySeconds: number;
  elapsedTotalTime: number;
  targetTotalTime: number;
  currentBlockIndex: number;
  totalBlocks: number;
  currentBlockLabel: string;
  nextBlockLabel: string;
  currentRep: number;
  totalReps: number;
  hasManualBreaks: boolean;
}

export interface TimerEngineCallbacks {
  onUpdate: (snapshot: TimerSnapshot) => void;
  onPhaseStart: (phase: TimerPhase) => void;
  onCountdownBeep: (secondsLeft: number) => void;
  onComplete: (snapshot: TimerSnapshot) => void;
}

export interface TimerEngineOptions {
  now?: () => number;
  autoInterval?: boolean;
}

const FALLBACK_WORKOUT: WorkoutConfig = {
  preWorkoutTime: 10,
  getReadyTime: 5,
  beepSound: true,
  blocks: [{ workTime: 90, restTime: 20, repetitions: 8 }]
};

function cloneWorkout(workout: WorkoutConfig): WorkoutConfig {
  return {
    preWorkoutTime: workout.preWorkoutTime,
    getReadyTime: workout.getReadyTime,
    beepSound: workout.beepSound,
    blocks: workout.blocks.map((b) => ({
      ...b,
      breakAfter: b.breakAfter ? { ...b.breakAfter } : undefined
    }))
  };
}

export class TimerEngine {
  private isRunning = false;
  private isPaused = false;
  private isCompleted = false;
  private currentPhase: TimerPhase = 'Ready';
  private breakMode: 'timed' | 'manual' | null = null;
  private displaySeconds = 0;
  private elapsedTotalTime = 0;
  private completedPhaseSeconds = 0;
  private targetDeltaSeconds = 0;
  private currentPhaseDuration = 0;
  private phaseEndTime: number | null = null;
  private phaseRemainingMs = 0;
  private manualBreakStartTime: number | null = null;
  private manualBreakAccumulatedMs = 0;
  private lastBeepSecond: number | null = null;
  private currentBlockIndex = 0;
  private currentRep = 0;
  private activeWorkout: WorkoutConfig = cloneWorkout(FALLBACK_WORKOUT);
  private timerId: ReturnType<typeof setInterval> | null = null;
  private callbacks: TimerEngineCallbacks;
  private now: () => number;
  private autoInterval: boolean;

  constructor(callbacks: TimerEngineCallbacks, options: TimerEngineOptions = {}) {
    this.callbacks = callbacks;
    this.now = options.now ?? (() => Date.now());
    this.autoInterval = options.autoInterval ?? true;
  }

  get running(): boolean {
    return this.isRunning;
  }

  get paused(): boolean {
    return this.isPaused;
  }

  get waitingForManualContinue(): boolean {
    return this.isRunning && !this.isPaused && this.isManualBreak();
  }

  get inTimedBreak(): boolean {
    return this.isRunning && !this.isPaused && this.currentPhase === 'Break' && this.breakMode === 'timed';
  }

  getSnapshot(fallbackWorkout?: WorkoutConfig): TimerSnapshot {
    const workout =
      this.isRunning || this.isCompleted ? this.activeWorkout : (fallbackWorkout ?? this.activeWorkout);
    const blocks = workout.blocks.length > 0 ? workout.blocks : FALLBACK_WORKOUT.blocks;
    const blockIndex = Math.min(this.currentBlockIndex, blocks.length - 1);
    const currentBlock = blocks[blockIndex];
    const nextBlock = blocks[blockIndex + 1];

    const plannedTotal = calculateTargetTotalTime(workout);
    const liveManualBreakSec = this.isManualBreak() ? this.getCurrentManualBreakSeconds() : 0;
    const targetTotalTime = Math.max(0, plannedTotal + this.targetDeltaSeconds + liveManualBreakSec);

    const hasManualBreaks = blocks.some(
      (b, idx) => idx < blocks.length - 1 && b.breakAfter?.mode === 'manual'
    );

    return {
      isRunning: this.isRunning,
      isPaused: this.isPaused,
      isCompleted: this.isCompleted,
      currentPhase: this.currentPhase,
      breakMode: this.breakMode,
      displaySeconds: this.displaySeconds,
      elapsedTotalTime: Math.min(this.elapsedTotalTime, targetTotalTime),
      targetTotalTime,
      currentBlockIndex: blockIndex,
      totalBlocks: blocks.length,
      currentBlockLabel: currentBlock.label?.trim() || '',
      nextBlockLabel: nextBlock ? nextBlock.label?.trim() || `Block ${blockIndex + 2}` : '',
      currentRep: this.currentRep,
      totalReps: currentBlock.repetitions,
      hasManualBreaks
    };
  }

  start(workout: WorkoutConfig): void {
    if (this.isRunning && !this.isPaused) return;

    if (this.isPaused) {
      this.resume();
      return;
    }

    if (!workout.blocks || workout.blocks.length === 0) return;

    this.activeWorkout = cloneWorkout(workout);
    this.isRunning = true;
    this.isPaused = false;
    this.isCompleted = false;
    this.currentBlockIndex = 0;
    this.currentRep = 0;
    this.elapsedTotalTime = 0;
    this.completedPhaseSeconds = 0;
    this.targetDeltaSeconds = 0;
    this.manualBreakStartTime = null;
    this.manualBreakAccumulatedMs = 0;

    if (this.activeWorkout.preWorkoutTime > 0) {
      this.startTimedPhase('Pre-workout', this.activeWorkout.preWorkoutTime, null);
    } else {
      this.startTimedPhase('Work', this.activeWorkout.blocks[0].workTime, null);
    }
  }

  pause(): void {
    if (!this.isRunning || this.isPaused) return;

    if (this.isManualBreak()) {
      if (this.manualBreakStartTime !== null) {
        this.manualBreakAccumulatedMs += Math.max(0, this.now() - this.manualBreakStartTime);
        this.manualBreakStartTime = null;
      }
    } else if (this.phaseEndTime !== null) {
      this.phaseRemainingMs = Math.max(0, this.phaseEndTime - this.now());
      this.phaseEndTime = null;
    }

    this.isPaused = true;
    this.clearInterval();
    this.callbacks.onUpdate(this.getSnapshot());
  }

  resume(): void {
    if (!this.isRunning || !this.isPaused) return;

    this.isPaused = false;
    if (this.isManualBreak()) {
      this.manualBreakStartTime = this.now();
    } else {
      this.phaseEndTime = this.now() + this.phaseRemainingMs;
    }

    this.startInterval();
    this.callbacks.onUpdate(this.getSnapshot());
  }

  skipBreak(): void {
    if (!this.inTimedBreak) return;

    const remainingMs =
      this.phaseEndTime === null ? this.phaseRemainingMs : Math.max(0, this.phaseEndTime - this.now());
    const elapsedInBreak = this.computePhaseElapsedSeconds(remainingMs);
    const skippedSeconds = Math.max(0, this.currentPhaseDuration - elapsedInBreak);

    this.clearInterval();
    this.completedPhaseSeconds += elapsedInBreak;
    this.targetDeltaSeconds -= skippedSeconds;
    this.elapsedTotalTime = this.completedPhaseSeconds;
    this.advancePhase({ userExitedBreak: true, addGetReadyToTarget: true });
  }

  continueFromBreak(): void {
    if (!this.waitingForManualContinue) return;

    const actualBreakSec = this.getCurrentManualBreakSeconds();
    this.clearInterval();
    this.manualBreakStartTime = null;
    this.manualBreakAccumulatedMs = 0;
    this.completedPhaseSeconds += actualBreakSec;
    this.targetDeltaSeconds += actualBreakSec;
    this.elapsedTotalTime = this.completedPhaseSeconds;
    this.advancePhase({ userExitedBreak: true });
  }

  reset(workout?: WorkoutConfig): void {
    this.clearInterval();
    this.isRunning = false;
    this.isPaused = false;
    this.isCompleted = false;
    this.currentPhase = 'Ready';
    this.breakMode = null;
    this.displaySeconds = 0;
    this.elapsedTotalTime = 0;
    this.completedPhaseSeconds = 0;
    this.targetDeltaSeconds = 0;
    this.currentPhaseDuration = 0;
    this.phaseEndTime = null;
    this.phaseRemainingMs = 0;
    this.manualBreakStartTime = null;
    this.manualBreakAccumulatedMs = 0;
    this.lastBeepSecond = null;
    this.currentBlockIndex = 0;
    this.currentRep = 0;
    if (workout) {
      this.activeWorkout = cloneWorkout(workout);
    }
    this.callbacks.onUpdate(this.getSnapshot(workout));
  }

  tick(): void {
    if (!this.isRunning || this.isPaused) return;

    if (this.isManualBreak()) {
      const elapsedSec = this.getCurrentManualBreakSeconds();
      this.displaySeconds = elapsedSec;
      this.elapsedTotalTime = this.completedPhaseSeconds + elapsedSec;
      this.callbacks.onUpdate(this.getSnapshot());
      return;
    }

    if (this.phaseEndTime === null) return;

    const remainingMs = Math.max(0, this.phaseEndTime - this.now());
    this.phaseRemainingMs = remainingMs;

    const nextRemainingSec = Math.ceil(remainingMs / 1000);
    const phaseElapsedSec = this.computePhaseElapsedSeconds(remainingMs);
    this.elapsedTotalTime = this.completedPhaseSeconds + phaseElapsedSec;

    if (nextRemainingSec !== this.displaySeconds) {
      this.displaySeconds = nextRemainingSec;
      if (this.displaySeconds <= 3 && this.displaySeconds > 0 && this.lastBeepSecond !== this.displaySeconds) {
        this.lastBeepSecond = this.displaySeconds;
        this.callbacks.onCountdownBeep(this.displaySeconds);
      }
    }

    this.callbacks.onUpdate(this.getSnapshot());

    if (remainingMs <= 0) {
      this.clearInterval();
      this.completedPhaseSeconds += this.currentPhaseDuration;
      this.advancePhase();
    }
  }

  private isManualBreak(): boolean {
    return this.currentPhase === 'Break' && this.breakMode === 'manual';
  }

  private computePhaseElapsedSeconds(remainingMs: number): number {
    return Math.min(
      this.currentPhaseDuration,
      Math.max(0, Math.floor((this.currentPhaseDuration * 1000 - remainingMs) / 1000))
    );
  }

  private getCurrentManualBreakSeconds(): number {
    const runningMs =
      this.manualBreakStartTime !== null ? Math.max(0, this.now() - this.manualBreakStartTime) : 0;
    return Math.floor((this.manualBreakAccumulatedMs + runningMs) / 1000);
  }

  private startTimedPhase(phase: TimerPhase, duration: number, breakMode: 'timed' | null): void {
    this.currentPhase = phase;
    this.breakMode = breakMode;
    this.currentPhaseDuration = duration;
    this.displaySeconds = duration;
    this.phaseRemainingMs = duration * 1000;
    this.phaseEndTime = this.now() + this.phaseRemainingMs;
    this.manualBreakStartTime = null;
    this.manualBreakAccumulatedMs = 0;
    this.lastBeepSecond = null;

    this.callbacks.onPhaseStart(phase);
    this.callbacks.onUpdate(this.getSnapshot());
    this.startInterval();
  }

  private startManualBreak(): void {
    this.currentPhase = 'Break';
    this.breakMode = 'manual';
    this.currentPhaseDuration = 0;
    this.displaySeconds = 0;
    this.phaseEndTime = null;
    this.phaseRemainingMs = 0;
    this.manualBreakAccumulatedMs = 0;
    this.manualBreakStartTime = this.now();
    this.lastBeepSecond = null;

    this.callbacks.onPhaseStart('Break');
    this.callbacks.onUpdate(this.getSnapshot());
    this.startInterval();
  }

  private advancePhase(
    options: { userExitedBreak?: boolean; addGetReadyToTarget?: boolean } = {}
  ): void {
    const next = getNextPhase({
      currentPhase: this.currentPhase,
      currentBlockIndex: this.currentBlockIndex,
      currentRep: this.currentRep,
      blocks: this.activeWorkout.blocks,
      getReadyTime: this.activeWorkout.getReadyTime,
      userExitedBreak: options.userExitedBreak ?? false
    });

    if (options.addGetReadyToTarget && next.phase === 'Get Ready') {
      this.targetDeltaSeconds += next.duration;
    }

    this.currentBlockIndex = next.nextBlockIndex;
    this.currentRep = next.nextRep;

    if (next.completed) {
      this.isRunning = false;
      this.isPaused = false;
      this.isCompleted = true;
      this.currentPhase = 'Workout Complete!';
      this.breakMode = null;
      this.displaySeconds = 0;
      this.phaseEndTime = null;
      this.phaseRemainingMs = 0;
      this.manualBreakStartTime = null;
      this.manualBreakAccumulatedMs = 0;

      const finalTarget = Math.max(0, calculateTargetTotalTime(this.activeWorkout) + this.targetDeltaSeconds);
      this.elapsedTotalTime = finalTarget;

      const snapshot = this.getSnapshot();
      this.callbacks.onComplete(snapshot);
      this.callbacks.onUpdate(snapshot);
      return;
    }

    if (next.phase === 'Break' && next.breakMode === 'manual') {
      this.startManualBreak();
      return;
    }

    this.startTimedPhase(next.phase, next.duration, next.breakMode === 'timed' ? 'timed' : null);
  }

  private startInterval(): void {
    this.clearInterval();
    if (!this.autoInterval) return;
    this.timerId = setInterval(() => this.tick(), 200);
  }

  private clearInterval(): void {
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }
}
