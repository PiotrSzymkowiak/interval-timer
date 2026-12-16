import test from 'node:test';
import assert from 'node:assert/strict';
import { TimerEngine } from '../src/client/timer-engine.ts';
import type { TimerPhase, WorkoutConfig } from '../src/shared/types.ts';

test('TimerEngine adjusts targetTotalTime down when skipping a Timed Break and completes with elapsed === target', () => {
  let fakeNow = 1000;
  const phasesStarted: TimerPhase[] = [];
  let completedCount = 0;

  const engine = new TimerEngine(
    {
      onUpdate: () => {},
      onPhaseStart: (phase) => phasesStarted.push(phase),
      onCountdownBeep: () => {},
      onComplete: () => {
        completedCount++;
      }
    },
    { now: () => fakeNow, autoInterval: false }
  );

  const workout: WorkoutConfig = {
    preWorkoutTime: 0,
    beepSound: true,
    blocks: [
      {
        label: 'Warmup',
        workTime: 10,
        restTime: 5,
        repetitions: 1,
        breakAfter: { mode: 'timed', duration: 60 }
      },
      {
        label: 'Main',
        workTime: 20,
        restTime: 5,
        repetitions: 1
      }
    ]
  };

  // Planned total: 10 + 60 + 20 = 90s
  engine.start(workout);
  let snap = engine.getSnapshot();
  assert.equal(snap.currentPhase, 'Work');
  assert.equal(snap.targetTotalTime, 90);
  assert.equal(snap.currentBlockIndex, 0);
  assert.equal(snap.totalBlocks, 2);

  // Finish Block 0 Work (10s) -> enters 60s Timed Break
  fakeNow += 10_000;
  engine.tick();
  snap = engine.getSnapshot();
  assert.equal(snap.currentPhase, 'Break');
  assert.equal(snap.breakMode, 'timed');
  assert.equal(snap.displaySeconds, 60);
  assert.equal(snap.nextBlockLabel, 'Main');

  // Spend 15s in Timed Break, then skip remaining 45s
  fakeNow += 15_000;
  engine.tick();
  engine.skipBreak();
  snap = engine.getSnapshot();
  assert.equal(snap.currentPhase, 'Work');
  assert.equal(snap.currentBlockIndex, 1);
  assert.equal(snap.elapsedTotalTime, 25); // 10s work + 15s break
  assert.equal(snap.targetTotalTime, 45); // 90s planned - 45s skipped

  // Finish Block 1 Work (20s) -> Workout Complete!
  fakeNow += 20_000;
  engine.tick();
  snap = engine.getSnapshot();
  assert.equal(snap.isCompleted, true);
  assert.equal(snap.currentPhase, 'Workout Complete!');
  assert.equal(snap.elapsedTotalTime, 45);
  assert.equal(snap.targetTotalTime, 45);
  assert.equal(completedCount, 1);
  assert.deepEqual(phasesStarted, ['Work', 'Break', 'Work']);
});

test('TimerEngine counts up during Manual Break, freezes on Pause, and adds actual break time to targetTotalTime', () => {
  let fakeNow = 5000;
  const engine = new TimerEngine(
    {
      onUpdate: () => {},
      onPhaseStart: () => {},
      onCountdownBeep: () => {},
      onComplete: () => {}
    },
    { now: () => fakeNow, autoInterval: false }
  );

  const workout: WorkoutConfig = {
    preWorkoutTime: 0,
    beepSound: true,
    blocks: [
      {
        label: 'Part 1',
        workTime: 10,
        restTime: 5,
        repetitions: 1,
        breakAfter: { mode: 'manual' }
      },
      {
        label: 'Part 2',
        workTime: 15,
        restTime: 5,
        repetitions: 1
      }
    ]
  };

  // Planned timed total: 10 + 15 = 25s
  engine.start(workout);
  assert.equal(engine.getSnapshot().targetTotalTime, 25);

  // Finish Block 0 -> enters Manual Break
  fakeNow += 10_000;
  engine.tick();
  let snap = engine.getSnapshot();
  assert.equal(snap.currentPhase, 'Break');
  assert.equal(snap.breakMode, 'manual');
  assert.equal(snap.displaySeconds, 0);
  assert.equal(snap.elapsedTotalTime, 10);
  assert.equal(snap.targetTotalTime, 25);

  // Wait 12s in Manual Break -> counts UP to 12, target grows live to 37
  fakeNow += 12_000;
  engine.tick();
  snap = engine.getSnapshot();
  assert.equal(snap.displaySeconds, 12);
  assert.equal(snap.elapsedTotalTime, 22);
  assert.equal(snap.targetTotalTime, 37);

  // Pause for 30s -> Manual Break & elapsed freeze!
  engine.pause();
  fakeNow += 30_000;
  engine.tick();
  snap = engine.getSnapshot();
  assert.equal(snap.isPaused, true);
  assert.equal(snap.displaySeconds, 12);
  assert.equal(snap.elapsedTotalTime, 22);
  assert.equal(snap.targetTotalTime, 37);

  // Resume, wait 8 more seconds (20s total manual break), then Continue
  engine.resume();
  fakeNow += 8_000;
  engine.tick();
  assert.equal(engine.getSnapshot().displaySeconds, 20);
  engine.continueFromBreak();

  snap = engine.getSnapshot();
  assert.equal(snap.currentPhase, 'Work');
  assert.equal(snap.currentBlockIndex, 1);
  assert.equal(snap.elapsedTotalTime, 30); // 10s work + 20s manual break
  assert.equal(snap.targetTotalTime, 45); // 25s planned + 20s manual break

  // Finish Block 1 Work (15s) -> Workout Complete! elapsed === target === 45
  fakeNow += 15_000;
  engine.tick();
  snap = engine.getSnapshot();
  assert.equal(snap.isCompleted, true);
  assert.equal(snap.elapsedTotalTime, 45);
  assert.equal(snap.targetTotalTime, 45);
});
