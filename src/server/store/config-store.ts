import fs from 'node:fs';
import type { BlockConfig, BreakConfig, WorkoutConfig, WorkoutStore } from '../../shared/types.ts';

export const DEFAULT_WORKOUT_NAME = 'Default';
export const DEFAULT_BLOCK: Readonly<BlockConfig> = Object.freeze({
  workTime: 90,
  restTime: 20,
  repetitions: 8
});
export const DEFAULT_GET_READY_TIME = 5;
export const DEFAULT_WORKOUT: Readonly<WorkoutConfig> = Object.freeze({
  preWorkoutTime: 10,
  getReadyTime: DEFAULT_GET_READY_TIME,
  beepSound: true,
  blocks: [{ ...DEFAULT_BLOCK }]
});

const FORBIDDEN_NAMES = new Set(['__proto__', 'constructor', 'prototype']);

export type NameValidationResult =
  | { valid: true; normalized: string }
  | { valid: false; error: string };

export type WorkoutValidationResult =
  | { valid: true; errors: []; normalized: WorkoutConfig }
  | { valid: false; errors: string[] };

export type StoreResult =
  | { ok: true; status: 200; store: WorkoutStore }
  | { ok: false; status: 400 | 404 | 409; errors: string[] };

export interface ConfigStore {
  loadStore(): WorkoutStore;
  saveWorkout(name: unknown, config: unknown): StoreResult;
  setActiveWorkout(name: unknown): StoreResult;
  renameWorkout(oldName: unknown, newName: unknown): StoreResult;
  deleteWorkout(name: unknown): StoreResult;
}

function isIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

export function validateWorkoutName(name: unknown): NameValidationResult {
  if (typeof name !== 'string') {
    return { valid: false, error: 'Workout name must be a string' };
  }
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    return { valid: false, error: 'Workout name cannot be empty' };
  }
  if (trimmed.length > 60) {
    return { valid: false, error: 'Workout name must be 60 characters or fewer' };
  }
  if (FORBIDDEN_NAMES.has(trimmed)) {
    return { valid: false, error: 'Invalid workout name' };
  }
  return { valid: true, normalized: trimmed };
}

function validateBreakAfter(
  raw: unknown,
  blockIndex: number
): { valid: true; normalized: BreakConfig } | { valid: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, error: `Block ${blockIndex + 1} must specify a breakAfter configuration` };
  }
  const record = raw as Record<string, unknown>;
  if (record.mode === 'manual') {
    return { valid: true, normalized: { mode: 'manual' } };
  }
  if (record.mode === 'timed') {
    if (!isIntInRange(record.duration, 1, 86400)) {
      return {
        valid: false,
        error: `Block ${blockIndex + 1} timed break duration must be an integer between 1 and 86400`
      };
    }
    return { valid: true, normalized: { mode: 'timed', duration: record.duration } };
  }
  return {
    valid: false,
    error: `Block ${blockIndex + 1} breakAfter.mode must be "timed" or "manual"`
  };
}

