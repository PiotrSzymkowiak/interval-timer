import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import {
  createConfigStore,
  validatePresetName,
  validateWorkoutConfig
} from '../src/server/store/config-store.ts';
import { createApp } from '../src/server/app.ts';
import type { PresetStore } from '../src/shared/types.ts';

function makeTempConfigPath(): { dir: string; file: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'interval-timer-test-'));
  return { dir, file: path.join(dir, 'config.json') };
}

test('validateWorkoutConfig rejects invalid types and out-of-range values', () => {
  assert.equal(validateWorkoutConfig(null).valid, false);
  assert.equal(
    validateWorkoutConfig({
      preWorkoutTime: -1,
      workTime: 0,
      restTime: 1.5,
      repetitions: '8',
      beepSound: 'true'
    }).valid,
    false
  );
  const ok = validateWorkoutConfig({
    preWorkoutTime: 10,
    workTime: 90,
    restTime: 20,
    repetitions: 8,
    beepSound: true,
    extraIgnored: 'nope'
  });
  assert.equal(ok.valid, true);
  if (ok.valid) {
    assert.deepEqual(ok.normalized, {
      preWorkoutTime: 10,
      workTime: 90,
      restTime: 20,
      repetitions: 8,
      beepSound: true
    });
  }
});

test('validatePresetName rejects empty, oversized, and prototype-pollution names', () => {
  assert.equal(validatePresetName('').valid, false);
  assert.equal(validatePresetName('   ').valid, false);
  assert.equal(validatePresetName('__proto__').valid, false);
  assert.equal(validatePresetName('a'.repeat(61)).valid, false);
  assert.deepEqual(validatePresetName('  Tabata  '), { valid: true, normalized: 'Tabata' });
});

test('auto-migrates legacy flat config.json into Default preset', () => {
  const { dir, file } = makeTempConfigPath();
  try {
    fs.writeFileSync(
      file,
      JSON.stringify({
        preWorkoutTime: 5,
        workTime: 45,
        restTime: 15,
        repetitions: 6,
        beepSound: false
      }),
      'utf8'
    );

    const store = createConfigStore(file);
    const loaded = store.loadStore();
    assert.equal(loaded.activePreset, 'Default');
    assert.deepEqual(loaded.presets.Default, {
      preWorkoutTime: 5,
      workTime: 45,
      restTime: 15,
      repetitions: 6,
      beepSound: false
    });

    const persisted = JSON.parse(fs.readFileSync(file, 'utf8')) as PresetStore;
    assert.equal(persisted.activePreset, 'Default');
    assert.ok(persisted.presets.Default);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Express preset API supports create, switch active, rename, delete, and protects last preset', async () => {
  const { dir, file } = makeTempConfigPath();
  const app = createApp(file);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    let res = await fetch(`${baseUrl}/api/config`);
    assert.equal(res.status, 200);
    let body = (await res.json()) as PresetStore;
    assert.equal(body.activePreset, 'Default');
    assert.deepEqual(Object.keys(body.presets), ['Default']);

    // Cannot delete last remaining preset
    res = await fetch(`${baseUrl}/api/config/presets/Default`, { method: 'DELETE' });
    assert.equal(res.status, 400);

    // Reject invalid preset payload
    res = await fetch(`${baseUrl}/api/config/presets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Bad',
        config: { preWorkoutTime: 0, workTime: 0, restTime: 10, repetitions: 1, beepSound: true }
      })
    });
    assert.equal(res.status, 400);

    // Create a new preset "Tabata"
    res = await fetch(`${baseUrl}/api/config/presets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Tabata',
        config: { preWorkoutTime: 5, workTime: 20, restTime: 10, repetitions: 8, beepSound: true }
      })
    });
    assert.equal(res.status, 200);
    body = (await res.json()) as PresetStore;
    assert.equal(body.activePreset, 'Tabata');
    assert.deepEqual(Object.keys(body.presets).sort(), ['Default', 'Tabata']);

    // Switch active back to Default
    res = await fetch(`${baseUrl}/api/config/active`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Default' })
    });
    assert.equal(res.status, 200);
    body = (await res.json()) as PresetStore;
    assert.equal(body.activePreset, 'Default');

    // Rename Tabata -> Tabata 20/10 (preserves values, keeps order)
    res = await fetch(`${baseUrl}/api/config/presets/Tabata`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newName: 'Tabata 20/10' })
    });
    assert.equal(res.status, 200);
    body = (await res.json()) as PresetStore;
    assert.deepEqual(Object.keys(body.presets), ['Default', 'Tabata 20/10']);
    assert.equal(body.presets['Tabata 20/10'].workTime, 20);
    assert.equal(body.activePreset, 'Default');

    // Rename active preset updates activePreset too
    res = await fetch(`${baseUrl}/api/config/presets/Default`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newName: 'Main Workout' })
    });
    assert.equal(res.status, 200);
    body = (await res.json()) as PresetStore;
    assert.equal(body.activePreset, 'Main Workout');
    assert.deepEqual(Object.keys(body.presets), ['Main Workout', 'Tabata 20/10']);

    // Duplicate rename returns 409
    res = await fetch(`${baseUrl}/api/config/presets/Main%20Workout`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newName: 'Tabata 20/10' })
    });
    assert.equal(res.status, 409);

    // Unchanged name returns 400
    res = await fetch(`${baseUrl}/api/config/presets/Main%20Workout`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newName: 'Main Workout' })
    });
    assert.equal(res.status, 400);

    // Missing source preset returns 404
    res = await fetch(`${baseUrl}/api/config/presets/DoesNotExist`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newName: 'Anything' })
    });
    assert.equal(res.status, 404);

    // Delete Tabata 20/10
    res = await fetch(`${baseUrl}/api/config/presets/${encodeURIComponent('Tabata 20/10')}`, {
      method: 'DELETE'
    });
    assert.equal(res.status, 200);
    body = (await res.json()) as PresetStore;
    assert.deepEqual(Object.keys(body.presets), ['Main Workout']);
    assert.equal(body.activePreset, 'Main Workout');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
