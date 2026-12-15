const test = require('node:test');
const assert = require('node:assert/strict');
const TimerLogic = require('../public/timer-logic');

test('calculateTargetTotalTime excludes trailing rest after final work rep', () => {
  assert.equal(
    TimerLogic.calculateTargetTotalTime({
      preWorkoutTime: 10,
      workTime: 90,
      restTime: 20,
      repetitions: 8
    }),
    10 + 90 * 8 + 20 * 7
  );

  // Single rep should have zero rest time
  assert.equal(
    TimerLogic.calculateTargetTotalTime({
      preWorkoutTime: 5,
      workTime: 30,
      restTime: 15,
      repetitions: 1
    }),
    35
  );
});

test('getNextPhase completes immediately after final work rep without trailing rest', () => {
  // Pre-workout -> Work (rep 0)
  const step1 = TimerLogic.getNextPhase({
    currentPhase: 'Pre-workout',
    currentRep: 0,
    totalReps: 2,
    workTime: 30,
    restTime: 10
  });
  assert.deepEqual(step1, { phase: 'Work', duration: 30, nextRep: 0, completed: false });

  // Work (rep 0 of 2) -> Rest (rep 0)
  const step2 = TimerLogic.getNextPhase({
    currentPhase: 'Work',
    currentRep: 0,
    totalReps: 2,
    workTime: 30,
    restTime: 10
  });
  assert.deepEqual(step2, { phase: 'Rest', duration: 10, nextRep: 0, completed: false });

  // Rest (rep 0 of 2) -> Work (rep 1)
  const step3 = TimerLogic.getNextPhase({
    currentPhase: 'Rest',
    currentRep: 0,
    totalReps: 2,
    workTime: 30,
    restTime: 10
  });
  assert.deepEqual(step3, { phase: 'Work', duration: 30, nextRep: 1, completed: false });

  // Final Work (rep 1 of 2) -> Workout Complete!
  const step4 = TimerLogic.getNextPhase({
    currentPhase: 'Work',
    currentRep: 1,
    totalReps: 2,
    workTime: 30,
    restTime: 10
  });
  assert.deepEqual(step4, { phase: 'Workout Complete!', duration: 0, nextRep: 2, completed: true });
});

test('formatTime and formatTimeWithHours format and clamp values safely', () => {
  assert.equal(TimerLogic.formatTime(0), '00:00');
  assert.equal(TimerLogic.formatTime(-5), '00:00');
  assert.equal(TimerLogic.formatTime(95), '01:35');
  assert.equal(TimerLogic.formatTimeWithHours(3661), '01:01:01');
  assert.equal(TimerLogic.formatTimeWithHours(-10), '00:00:00');
});