function validateBlock(
  rawBlock: unknown,
  index: number,
  isLastBlock: boolean
): { valid: true; normalized: BlockConfig } | { valid: false; errors: string[] } {
  const errors: string[] = [];
  if (!rawBlock || typeof rawBlock !== 'object' || Array.isArray(rawBlock)) {
    return { valid: false, errors: [`Block ${index + 1} must be an object`] };
  }

  const b = rawBlock as Record<string, unknown>;
  if (!isIntInRange(b.workTime, 1, 86400)) {
    errors.push(`Block ${index + 1} workTime must be an integer between 1 and 86400`);
  }
  if (!isIntInRange(b.restTime, 1, 86400)) {
    errors.push(`Block ${index + 1} restTime must be an integer between 1 and 86400`);
  }
  if (!isIntInRange(b.repetitions, 1, 1000)) {
    errors.push(`Block ${index + 1} repetitions must be an integer between 1 and 1000`);
  }

  let trimmedLabel: string | undefined;
  if (b.label !== undefined) {
    if (typeof b.label !== 'string') {
      errors.push(`Block ${index + 1} label must be a string`);
    } else {
      const trimmed = b.label.trim();
      if (trimmed.length > 60) {
        errors.push(`Block ${index + 1} label must be 60 characters or fewer`);
      } else if (trimmed.length > 0) {
        trimmedLabel = trimmed;
      }
    }
  }

  let breakAfter: BreakConfig | undefined;
  if (!isLastBlock) {
    const breakCheck = validateBreakAfter(b.breakAfter, index);
    if (!breakCheck.valid) {
      errors.push(breakCheck.error);
    } else {
      breakAfter = breakCheck.normalized;
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const normalized: BlockConfig = {
    workTime: b.workTime as number,
    restTime: b.restTime as number,
    repetitions: b.repetitions as number
  };
  if (trimmedLabel !== undefined) {
    normalized.label = trimmedLabel;
  }
  if (breakAfter !== undefined) {
    normalized.breakAfter = breakAfter;
  }
  return { valid: true, normalized };
}

export function validateWorkoutConfig(config: unknown): WorkoutValidationResult {
  const errors: string[] = [];
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    return { valid: false, errors: ['Workout config must be an object'] };
  }

  const record = config as Record<string, unknown>;
  const { preWorkoutTime, getReadyTime, beepSound, blocks } = record;

  if (!isIntInRange(preWorkoutTime, 0, 86400)) {
    errors.push('preWorkoutTime must be an integer between 0 and 86400');
  }
  const normalizedGetReadyTime = getReadyTime === undefined ? DEFAULT_GET_READY_TIME : getReadyTime;
  if (!isIntInRange(normalizedGetReadyTime, 0, 86400)) {
    errors.push('getReadyTime must be an integer between 0 and 86400');
  }
  if (typeof beepSound !== 'boolean') {
    errors.push('beepSound must be a boolean');
  }
  if (!Array.isArray(blocks) || blocks.length < 1 || blocks.length > 50) {
    errors.push('blocks must be an array with 1 to 50 blocks');
    return { valid: false, errors };
  }

  const normalizedBlocks: BlockConfig[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const blockCheck = validateBlock(blocks[i], i, i === blocks.length - 1);
    if (!blockCheck.valid) {
      errors.push(...blockCheck.errors);
    } else {
      normalizedBlocks.push(blockCheck.normalized);
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    normalized: {
      preWorkoutTime: preWorkoutTime as number,
      getReadyTime: normalizedGetReadyTime as number,
      beepSound: beepSound as boolean,
      blocks: normalizedBlocks
    }
  };
}

function createDefaultStore(): WorkoutStore {
  return {
    activeWorkout: DEFAULT_WORKOUT_NAME,
    workouts: {
      [DEFAULT_WORKOUT_NAME]: {
        preWorkoutTime: DEFAULT_WORKOUT.preWorkoutTime,
        getReadyTime: DEFAULT_WORKOUT.getReadyTime,
        beepSound: DEFAULT_WORKOUT.beepSound,
        blocks: [{ ...DEFAULT_BLOCK }]
      }
    }
  };
}

function migrateLegacyFlatWorkout(raw: Record<string, unknown>): WorkoutConfig {
  const candidate: WorkoutConfig = {
    preWorkoutTime: isIntInRange(raw.preWorkoutTime, 0, 86400)
      ? raw.preWorkoutTime
      : DEFAULT_WORKOUT.preWorkoutTime,
    getReadyTime: DEFAULT_GET_READY_TIME,
    beepSound: typeof raw.beepSound === 'boolean' ? raw.beepSound : DEFAULT_WORKOUT.beepSound,
    blocks: [
      {
        workTime: isIntInRange(raw.workTime, 1, 86400) ? raw.workTime : DEFAULT_BLOCK.workTime,
        restTime: isIntInRange(raw.restTime, 1, 86400) ? raw.restTime : DEFAULT_BLOCK.restTime,
        repetitions: isIntInRange(raw.repetitions, 1, 1000)
          ? raw.repetitions
          : DEFAULT_BLOCK.repetitions
      }
    ]
  };
  const check = validateWorkoutConfig(candidate);
  return check.valid ? check.normalized : createDefaultStore().workouts[DEFAULT_WORKOUT_NAME];
}

export function normalizeStore(raw: unknown): { store: WorkoutStore; migrated: boolean } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { store: createDefaultStore(), migrated: false };
  }

  const record = raw as Record<string, unknown>;

  // Legacy v0 flat config: { preWorkoutTime, workTime, restTime, repetitions, beepSound }
  if (!record.workouts && !record.presets && Object.prototype.hasOwnProperty.call(record, 'workTime')) {
    return {
      store: {
        activeWorkout: DEFAULT_WORKOUT_NAME,
        workouts: {
          [DEFAULT_WORKOUT_NAME]: migrateLegacyFlatWorkout(record)
        }
      },
      migrated: true
    };
  }

  // Legacy v1 presets config: { activePreset, presets: { name: flatConfig } }
  if (!record.workouts && record.presets && typeof record.presets === 'object' && !Array.isArray(record.presets)) {
    const migratedWorkouts: Record<string, WorkoutConfig> = {};
    for (const [name, preset] of Object.entries(record.presets as Record<string, unknown>)) {
      const nameCheck = validateWorkoutName(name);
      if (nameCheck.valid && preset && typeof preset === 'object' && !Array.isArray(preset)) {
        migratedWorkouts[nameCheck.normalized] = migrateLegacyFlatWorkout(preset as Record<string, unknown>);
      }
    }
    const names = Object.keys(migratedWorkouts);
    if (names.length === 0) {
      return { store: createDefaultStore(), migrated: true };
    }
    const activeWorkout =
      typeof record.activePreset === 'string' &&
      Object.prototype.hasOwnProperty.call(migratedWorkouts, record.activePreset)
        ? record.activePreset
        : names[0];
    return {
      store: { activeWorkout, workouts: migratedWorkouts },
      migrated: true
    };
  }

  // Current v2 format: { activeWorkout, workouts }
  const workouts: Record<string, WorkoutConfig> = Object.create(null);
  if (record.workouts && typeof record.workouts === 'object' && !Array.isArray(record.workouts)) {
    for (const [name, cfg] of Object.entries(record.workouts as Record<string, unknown>)) {
      const nameCheck = validateWorkoutName(name);
      const cfgCheck = validateWorkoutConfig(cfg);
      if (nameCheck.valid && cfgCheck.valid) {
        workouts[nameCheck.normalized] = cfgCheck.normalized;
      }
    }
  }

  const workoutNames = Object.keys(workouts);
  if (workoutNames.length === 0) {
    return { store: createDefaultStore(), migrated: false };
  }

  const activeWorkout =
    typeof record.activeWorkout === 'string' &&
    Object.prototype.hasOwnProperty.call(workouts, record.activeWorkout)
      ? record.activeWorkout
      : workoutNames[0];

  const plainWorkouts: Record<string, WorkoutConfig> = {};
  for (const key of workoutNames) {
    plainWorkouts[key] = workouts[key];
  }

  return {
    store: {
      activeWorkout,
      workouts: plainWorkouts
    },
    migrated: false
  };
}

