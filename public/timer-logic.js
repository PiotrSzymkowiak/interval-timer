(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TimerLogic = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  function calculateTargetTotalTime({ preWorkoutTime, workTime, restTime, repetitions }) {
    const pre = Math.max(0, Number(preWorkoutTime) || 0);
    const work = Math.max(0, Number(workTime) || 0);
    const rest = Math.max(0, Number(restTime) || 0);
    const reps = Math.max(1, Number(repetitions) || 1);
    return pre + work * reps + rest * Math.max(0, reps - 1);
  }

  function getNextPhase({ currentPhase, currentRep, totalReps, workTime, restTime }) {
    if (currentPhase === 'Pre-workout') {
      return {
        phase: 'Work',
        duration: workTime,
        nextRep: currentRep,
        completed: false
      };
    }

    if (currentPhase === 'Work') {
      if (currentRep + 1 < totalReps) {
        return {
          phase: 'Rest',
          duration: restTime,
          nextRep: currentRep,
          completed: false
        };
      }
      return {
        phase: 'Workout Complete!',
        duration: 0,
        nextRep: currentRep + 1,
        completed: true
      };
    }

    if (currentPhase === 'Rest') {
      return {
        phase: 'Work',
        duration: workTime,
        nextRep: currentRep + 1,
        completed: false
      };
    }

    return {
      phase: 'Ready',
      duration: 0,
      nextRep: 0,
      completed: false
    };
  }

  function formatTime(seconds) {
    const safe = Math.max(0, Math.floor(Number(seconds) || 0));
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }

  function formatTimeWithHours(seconds) {
    const safe = Math.max(0, Math.floor(Number(seconds) || 0));
    const hours = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    return `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }

  return {
    calculateTargetTotalTime,
    getNextPhase,
    formatTime,
    formatTimeWithHours
  };
});
