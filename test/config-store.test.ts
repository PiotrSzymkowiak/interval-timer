import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import {
  createConfigStore,
  validateWorkoutConfig,
  validateWorkoutName
} from '../src/server/store/config-store.ts';
import { createApp } from '../src/server/app.ts';
import type { WorkoutStore } from '../src/shared/types.ts';

function makeTempConfigPath(): { dir: string; file: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'interval-timer-test-'));
  return { dir, file: path.join(dir, 'config.json') };
}

test('validateWorkoutConfig validates multi-block workouts and rejects invalid blocks or breaks', () => {
  assert.equal(validateWorkoutConfig(null).valid, false);
  assert.equal(
    validateWorkoutConfig({ preWorkoutTime: 10, beepSound: true, blocks: [] }).valid,
    false
  );
  // Missing breakAfter between two blocks
  assert.equal(
    validateWorkoutConfig({
      preWorkoutTime: 10,
      beepSound: true,
      blocks: [
        { workTime: 45, restTime: 15, repetitions: 5 },
        { workTime: 30, restTime: 10, repetitions: 4 }
      ]
    }).valid,
    false
  );
  // Invalid timed break duration
  assert.equal(
    validateWorkoutConfig({
      preWorkoutTime: 10,
      beepSound: true,
      blocks: [
        { workTime: 45, restTime: 15, repetitions: 5, breakAfter: { mode: 'timed', duration: 0 } },
        { workTime: 30, restTime: 10, repetitions: 4 }
      ]
    }).valid,
    false
  );

  // Invalid getReadyTime
  assert.equal(
    validateWorkoutConfig({
      preWorkoutTime: 10,
      getReadyTime: -1,
      beepSound: true,
      blocks: [{ workTime: 45, restTime: 15, repetitions: 5 }]
    }).valid,
    false
  );
  assert.equal(
    validateWorkoutConfig({
      preWorkoutTime: 10,
      getReadyTime: 2.5,
      beepSound: true,
      blocks: [{ workTime: 45, restTime: 15, repetitions: 5 }]
    }).valid,
    false
  );

  // Omitted getReadyTime defaults to 5 for backward compatibility with saved workouts
  const defaulted = validateWorkoutConfig({
    preWorkoutTime: 10,
    beepSound: true,
    blocks: [{ workTime: 45, restTime: 15, repetitions: 5 }]
  });
  assert.equal(defaulted.valid, true);
  if (defaulted.valid) {
    assert.equal(defaulted.normalized.getReadyTime, 5);
  }

  // Valid multi-block workout (strips breakAfter from final block, trims label)
  const ok = validateWorkoutConfig({
    preWorkoutTime: 10,
    getReadyTime: 0,
    beepSound: true,
    blocks: [
      {
        label: '  Warmup  ',
        workTime: 45,
        restTime: 15,
        repetitions: 5,
        breakAfter: { mode: 'timed', duration: 90 }
      },
      {
        label: 'Finisher',
        workTime: 30,
        restTime: 10,
        repetitions: 8,
        breakAfter: { mode: 'manual' }
      }
    ]
  });
  assert.equal(ok.valid, true);
  if (ok.valid) {
    assert.deepEqual(ok.normalized, {
      preWorkoutTime: 10,
      getReadyTime: 0,
      beepSound: true,
      blocks: [
        {
          label: 'Warmup',
          workTime: 45,
          restTime: 15,
          repetitions: 5,
          breakAfter: { mode: 'timed', duration: 90 }
        },
        {
          label: 'Finisher',
          workTime: 30,
          restTime: 10,
          repetitions: 8
        }
      ]
    });
  }
});

test('validateWorkoutName rejects empty, oversized, and prototype-pollution names', () => {
  assert.equal(validateWorkoutName('').valid, false);
  assert.equal(validateWorkoutName('   ').valid, false);
  assert.equal(validateWorkoutName('__proto__').valid, false);
  assert.equal(validateWorkoutName('a'.repeat(61)).valid, false);
  assert.deepEqual(validateWorkoutName('  Tuesday HIIT  '), { valid: true, normalized: 'Tuesday HIIT' });
});