export function createConfigStore(configFile: string): ConfigStore {
  function saveStore(store: WorkoutStore): void {
    fs.writeFileSync(configFile, JSON.stringify(store, null, 2) + '\n', 'utf8');
  }

  function loadStore(): WorkoutStore {
    try {
      if (fs.existsSync(configFile)) {
        const raw: unknown = JSON.parse(fs.readFileSync(configFile, 'utf8'));
        const { store, migrated } = normalizeStore(raw);
        if (migrated) {
          saveStore(store);
        }
        return store;
      }
    } catch (err) {
      console.error('Error loading config:', err);
    }
    return createDefaultStore();
  }

  function saveWorkout(name: unknown, config: unknown): StoreResult {
    const nameCheck = validateWorkoutName(name);
    const errors: string[] = [];
    if (!nameCheck.valid) errors.push(nameCheck.error);
    const cfgCheck = validateWorkoutConfig(config);
    if (!cfgCheck.valid) errors.push(...cfgCheck.errors);
    if (!nameCheck.valid || !cfgCheck.valid) {
      return { ok: false, status: 400, errors };
    }

    const store = loadStore();
    store.workouts[nameCheck.normalized] = cfgCheck.normalized;
    store.activeWorkout = nameCheck.normalized;
    saveStore(store);
    return { ok: true, status: 200, store };
  }

  function setActiveWorkout(name: unknown): StoreResult {
    const nameCheck = validateWorkoutName(name);
    if (!nameCheck.valid) {
      return { ok: false, status: 400, errors: [nameCheck.error] };
    }
    const store = loadStore();
    if (!Object.prototype.hasOwnProperty.call(store.workouts, nameCheck.normalized)) {
      return { ok: false, status: 404, errors: [`Workout "${nameCheck.normalized}" not found`] };
    }
    store.activeWorkout = nameCheck.normalized;
    saveStore(store);
    return { ok: true, status: 200, store };
  }

  function renameWorkout(oldName: unknown, newName: unknown): StoreResult {
    const oldCheck = validateWorkoutName(oldName);
    const newCheck = validateWorkoutName(newName);
    const errors: string[] = [];
    if (!oldCheck.valid) errors.push(oldCheck.error);
    if (!newCheck.valid) errors.push(newCheck.error);
    if (!oldCheck.valid || !newCheck.valid) {
      return { ok: false, status: 400, errors };
    }

    const from = oldCheck.normalized;
    const to = newCheck.normalized;

    if (from === to) {
      return {
        ok: false,
        status: 400,
        errors: ['New workout name must be different from the current name']
      };
    }

    const store = loadStore();
    if (!Object.prototype.hasOwnProperty.call(store.workouts, from)) {
      return { ok: false, status: 404, errors: [`Workout "${from}" not found`] };
    }
    if (Object.prototype.hasOwnProperty.call(store.workouts, to)) {
      return { ok: false, status: 409, errors: [`Workout "${to}" already exists`] };
    }

    const renamedWorkouts: Record<string, WorkoutConfig> = {};
    for (const [key, value] of Object.entries(store.workouts)) {
      renamedWorkouts[key === from ? to : key] = value;
    }

    store.workouts = renamedWorkouts;
    if (store.activeWorkout === from) {
      store.activeWorkout = to;
    }
    saveStore(store);
    return { ok: true, status: 200, store };
  }

  function deleteWorkout(name: unknown): StoreResult {
    const nameCheck = validateWorkoutName(name);
    if (!nameCheck.valid) {
      return { ok: false, status: 400, errors: [nameCheck.error] };
    }
    const store = loadStore();
    if (!Object.prototype.hasOwnProperty.call(store.workouts, nameCheck.normalized)) {
      return { ok: false, status: 404, errors: [`Workout "${nameCheck.normalized}" not found`] };
    }
    const remainingNames = Object.keys(store.workouts).filter((k) => k !== nameCheck.normalized);
    if (remainingNames.length === 0) {
      return { ok: false, status: 400, errors: ['Cannot delete the last remaining workout'] };
    }
    delete store.workouts[nameCheck.normalized];
    if (store.activeWorkout === nameCheck.normalized) {
      store.activeWorkout = remainingNames[0];
    }
    saveStore(store);
    return { ok: true, status: 200, store };
  }

  return {
    loadStore,
    saveWorkout,
    setActiveWorkout,
    renameWorkout,
    deleteWorkout
  };
}
