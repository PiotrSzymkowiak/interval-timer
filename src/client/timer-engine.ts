import { calculateTargetTotalTime, getNextPhase } from '../shared/timer-logic.ts';
import type { TimerPhase, WorkoutConfig } from '../shared/types.ts';

export interface TimerSnapshot {
  isRunning: boolean;
  isPaused: boolean;
  isCompleted: boolean;
  currentPhase: TimerPhase;
  remainingTime: number;
  elapsedTotalTime: number;
  targetTotalTime: number;
  currentRep: number;
  totalReps: number;
}

export interface TimerEngineCallbacks {
  onUpdate: (snapshot: TimerSnapshot) => void;
  onPhaseStart: (phase: TimerPhase) => void;
  onCountdownBeep: (secondsLeft: number) => void;
  onComplete: (snapshot: TimerSnapshot) => void;
}

export class TimerEngine {
  private isRunning = false;
  private isPaused = false;
  private isCompleted = false;
  private currentPhase: TimerPhase = 'Ready';
  private remainingTime = 0;
  private elapsedTotalTime = 0;
  private completedPhaseSeconds = 0;
  private currentPhaseDuration = 0;
  private phaseEndTime: number | null = null;
  private phaseRemainingMs = 0;
  private lastBeepSecond: number | null = null;
  private currentRep = 0;
  private activeConfig: WorkoutConfig = {
    preWorkoutTime: 10,
    workTime: 90,
    restTime: 20,
    repetitions: 8,
    beepSound: true
  };
  private timerId: ReturnType<typeof setInterval> | null = null;
  private callbacks: TimerEngineCallbacks;

  constructor(callbacks: TimerEngineCallbacks) {
    this.callbacks = callbacks;
  }

  get running(): boolean {
    return this.isRunning;
  }

  get paused(): boolean {
    return this.isPaused;
  }

  getSnapshot(fallbackConfig?: WorkoutConfig): TimerSnapshot {
    const cfg = this.isRunning || this.isCompleted ? this.activeConfig : (fallbackConfig ?? this.activeConfig);
    const targetTotalTime = calculateTargetTotalTime(cfg);
    return {
      isRunning: this.isRunning,
      isPaused: this.isPaused,
      isCompleted: this.isCompleted,
      currentPhase: this.currentPhase,
      remainingTime: this.remainingTime,
      elapsedTotalTime: Math.min(this.elapsedTotalTime, targetTotalTime),
      targetTotalTime,
      currentRep: this.currentRep,
      totalReps: cfg.repetitions
    };
  }

  start(config: WorkoutConfig): void {
    if (this.isRunning && !this.isPaused) return;

    if (this.isPaused) {
      this.resume();
      return;
    }

    this.activeConfig = { ...config };
    this.isRunning = true;
    this.isPaused = false;
    this.isCompleted = false;
    this.currentRep = 0;
    this.elapsedTotalTime = 0;
    this.completedPhaseSeconds = 0;

    if (this.activeConfig.preWorkoutTime > 0) {
      this.startPhase('Pre-workout', this.activeConfig.preWorkoutTime);
    } else {
      this.startPhase('Work', this.activeConfig.workTime);
    }
  }

  pause(): void {
    if (!this.isRunning || this.isPaused || this.phaseEndTime === null) return;

    this.phaseRemainingMs = Math.max(0, this.phaseEndTime - Date.now());
    this.phaseEndTime = null;
    this.isPaused = true;
    this.clearInterval();
    this.callbacks.onUpdate(this.getSnapshot());
  }

  resume(): void {
    if (!this.isRunning || !this.isPaused) return;

    this.isPaused = false;
    this.phaseEndTime = Date.now() + this.phaseRemainingMs;
    this.startInterval();
    this.callbacks.onUpdate(this.getSnapshot());
  }

  reset(config?: WorkoutConfig): void {
    this.clearInterval();
    this.isRunning = false;
    this.isPaused = false;
    this.isCompleted = false;
    this.currentPhase = 'Ready';
    this.remainingTime = 0;
    this.elapsedTotalTime = 0;
    this.completedPhaseSeconds = 0;
    this.currentPhaseDuration = 0;
    this.phaseEndTime = null;
    this.phaseRemainingMs = 0;
    this.lastBeepSecond = null;
    this.currentRep = 0;
    if (config) {
      this.activeConfig = { ...config };
    }
    this.callbacks.onUpdate(this.getSnapshot(config));
  }

  tick(): void {
    if (!this.isRunning || this.isPaused || this.phaseEndTime === null) return;

    const remainingMs = Math.max(0, this.phaseEndTime - Date.now());
    this.phaseRemainingMs = remainingMs;

    const nextRemainingSec = Math.ceil(remainingMs / 1000);
    const phaseElapsedSec = Math.min(
      this.currentPhaseDuration,
      Math.floor((this.currentPhaseDuration * 1000 - remainingMs) / 1000)
    );
    this.elapsedTotalTime = this.completedPhaseSeconds + Math.max(0, phaseElapsedSec);

    if (nextRemainingSec !== this.remainingTime) {
      this.remainingTime = nextRemainingSec;
      if (this.remainingTime <= 3 && this.remainingTime > 0 && this.lastBeepSecond !== this.remainingTime) {
        this.lastBeepSecond = this.remainingTime;
        this.callbacks.onCountdownBeep(this.remainingTime);
      }
    }

    this.callbacks.onUpdate(this.getSnapshot());

    if (remainingMs <= 0) {
      this.clearInterval();
      this.completedPhaseSeconds += this.currentPhaseDuration;
      this.advancePhase();
    }
  }

  private startPhase(phase: TimerPhase, duration: number): void {
    this.currentPhase = phase;
    this.currentPhaseDuration = duration;
    this.remainingTime = duration;
    this.phaseRemainingMs = duration * 1000;
    this.phaseEndTime = Date.now() + this.phaseRemainingMs;
    this.lastBeepSecond = null;

    this.callbacks.onPhaseStart(phase);
    this.callbacks.onUpdate(this.getSnapshot());
    this.startInterval();
  }

  private advancePhase(): void {
    const next = getNextPhase({
      currentPhase: this.currentPhase,
      currentRep: this.currentRep,
      totalReps: this.activeConfig.repetitions,
      workTime: this.activeConfig.workTime,
      restTime: this.activeConfig.restTime
    });

    this.currentRep = next.nextRep;

    if (next.completed) {
      this.isRunning = false;
      this.isPaused = false;
      this.isCompleted = true;
      this.currentPhase = 'Workout Complete!';
      this.remainingTime = 0;
      this.phaseEndTime = null;
      this.phaseRemainingMs = 0;
      this.elapsedTotalTime = calculateTargetTotalTime(this.activeConfig);

      const snapshot = this.getSnapshot();
      this.callbacks.onComplete(snapshot);
      this.callbacks.onUpdate(snapshot);
      return;
    }

    this.startPhase(next.phase, next.duration);
  }

  private startInterval(): void {
    this.clearInterval();
    this.timerId = setInterval(() => this.tick(), 200);
  }

  private clearInterval(): void {
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }
}
