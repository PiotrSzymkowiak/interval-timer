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
    getReadyTime: 0,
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
    getReadyTime: 0,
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

test('TimerEngine enters Get Ready on Skip Break, adjusts targetTotalTime, and skips Get Ready on natural Timed Break end', () => {
  let fakeNow = 1000;
  const phasesStarted: TimerPhase[] = [];
  const beepSeconds: number[] = [];

  const engine = new TimerEngine(
    {
      onUpdate: () => {},
      onPhaseStart: (phase) => phasesStarted.push(phase),
      onCountdownBeep: (sec) => beepSeconds.push(sec),
      onComplete: () => {}
    },
    { now: () => fakeNow, autoInterval: false }
  );

  const workout: WorkoutConfig = {
    preWorkoutTime: 0,
    getReadyTime: 5,
    beepSound: true,
    blocks: [
      {
        label: 'Block 1',
        workTime: 10,
        restTime: 5,
        repetitions: 1,
        breakAfter: { mode: 'timed', duration: 60 }
      },
      {
        label: 'Block 2',
        workTime: 20,
        restTime: 5,
        repetitions: 1,
        breakAfter: { mode: 'timed', duration: 10 }
      },
      {
        label: 'Block 3',
        workTime: 10,
        restTime: 5,
        repetitions: 1
      }
    ]
  };

  // Planned total excludes Get Ready for timed breaks: 10 + 60 + 20 + 10 + 10 = 110s
  engine.start(workout);
  assert.equal(engine.getSnapshot().targetTotalTime, 110);

  // Block 1 Work (10s) -> Timed Break (60s)
  fakeNow += 10_000;
  engine.tick();
  assert.equal(engine.getSnapshot().currentPhase, 'Break');

  // Spend 15s in Timed Break, then Skip Break (skips 45s, adds 5s Get Ready -> target = 110 - 45 + 5 = 70s)
  fakeNow += 15_000;
  engine.tick();
  engine.skipBreak();
  let snap = engine.getSnapshot();
  assert.equal(snap.currentPhase, 'Get Ready');
  assert.equal(snap.displaySeconds, 5);
  assert.equal(snap.currentBlockIndex, 1);
  assert.equal(snap.currentRep, 0);
  assert.equal(snap.elapsedTotalTime, 25);
  assert.equal(snap.targetTotalTime, 70);

  // Tick through Get Ready (5s) -> emits 3-2-1 beeps then enters Block 2 Work
  beepSeconds.length = 0;
  for (let i = 0; i < 5; i++) {
    fakeNow += 1000;
    engine.tick();
  }
  assert.deepEqual(beepSeconds, [3, 2, 1]);
  snap = engine.getSnapshot();
  assert.equal(snap.currentPhase, 'Work');
  assert.equal(snap.currentBlockIndex, 1);
  assert.equal(snap.elapsedTotalTime, 30);
  assert.equal(snap.targetTotalTime, 70);

  // Finish Block 2 Work (20s) -> Timed Break (10s)
  fakeNow += 20_000;
  engine.tick();
  assert.equal(engine.getSnapshot().currentPhase, 'Break');

  // Let second Timed Break expire naturally (10s) -> goes straight to Block 3 Work (no Get Ready)
  fakeNow += 10_000;
  engine.tick();
  snap = engine.getSnapshot();
  assert.equal(snap.currentPhase, 'Work');
  assert.equal(snap.currentBlockIndex, 2);
  assert.equal(snap.elapsedTotalTime, 60);
  assert.equal(snap.targetTotalTime, 70);

  // Finish Block 3 Work (10s) -> Workout Complete! elapsed === target === 70
  fakeNow += 10_000;
  engine.tick();
  snap = engine.getSnapshot();
  assert.equal(snap.isCompleted, true);
  assert.equal(snap.elapsedTotalTime, 70);
  assert.equal(snap.targetTotalTime, 70);
  assert.deepEqual(phasesStarted, ['Work', 'Break', 'Get Ready', 'Work', 'Break', 'Work']);
});

