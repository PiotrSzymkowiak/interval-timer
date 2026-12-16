export interface WorkoutConfig {
  preWorkoutTime: number;
  workTime: number;
  restTime: number;
  repetitions: number;
  beepSound: boolean;
}

export interface PresetStore {
  activePreset: string;
  presets: Record<string, WorkoutConfig>;
}

export type TimerPhase = 'Ready' | 'Pre-workout' | 'Work' | 'Rest' | 'Workout Complete!';

export interface PhaseTransition {
  phase: TimerPhase;
  duration: number;
  nextRep: number;
  completed: boolean;
}

export interface ApiSuccessResponse extends PresetStore {
  success: true;
}

export interface ApiErrorResponse {
  success: false;
  errors?: string[];
  error?: string;
}

export type ApiResponse = ApiSuccessResponse | ApiErrorResponse;
