import fs from 'node:fs';
import type { PresetStore, WorkoutConfig } from '../../shared/types.ts';

export const DEFAULT_PRESET_NAME = 'Default';
export const DEFAULT_WORKOUT: Readonly<WorkoutConfig> = Object.freeze({
  preWorkoutTime: 10,
  workTime: 90,
  restTime: 20,
  repetitions: 8,
  beepSound: true
});

const FORBIDDEN_NAMES = new Set(['__proto__', 'constructor', 'prototype']);

export type NameValidationResult =
  | { valid: true; normalized: string }
  | { valid: false; error: string };

export type WorkoutValidationResult =
  | { valid: true; errors: []; normalized: WorkoutConfig }
  | { valid: false; errors: string[] };

export type StoreResult =
  | { ok: true; status: 200; store: PresetStore }
  | { ok: false; status: 400 | 404 | 409; errors: string[] };

export interface ConfigStore {
  loadStore(): PresetStore;
  savePreset(name: unknown, config: unknown): StoreResult;
  setActivePreset(name: unknown): StoreResult;
  renamePreset(oldName: unknown, newName: unknown): StoreResult;
  deletePreset(name: unknown): StoreResult;
}

export function validatePresetName(name: unknown): NameValidationResult {
  if (typeof name !== 'string') {
    return { valid: false, error: 'Preset name must be a string' };
  }
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    return { valid: false, error: 'Preset name cannot be empty' };
  }
  if (trimmed.length > 60) {
    return { valid: false, error: 'Preset name must be 60 characters or fewer' };
  }
  if (FORBIDDEN_NAMES.has(trimmed)) {
    return { valid: false, error: 'Invalid preset name' };
  }
  return { valid: true, normalized: trimmed };
}

export function validateWorkoutConfig(config: unknown): WorkoutValidationResult {
  const errors: string[] = [];
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    return { valid: false, errors: ['Config must be an object'] };
  }

  const record = config as Record<string, unknown>;
  const { preWorkoutTime, workTime, restTime, repetitions, beepSound } = record;

  if (typeof preWorkoutTime !== 'number' || !Number.isInteger(preWorkoutTime) || preWorkoutTime < 0 || preWorkoutTime > 86400) {
    errors.push('preWorkoutTime must be an integer between 0 and 86400');
  }
  if (typeof workTime !== 'number' || !Number.isInteger(workTime) || workTime < 1 || workTime > 86400) {
    errors.push('workTime must be an integer between 1 and 86400');
  }
  if (typeof restTime !== 'number' || !Number.isInteger(restTime) || restTime < 1 || restTime > 86400) {
    errors.push('restTime must be an integer between 1 and 86400');
  }
  if (typeof repetitions !== 'number' || !Number.isInteger(repetitions) || repetitions < 1 || repetitions > 1000) {
    errors.push('repetitions must be an integer between 1 and 1000');
  }
  if (typeof beepSound !== 'boolean') {
    errors.push('beepSound must be a boolean');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    normalized: {
      preWorkoutTime: preWorkoutTime as number,
      workTime: workTime as number,
      restTime: restTime as number,
      repetitions: repetitions as number,
      beepSound: beepSound as boolean
    }
  };
}

function createDefaultStore(): PresetStore {
  return {
    activePreset: DEFAULT_PRESET_NAME,
    presets: {
      [DEFAULT_PRESET_NAME]: { ...DEFAULT_WORKOUT }
    }
  };
}

export function normalizeStore(raw: unknown): { store: PresetStore; migrated: boolean } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { store: createDefaultStore(), migrated: false };
  }

  const record = raw as Record<string, unknown>;

  // Legacy flat config format: { preWorkoutTime, workTime, restTime, repetitions, beepSound }
  if (!record.presets && Object.prototype.hasOwnProperty.call(record, 'workTime')) {
    const merged: WorkoutConfig = {
      preWorkoutTime:
        typeof record.preWorkoutTime === 'number' && Number.isInteger(record.preWorkoutTime)
          ? record.preWorkoutTime
          : DEFAULT_WORKOUT.preWorkoutTime,
      workTime:
        typeof record.workTime === 'number' && Number.isInteger(record.workTime)
          ? record.workTime
          : DEFAULT_WORKOUT.workTime,
      restTime:
        typeof record.restTime === 'number' && Number.isInteger(record.restTime)
          ? record.restTime
          : DEFAULT_WORKOUT.restTime,
      repetitions:
        typeof record.repetitions === 'number' && Number.isInteger(record.repetitions)
          ? record.repetitions
          : DEFAULT_WORKOUT.repetitions,
      beepSound:
        typeof record.beepSound === 'boolean' ? record.beepSound : DEFAULT_WORKOUT.beepSound
    };
    const check = validateWorkoutConfig(merged);
    return {
      store: {
        activePreset: DEFAULT_PRESET_NAME,
        presets: {
          [DEFAULT_PRESET_NAME]: check.valid ? check.normalized : { ...DEFAULT_WORKOUT }
        }
      },
      migrated: true
    };
  }

  const presets: Record<string, WorkoutConfig> = Object.create(null);
  if (record.presets && typeof record.presets === 'object' && !Array.isArray(record.presets)) {
    for (const [name, cfg] of Object.entries(record.presets as Record<string, unknown>)) {
      const nameCheck = validatePresetName(name);
      const cfgCheck = validateWorkoutConfig(cfg);
      if (nameCheck.valid && cfgCheck.valid) {
        presets[nameCheck.normalized] = cfgCheck.normalized;
      }
    }
  }

  const presetNames = Object.keys(presets);
  if (presetNames.length === 0) {
    return { store: createDefaultStore(), migrated: false };
  }

  const activePreset =
    typeof record.activePreset === 'string' &&
    Object.prototype.hasOwnProperty.call(presets, record.activePreset)
      ? record.activePreset
      : presetNames[0];

  const plainPresets: Record<string, WorkoutConfig> = {};
  for (const key of presetNames) {
    plainPresets[key] = presets[key];
  }

  return {
    store: {
      activePreset,
      presets: plainPresets
    },
    migrated: false
  };
}

