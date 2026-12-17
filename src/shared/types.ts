export type BreakConfig =
  | { mode: 'timed'; duration: number }
  | { mode: 'manual' };

export interface BlockConfig {
  label?: string;
  workTime: number;
  restTime: number;
  repetitions: number;
  breakAfter?: BreakConfig;
}

export interface WorkoutConfig {
  preWorkoutTime: number;
  getReadyTime: number;
  beepSound: boolean;
  blocks: BlockConfig[];
}

export interface WorkoutStore {
  activeWorkout: string;
  workouts: Record<string, WorkoutConfig>;
}

export type TimerPhase = 'Ready' | 'Pre-workout' | 'Get Ready' | 'Work' | 'Rest' | 'Break' | 'Workout Complete!';

export interface PhaseTransition {
  phase: TimerPhase;
  duration: number;
  breakMode: 'timed' | 'manual' | null;
  nextBlockIndex: number;
  nextRep: number;
  completed: boolean;
}

export interface ApiSuccessResponse extends WorkoutStore {
  success: true;
}

export interface ApiErrorResponse {
  success: false;
  errors?: string[];
  error?: string;
}

export type ApiResponse = ApiSuccessResponse | ApiErrorResponse;
