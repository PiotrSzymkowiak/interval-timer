import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateTargetTotalTime,
  formatTime,
  formatTimeWithHours,
  getNextPhase
} from '../src/shared/timer-logic.ts';

test('calculateTargetTotalTime excludes trailing rest after final work rep', () => {
  assert.equal(
    calculateTargetTotalTime({
      preWorkoutTime: 10,
      workTime: 90,
      restTime: 20,
      repetitions: 8
    }),
    10 + 90 * 8 + 20 * 7
  );

  // Single rep should have zero rest time
  assert.equal(
    calculateTargetTotalTime({
      preWorkoutTime: 5,
      workTime: 30,
      restTime: 15,
      repetitions: 1
    }),
    35
  );
});

test('getNextPhase completes immediately after final work rep without trailing rest', () => {
  const step1 = getNextPhase({
    currentPhase: 'Pre-workout',
    currentRep: 0,
    totalReps: 2,
    workTime: 30,
    restTime: 10
  });
  assert.deepEqual(step1, { phase: 'Work', duration: 30, nextRep: 0, completed: false });

  const step2 = getNextPhase({
    currentPhase: 'Work',
    currentRep: 0,
    totalReps: 2,
    workTime: 30,
    restTime: 10
  });
  assert.deepEqual(step2, { phase: 'Rest', duration: 10, nextRep: 0, completed: false });

  const step3 = getNextPhase({
    currentPhase: 'Rest',
    currentRep: 0,
    totalReps: 2,
    workTime: 30,
    restTime: 10
  });
  assert.deepEqual(step3, { phase: 'Work', duration: 30, nextRep: 1, completed: false });

  const step4 = getNextPhase({
    currentPhase: 'Work',
    currentRep: 1,
    totalReps: 2,
    workTime: 30,
    restTime: 10
  });
  assert.deepEqual(step4, { phase: 'Workout Complete!', duration: 0, nextRep: 2, completed: true });
});

test('formatTime and formatTimeWithHours format and clamp values safely', () => {
  assert.equal(formatTime(0), '00:00');
  assert.equal(formatTime(-5), '00:00');
  assert.equal(formatTime(95), '01:35');
  assert.equal(formatTimeWithHours(3661), '01:01:01');
  assert.equal(formatTimeWithHours(-10), '00:00:00');
});