export function createConfigStore(configFile: string): ConfigStore {
  function saveStore(store: PresetStore): void {
    fs.writeFileSync(configFile, JSON.stringify(store, null, 2) + '\n', 'utf8');
  }

  function loadStore(): PresetStore {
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

  function savePreset(name: unknown, config: unknown): StoreResult {
    const nameCheck = validatePresetName(name);
    const errors: string[] = [];
    if (!nameCheck.valid) {
      errors.push(nameCheck.error);
    }
    const cfgCheck = validateWorkoutConfig(config);
    if (!cfgCheck.valid) {
      errors.push(...cfgCheck.errors);
    }
    if (!nameCheck.valid || !cfgCheck.valid) {
      return { ok: false, status: 400, errors };
    }

    const store = loadStore();
    store.presets[nameCheck.normalized] = cfgCheck.normalized;
    store.activePreset = nameCheck.normalized;
    saveStore(store);
    return { ok: true, status: 200, store };
  }

  function setActivePreset(name: unknown): StoreResult {
    const nameCheck = validatePresetName(name);
    if (!nameCheck.valid) {
      return { ok: false, status: 400, errors: [nameCheck.error] };
    }
    const store = loadStore();
    if (!Object.prototype.hasOwnProperty.call(store.presets, nameCheck.normalized)) {
      return { ok: false, status: 404, errors: [`Preset "${nameCheck.normalized}" not found`] };
    }
    store.activePreset = nameCheck.normalized;
    saveStore(store);
    return { ok: true, status: 200, store };
  }

  function renamePreset(oldName: unknown, newName: unknown): StoreResult {
    const oldCheck = validatePresetName(oldName);
    const newCheck = validatePresetName(newName);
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
        errors: ['New preset name must be different from the current name']
      };
    }

    const store = loadStore();
    if (!Object.prototype.hasOwnProperty.call(store.presets, from)) {
      return { ok: false, status: 404, errors: [`Preset "${from}" not found`] };
    }
    if (Object.prototype.hasOwnProperty.call(store.presets, to)) {
      return { ok: false, status: 409, errors: [`Preset "${to}" already exists`] };
    }

    // Preserve key order so the dropdown doesn't jump around
    const renamedPresets: Record<string, WorkoutConfig> = {};
    for (const [key, value] of Object.entries(store.presets)) {
      renamedPresets[key === from ? to : key] = value;
    }

    store.presets = renamedPresets;
    if (store.activePreset === from) {
      store.activePreset = to;
    }
    saveStore(store);
    return { ok: true, status: 200, store };
  }

  function deletePreset(name: unknown): StoreResult {
    const nameCheck = validatePresetName(name);
    if (!nameCheck.valid) {
      return { ok: false, status: 400, errors: [nameCheck.error] };
    }
    const store = loadStore();
    if (!Object.prototype.hasOwnProperty.call(store.presets, nameCheck.normalized)) {
      return { ok: false, status: 404, errors: [`Preset "${nameCheck.normalized}" not found`] };
    }
    const remainingNames = Object.keys(store.presets).filter((k) => k !== nameCheck.normalized);
    if (remainingNames.length === 0) {
      return { ok: false, status: 400, errors: ['Cannot delete the last remaining preset'] };
    }
    delete store.presets[nameCheck.normalized];
    if (store.activePreset === nameCheck.normalized) {
      store.activePreset = remainingNames[0];
    }
    saveStore(store);
    return { ok: true, status: 200, store };
  }

  return {
    loadStore,
    savePreset,
    setActivePreset,
    renamePreset,
    deletePreset
  };
}
