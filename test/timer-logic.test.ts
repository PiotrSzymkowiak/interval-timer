import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateTargetTotalTime,
  formatTime,
  formatTimeWithHours,
  getNextPhase
} from '../src/shared/timer-logic.ts';
import type { WorkoutConfig } from '../src/shared/types.ts';

test('calculateTargetTotalTime sums pre-workout, all blocks (without trailing rest), timed breaks, and manual-break Get Ready time', () => {
  const workout: WorkoutConfig = {
    preWorkoutTime: 10,
    getReadyTime: 5,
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
        label: 'Main',
        workTime: 30,
        restTime: 10,
        repetitions: 3,
        breakAfter: { mode: 'manual' }
      },
      {
        label: 'Finisher',
        workTime: 20,
        restTime: 10,
        repetitions: 2,
        // Ignored on final block
        breakAfter: { mode: 'timed', duration: 60 }
      }
    ]
  };

  // Pre: 10
  // Block 0: 45*5 + 15*4 = 225 + 60 = 285
  // Timed break after Block 0: 90 (no planned Get Ready)
  // Block 1: 30*3 + 10*2 = 90 + 20 = 110
  // Manual break after Block 1: 0 break + 5 planned Get Ready
  // Block 2: 20*2 + 10*1 = 40 + 10 = 50 (no break after final block)
  assert.equal(calculateTargetTotalTime(workout), 10 + 285 + 90 + 110 + 5 + 50);
});

test('getNextPhase sequences multi-block workout through timed break, manual break, and completion without trailing rest', () => {
  const blocks: WorkoutConfig['blocks'] = [
    {
      label: 'Block A',
      workTime: 45,
      restTime: 15,
      repetitions: 2,
      breakAfter: { mode: 'timed', duration: 60 }
    },
    {
      label: 'Block B',
      workTime: 30,
      restTime: 10,
      repetitions: 1,
      breakAfter: { mode: 'manual' }
    },
    {
      label: 'Block C',
      workTime: 20,
      restTime: 5,
      repetitions: 1
    }
  ];

  // Pre-workout -> Block 0 Work rep 0
  assert.deepEqual(
    getNextPhase({ currentPhase: 'Pre-workout', currentBlockIndex: 0, currentRep: 0, blocks }),
    { phase: 'Work', duration: 45, breakMode: null, nextBlockIndex: 0, nextRep: 0, completed: false }
  );

  // Block 0 Work rep 0 -> Block 0 Rest rep 0
  assert.deepEqual(
    getNextPhase({ currentPhase: 'Work', currentBlockIndex: 0, currentRep: 0, blocks }),
    { phase: 'Rest', duration: 15, breakMode: null, nextBlockIndex: 0, nextRep: 0, completed: false }
  );

  // Block 0 Rest rep 0 -> Block 0 Work rep 1
  assert.deepEqual(
    getNextPhase({ currentPhase: 'Rest', currentBlockIndex: 0, currentRep: 0, blocks }),
    { phase: 'Work', duration: 45, breakMode: null, nextBlockIndex: 0, nextRep: 1, completed: false }
  );

  // Block 0 final Work (rep 1 of 2) -> Timed Break (60s), no trailing Rest
  assert.deepEqual(
    getNextPhase({ currentPhase: 'Work', currentBlockIndex: 0, currentRep: 1, blocks }),
    { phase: 'Break', duration: 60, breakMode: 'timed', nextBlockIndex: 0, nextRep: 1, completed: false }
  );

  // Timed Break after Block 0 -> Block 1 Work rep 0
  assert.deepEqual(
    getNextPhase({ currentPhase: 'Break', currentBlockIndex: 0, currentRep: 1, blocks }),
    { phase: 'Work', duration: 30, breakMode: null, nextBlockIndex: 1, nextRep: 0, completed: false }
  );

  // Block 1 final Work (1 rep) -> Manual Break (duration 0)
  assert.deepEqual(
    getNextPhase({ currentPhase: 'Work', currentBlockIndex: 1, currentRep: 0, blocks }),
    { phase: 'Break', duration: 0, breakMode: 'manual', nextBlockIndex: 1, nextRep: 0, completed: false }
  );

  // Manual Break after Block 1 -> Block 2 Work rep 0
  assert.deepEqual(
    getNextPhase({ currentPhase: 'Break', currentBlockIndex: 1, currentRep: 0, blocks }),
    { phase: 'Work', duration: 20, breakMode: null, nextBlockIndex: 2, nextRep: 0, completed: false }
  );

  // Block 2 final Work (last block) -> Workout Complete!
  assert.deepEqual(
    getNextPhase({ currentPhase: 'Work', currentBlockIndex: 2, currentRep: 0, blocks }),
    { phase: 'Workout Complete!', duration: 0, breakMode: null, nextBlockIndex: 2, nextRep: 1, completed: true }
  );
});

test('getNextPhase enters Get Ready only on user-initiated break exit when getReadyTime > 0, then transitions to Work', () => {
  const blocks: WorkoutConfig['blocks'] = [
    {
      label: 'Block A',
      workTime: 45,
      restTime: 15,
      repetitions: 1,
      breakAfter: { mode: 'timed', duration: 60 }
    },
    {
      label: 'Block B',
      workTime: 30,
      restTime: 10,
      repetitions: 1
    }
  ];

  // Natural timed break expiry -> straight to Work
  assert.deepEqual(
    getNextPhase({
      currentPhase: 'Break',
      currentBlockIndex: 0,
      currentRep: 0,
      blocks,
      getReadyTime: 5,
      userExitedBreak: false
    }),
    { phase: 'Work', duration: 30, breakMode: null, nextBlockIndex: 1, nextRep: 0, completed: false }
  );

  // User-initiated break exit with getReadyTime > 0 -> Get Ready on upcoming block
  assert.deepEqual(
    getNextPhase({
      currentPhase: 'Break',
      currentBlockIndex: 0,
      currentRep: 0,
      blocks,
      getReadyTime: 5,
      userExitedBreak: true
    }),
    { phase: 'Get Ready', duration: 5, breakMode: null, nextBlockIndex: 1, nextRep: 0, completed: false }
  );

  // User-initiated break exit with getReadyTime = 0 -> straight to Work
  assert.deepEqual(
    getNextPhase({
      currentPhase: 'Break',
      currentBlockIndex: 0,
      currentRep: 0,
      blocks,
      getReadyTime: 0,
      userExitedBreak: true
    }),
    { phase: 'Work', duration: 30, breakMode: null, nextBlockIndex: 1, nextRep: 0, completed: false }
  );

  // Get Ready -> Work on same block, rep 0
  assert.deepEqual(
    getNextPhase({
      currentPhase: 'Get Ready',
      currentBlockIndex: 1,
      currentRep: 0,
      blocks,
      getReadyTime: 5
    }),
    { phase: 'Work', duration: 30, breakMode: null, nextBlockIndex: 1, nextRep: 0, completed: false }
  );
});

test('formatTime and formatTimeWithHours format and clamp values safely', () => {
  assert.equal(formatTime(0), '00:00');
  assert.equal(formatTime(-5), '00:00');
  assert.equal(formatTime(95), '01:35');
  assert.equal(formatTimeWithHours(3661), '01:01:01');
  assert.equal(formatTimeWithHours(-10), '00:00:00');
});