test('auto-migrates legacy v0 flat and v1 presets config.json into v2 multi-block workouts', () => {
  const v0 = makeTempConfigPath();
  const v1 = makeTempConfigPath();
  try {
    // v0 flat config
    fs.writeFileSync(
      v0.file,
      JSON.stringify({ preWorkoutTime: 5, workTime: 45, restTime: 15, repetitions: 6, beepSound: false }),
      'utf8'
    );
    const loadedV0 = createConfigStore(v0.file).loadStore();
    assert.equal(loadedV0.activeWorkout, 'Default');
    assert.deepEqual(loadedV0.workouts.Default, {
      preWorkoutTime: 5,
      getReadyTime: 5,
      beepSound: false,
      blocks: [{ workTime: 45, restTime: 15, repetitions: 6 }]
    });

    // v1 presets config (like the user's real config.json)
    fs.writeFileSync(
      v1.file,
      JSON.stringify({
        activePreset: '90/20x8',
        presets: {
          '90/20x8': { preWorkoutTime: 10, workTime: 90, restTime: 20, repetitions: 8, beepSound: true },
          '45/15x10': { preWorkoutTime: 10, workTime: 45, restTime: 15, repetitions: 10, beepSound: true }
        }
      }),
      'utf8'
    );
    const loadedV1 = createConfigStore(v1.file).loadStore();
    assert.equal(loadedV1.activeWorkout, '90/20x8');
    assert.deepEqual(Object.keys(loadedV1.workouts), ['90/20x8', '45/15x10']);
    assert.deepEqual(loadedV1.workouts['45/15x10'], {
      preWorkoutTime: 10,
      getReadyTime: 5,
      beepSound: true,
      blocks: [{ workTime: 45, restTime: 15, repetitions: 10 }]
    });

    const persistedV1 = JSON.parse(fs.readFileSync(v1.file, 'utf8')) as WorkoutStore;
    assert.equal(persistedV1.activeWorkout, '90/20x8');
    assert.ok(persistedV1.workouts['90/20x8']);
  } finally {
    fs.rmSync(v0.dir, { recursive: true, force: true });
    fs.rmSync(v1.dir, { recursive: true, force: true });
  }
});

test('Express workout API supports create, switch active, rename, delete, and protects last workout', async () => {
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
    let body = (await res.json()) as WorkoutStore;
    assert.equal(body.activeWorkout, 'Default');
    assert.deepEqual(Object.keys(body.workouts), ['Default']);

    // Cannot delete last remaining workout
    res = await fetch(`${baseUrl}/api/config/workouts/Default`, { method: 'DELETE' });
    assert.equal(res.status, 400);

    // Create a multi-block workout "HIIT Complex"
    res = await fetch(`${baseUrl}/api/config/workouts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'HIIT Complex',
        config: {
          preWorkoutTime: 10,
          beepSound: true,
          blocks: [
            {
              label: 'Warmup',
              workTime: 45,
              restTime: 15,
              repetitions: 5,
              breakAfter: { mode: 'manual' }
            },
            {
              label: 'Sprint',
              workTime: 20,
              restTime: 10,
              repetitions: 8
            }
          ]
        }
      })
    });
    assert.equal(res.status, 200);
    body = (await res.json()) as WorkoutStore;
    assert.equal(body.activeWorkout, 'HIIT Complex');
    assert.equal(body.workouts['HIIT Complex'].blocks.length, 2);

    // Switch active back to Default
    res = await fetch(`${baseUrl}/api/config/active`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Default' })
    });
    assert.equal(res.status, 200);
    body = (await res.json()) as WorkoutStore;
    assert.equal(body.activeWorkout, 'Default');

    // Rename HIIT Complex -> Tuesday HIIT
    res = await fetch(`${baseUrl}/api/config/workouts/${encodeURIComponent('HIIT Complex')}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newName: 'Tuesday HIIT' })
    });
    assert.equal(res.status, 200);
    body = (await res.json()) as WorkoutStore;
    assert.deepEqual(Object.keys(body.workouts), ['Default', 'Tuesday HIIT']);
    assert.equal(body.workouts['Tuesday HIIT'].blocks.length, 2);

    // Duplicate rename returns 409
    res = await fetch(`${baseUrl}/api/config/workouts/Default`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newName: 'Tuesday HIIT' })
    });
    assert.equal(res.status, 409);

    // Delete Tuesday HIIT
    res = await fetch(`${baseUrl}/api/config/workouts/${encodeURIComponent('Tuesday HIIT')}`, {
      method: 'DELETE'
    });
    assert.equal(res.status, 200);
    body = (await res.json()) as WorkoutStore;
    assert.deepEqual(Object.keys(body.workouts), ['Default']);
    assert.equal(body.activeWorkout, 'Default');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