test('TimerEngine includes Get Ready up front for Manual Break, supports Pause/Resume during Get Ready, and completes accurately', () => {
  let fakeNow = 2000;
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
    getReadyTime: 5,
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

  // Planned total includes 5s Get Ready for manual break: 10 + 5 + 15 = 30s
  engine.start(workout);
  assert.equal(engine.getSnapshot().targetTotalTime, 30);

  // Finish Block 0 -> Manual Break
  fakeNow += 10_000;
  engine.tick();
  assert.equal(engine.getSnapshot().currentPhase, 'Break');

  // Wait 12s in Manual Break -> target grows live to 42s, then Continue -> Get Ready (5s)
  fakeNow += 12_000;
  engine.tick();
  assert.equal(engine.getSnapshot().targetTotalTime, 42);
  engine.continueFromBreak();

  let snap = engine.getSnapshot();
  assert.equal(snap.currentPhase, 'Get Ready');
  assert.equal(snap.displaySeconds, 5);
  assert.equal(snap.currentBlockIndex, 1);
  assert.equal(snap.currentRep, 0);
  assert.equal(snap.elapsedTotalTime, 22);
  assert.equal(snap.targetTotalTime, 42);

  // Advance 2s into Get Ready, pause for 10s, resume, finish remaining 3s
  fakeNow += 2_000;
  engine.tick();
  assert.equal(engine.getSnapshot().displaySeconds, 3);
  assert.equal(engine.getSnapshot().elapsedTotalTime, 24);

  engine.pause();
  fakeNow += 10_000;
  engine.tick();
  assert.equal(engine.getSnapshot().displaySeconds, 3);
  assert.equal(engine.getSnapshot().elapsedTotalTime, 24);

  engine.resume();
  fakeNow += 3_000;
  engine.tick();
  snap = engine.getSnapshot();
  assert.equal(snap.currentPhase, 'Work');
  assert.equal(snap.elapsedTotalTime, 27);
  assert.equal(snap.targetTotalTime, 42);

  // Finish Block 1 Work (15s) -> Workout Complete! elapsed === target === 42
  fakeNow += 15_000;
  engine.tick();
  snap = engine.getSnapshot();
  assert.equal(snap.isCompleted, true);
  assert.equal(snap.elapsedTotalTime, 42);
  assert.equal(snap.targetTotalTime, 42);
});

test('TimerEngine runs full Get Ready and increases targetTotalTime when skipping a Timed Break with fewer than getReadyTime seconds left', () => {
  let fakeNow = 1000;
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
    getReadyTime: 5,
    beepSound: true,
    blocks: [
      { workTime: 10, restTime: 5, repetitions: 1, breakAfter: { mode: 'timed', duration: 10 } },
      { workTime: 10, restTime: 5, repetitions: 1 }
    ]
  };

  // Planned: 10 + 10 + 10 = 30s
  engine.start(workout);
  fakeNow += 10_000;
  engine.tick(); // enters 10s Timed Break

  // Wait 8s (only 2s left), then Skip Break -> adds 5s Get Ready, skips 2s => target = 30 - 2 + 5 = 33s
  fakeNow += 8_000;
  engine.tick();
  engine.skipBreak();
  let snap = engine.getSnapshot();
  assert.equal(snap.currentPhase, 'Get Ready');
  assert.equal(snap.displaySeconds, 5);
  assert.equal(snap.elapsedTotalTime, 18);
  assert.equal(snap.targetTotalTime, 33);

  // Finish 5s Get Ready + 10s Work -> Workout Complete! elapsed === target === 33
  fakeNow += 5_000;
  engine.tick();
  fakeNow += 10_000;
  engine.tick();
  snap = engine.getSnapshot();
  assert.equal(snap.isCompleted, true);
  assert.equal(snap.elapsedTotalTime, 33);
  assert.equal(snap.targetTotalTime, 33);
});
