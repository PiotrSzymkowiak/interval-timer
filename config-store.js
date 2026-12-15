const fs = require('fs');

const DEFAULT_PRESET_NAME = 'Default';
const DEFAULT_WORKOUT = Object.freeze({
  preWorkoutTime: 10,
  workTime: 90,
  restTime: 20,
  repetitions: 8,
  beepSound: true
});

const FORBIDDEN_NAMES = new Set(['__proto__', 'constructor', 'prototype']);

function validatePresetName(name) {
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

function validateWorkoutConfig(config) {
  const errors = [];
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    return { valid: false, errors: ['Config must be an object'] };
  }

  const { preWorkoutTime, workTime, restTime, repetitions, beepSound } = config;

  if (!Number.isInteger(preWorkoutTime) || preWorkoutTime < 0 || preWorkoutTime > 86400) {
    errors.push('preWorkoutTime must be an integer between 0 and 86400');
  }
  if (!Number.isInteger(workTime) || workTime < 1 || workTime > 86400) {
    errors.push('workTime must be an integer between 1 and 86400');
  }
  if (!Number.isInteger(restTime) || restTime < 1 || restTime > 86400) {
    errors.push('restTime must be an integer between 1 and 86400');
  }
  if (!Number.isInteger(repetitions) || repetitions < 1 || repetitions > 1000) {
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
      preWorkoutTime,
      workTime,
      restTime,
      repetitions,
      beepSound
    }
  };
}

function createDefaultStore() {
  return {
    activePreset: DEFAULT_PRESET_NAME,
    presets: {
      [DEFAULT_PRESET_NAME]: { ...DEFAULT_WORKOUT }
    }
  };
}

function normalizeStore(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { store: createDefaultStore(), migrated: false };
  }

  // Legacy flat config format: { preWorkoutTime, workTime, restTime, repetitions, beepSound }
  if (!raw.presets && Object.prototype.hasOwnProperty.call(raw, 'workTime')) {
    const merged = {
      preWorkoutTime: Number.isInteger(raw.preWorkoutTime) ? raw.preWorkoutTime : DEFAULT_WORKOUT.preWorkoutTime,
      workTime: Number.isInteger(raw.workTime) ? raw.workTime : DEFAULT_WORKOUT.workTime,
      restTime: Number.isInteger(raw.restTime) ? raw.restTime : DEFAULT_WORKOUT.restTime,
      repetitions: Number.isInteger(raw.repetitions) ? raw.repetitions : DEFAULT_WORKOUT.repetitions,
      beepSound: typeof raw.beepSound === 'boolean' ? raw.beepSound : DEFAULT_WORKOUT.beepSound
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

  const presets = Object.create(null);
  if (raw.presets && typeof raw.presets === 'object' && !Array.isArray(raw.presets)) {
    for (const [name, cfg] of Object.entries(raw.presets)) {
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
    typeof raw.activePreset === 'string' && Object.prototype.hasOwnProperty.call(presets, raw.activePreset)
      ? raw.activePreset
      : presetNames[0];

  // Convert null-prototype object back to plain object for JSON serialization
  const plainPresets = {};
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

function createConfigStore(configFile) {
  function saveStore(store) {
    fs.writeFileSync(configFile, JSON.stringify(store, null, 2) + '\n', 'utf8');
  }

  function loadStore() {
    try {
      if (fs.existsSync(configFile)) {
        const raw = JSON.parse(fs.readFileSync(configFile, 'utf8'));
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

  function savePreset(name, config) {
    const nameCheck = validatePresetName(name);
    const errors = [];
    if (!nameCheck.valid) {
      errors.push(nameCheck.error);
    }
    const cfgCheck = validateWorkoutConfig(config);
    if (!cfgCheck.valid) {
      errors.push(...cfgCheck.errors);
    }
    if (errors.length > 0) {
      return { ok: false, status: 400, errors };
    }

    const store = loadStore();
    store.presets[nameCheck.normalized] = cfgCheck.normalized;
    store.activePreset = nameCheck.normalized;
    saveStore(store);
    return { ok: true, status: 200, store };
  }

  function setActivePreset(name) {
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

  function deletePreset(name) {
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

  function renamePreset(oldName, newName) {
    const oldCheck = validatePresetName(oldName);
    const newCheck = validatePresetName(newName);
    const errors = [];
    if (!oldCheck.valid) errors.push(oldCheck.error);
    if (!newCheck.valid) errors.push(newCheck.error);
    if (errors.length > 0) {
      return { ok: false, status: 400, errors };
    }

    const from = oldCheck.normalized;
    const to = newCheck.normalized;

    if (from === to) {
      return { ok: false, status: 400, errors: ['New preset name must be different from the current name'] };
    }

    const store = loadStore();
    if (!Object.prototype.hasOwnProperty.call(store.presets, from)) {
      return { ok: false, status: 404, errors: [`Preset "${from}" not found`] };
    }
    if (Object.prototype.hasOwnProperty.call(store.presets, to)) {
      return { ok: false, status: 409, errors: [`Preset "${to}" already exists`] };
    }

    // Preserve key order so the dropdown doesn't jump around
    const renamedPresets = {};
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

  return {
    loadStore,
    savePreset,
    setActivePreset,
    deletePreset,
    renamePreset
  };
}

module.exports = {
  DEFAULT_PRESET_NAME,
  DEFAULT_WORKOUT,
  validatePresetName,
  validateWorkoutConfig,
  normalizeStore,
  createConfigStore
};
