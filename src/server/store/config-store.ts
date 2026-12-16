import fs from 'node:fs';
import type { BlockConfig, BreakConfig, WorkoutConfig, WorkoutStore } from '../../shared/types.ts';

export const DEFAULT_WORKOUT_NAME = 'Default';
export const DEFAULT_BLOCK: Readonly<BlockConfig> = Object.freeze({
  workTime: 90,
  restTime: 20,
  repetitions: 8
});
export const DEFAULT_WORKOUT: Readonly<WorkoutConfig> = Object.freeze({
  preWorkoutTime: 10,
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
    return { valid: false, error: `Block ${blockIndex + 1} must specify a breakAfter transition` };
  }
  const record = raw as Record<string, unknown>;
  if (record.mode === 'manual') {
    return { valid: true, normalized: { mode: 'manual' } };
  }
  if (record.mode === 'timed') {
    if (
      typeof record.duration !== 'number' ||
      !Number.isInteger(record.duration) ||
      record.duration < 1 ||
      record.duration > 86400
    ) {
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

export function validateWorkoutConfig(config: unknown): WorkoutValidationResult {
  const errors: string[] = [];
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    return { valid: false, errors: ['Workout config must be an object'] };
  }

  const record = config as Record<string, unknown>;
  const { preWorkoutTime, beepSound, blocks } = record;

  if (
    typeof preWorkoutTime !== 'number' ||
    !Number.isInteger(preWorkoutTime) ||
    preWorkoutTime < 0 ||
    preWorkoutTime > 86400
  ) {
    errors.push('preWorkoutTime must be an integer between 0 and 86400');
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
    const rawBlock = blocks[i];
    if (!rawBlock || typeof rawBlock !== 'object' || Array.isArray(rawBlock)) {
      errors.push(`Block ${i + 1} must be an object`);
      continue;
    }
    const b = rawBlock as Record<string, unknown>;
    if (typeof b.workTime !== 'number' || !Number.isInteger(b.workTime) || b.workTime < 1 || b.workTime > 86400) {
      errors.push(`Block ${i + 1} workTime must be an integer between 1 and 86400`);
    }
    if (typeof b.restTime !== 'number' || !Number.isInteger(b.restTime) || b.restTime < 1 || b.restTime > 86400) {
      errors.push(`Block ${i + 1} restTime must be an integer between 1 and 86400`);
    }
    if (
      typeof b.repetitions !== 'number' ||
      !Number.isInteger(b.repetitions) ||
      b.repetitions < 1 ||
      b.repetitions > 1000
    ) {
      errors.push(`Block ${i + 1} repetitions must be an integer between 1 and 1000`);
    }

    let trimmedLabel: string | undefined;
    if (b.label !== undefined) {
      if (typeof b.label !== 'string') {
        errors.push(`Block ${i + 1} label must be a string`);
      } else {
        const trimmed = b.label.trim();
        if (trimmed.length > 60) {
          errors.push(`Block ${i + 1} label must be 60 characters or fewer`);
        } else if (trimmed.length > 0) {
          trimmedLabel = trimmed;
        }
      }
    }

    const isLastBlock = i === blocks.length - 1;
    let breakAfter: BreakConfig | undefined;
    if (!isLastBlock) {
      const breakCheck = validateBreakAfter(b.breakAfter, i);
      if (!breakCheck.valid) {
        errors.push(breakCheck.error);
      } else {
        breakAfter = breakCheck.normalized;
      }
    }

    const normalizedBlock: BlockConfig = {
      workTime: b.workTime as number,
      restTime: b.restTime as number,
      repetitions: b.repetitions as number
    };
    if (trimmedLabel !== undefined) {
      normalizedBlock.label = trimmedLabel;
    }
    if (breakAfter !== undefined) {
      normalizedBlock.breakAfter = breakAfter;
    }
    normalizedBlocks.push(normalizedBlock);
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    normalized: {
      preWorkoutTime: preWorkoutTime as number,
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
        beepSound: DEFAULT_WORKOUT.beepSound,
        blocks: [{ ...DEFAULT_BLOCK }]
      }
    }
  };
}

function migrateLegacyFlatWorkout(raw: Record<string, unknown>): WorkoutConfig {
  const candidate: WorkoutConfig = {
    preWorkoutTime:
      typeof raw.preWorkoutTime === 'number' && Number.isInteger(raw.preWorkoutTime)
        ? raw.preWorkoutTime
        : DEFAULT_WORKOUT.preWorkoutTime,
    beepSound: typeof raw.beepSound === 'boolean' ? raw.beepSound : DEFAULT_WORKOUT.beepSound,
    blocks: [
      {
        workTime:
          typeof raw.workTime === 'number' && Number.isInteger(raw.workTime)
            ? raw.workTime
            : DEFAULT_BLOCK.workTime,
        restTime:
          typeof raw.restTime === 'number' && Number.isInteger(raw.restTime)
            ? raw.restTime
            : DEFAULT_BLOCK.restTime,
        repetitions:
          typeof raw.repetitions === 'number' && Number.isInteger(raw.repetitions)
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
