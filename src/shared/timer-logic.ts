import type { BlockConfig, PhaseTransition, TimerPhase, WorkoutConfig } from './types.ts';

export type WorkoutDurationInput = Pick<WorkoutConfig, 'preWorkoutTime' | 'getReadyTime' | 'blocks'>;

export interface NextPhaseInput {
  currentPhase: TimerPhase;
  currentBlockIndex: number;
  currentRep: number;
  blocks: BlockConfig[];
  getReadyTime?: number;
  userExitedBreak?: boolean;
}

export function calculateBlockDuration(block: BlockConfig): number {
  const work = Math.max(0, Number(block.workTime) || 0);
  const rest = Math.max(0, Number(block.restTime) || 0);
  const reps = Math.max(1, Number(block.repetitions) || 1);
  return work * reps + rest * Math.max(0, reps - 1);
}

export function calculateTargetTotalTime({
  preWorkoutTime,
  getReadyTime,
  blocks
}: WorkoutDurationInput): number {
  const pre = Math.max(0, Number(preWorkoutTime) || 0);
  const getReady = Math.max(0, Number(getReadyTime) || 0);
  let total = pre;

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    total += calculateBlockDuration(block);

    const hasNextBlock = i < blocks.length - 1;
    if (hasNextBlock && block.breakAfter) {
      if (block.breakAfter.mode === 'timed') {
        total += Math.max(0, Number(block.breakAfter.duration) || 0);
      } else if (block.breakAfter.mode === 'manual') {
        total += getReady;
      }
    }
  }

  return total;
}

export function getNextPhase({
  currentPhase,
  currentBlockIndex,
  currentRep,
  blocks,
  getReadyTime = 0,
  userExitedBreak = false
}: NextPhaseInput): PhaseTransition {
  const block = blocks[currentBlockIndex];
  if (!block) {
    return {
      phase: 'Ready',
      duration: 0,
      breakMode: null,
      nextBlockIndex: 0,
      nextRep: 0,
      completed: false
    };
  }

  if (currentPhase === 'Pre-workout' || currentPhase === 'Get Ready') {
    return {
      phase: 'Work',
      duration: block.workTime,
      breakMode: null,
      nextBlockIndex: currentBlockIndex,
      nextRep: 0,
      completed: false
    };
  }

  if (currentPhase === 'Work') {
    if (currentRep + 1 < block.repetitions) {
      return {
        phase: 'Rest',
        duration: block.restTime,
        breakMode: null,
        nextBlockIndex: currentBlockIndex,
        nextRep: currentRep,
        completed: false
      };
    }

    const nextBlockIndex = currentBlockIndex + 1;
    if (nextBlockIndex < blocks.length) {
      const breakAfter = block.breakAfter;
      if (breakAfter && breakAfter.mode === 'manual') {
        return {
          phase: 'Break',
          duration: 0,
          breakMode: 'manual',
          nextBlockIndex: currentBlockIndex,
          nextRep: currentRep,
          completed: false
        };
      }
      if (breakAfter && breakAfter.mode === 'timed' && breakAfter.duration > 0) {
        return {
          phase: 'Break',
          duration: breakAfter.duration,
          breakMode: 'timed',
          nextBlockIndex: currentBlockIndex,
          nextRep: currentRep,
          completed: false
        };
      }
      return {
        phase: 'Work',
        duration: blocks[nextBlockIndex].workTime,
        breakMode: null,
        nextBlockIndex,
        nextRep: 0,
        completed: false
      };
    }

    return {
      phase: 'Workout Complete!',
      duration: 0,
      breakMode: null,
      nextBlockIndex: currentBlockIndex,
      nextRep: currentRep + 1,
      completed: true
    };
  }

  if (currentPhase === 'Rest') {
    return {
      phase: 'Work',
      duration: block.workTime,
      breakMode: null,
      nextBlockIndex: currentBlockIndex,
      nextRep: currentRep + 1,
      completed: false
    };
  }

  if (currentPhase === 'Break') {
    const nextBlockIndex = currentBlockIndex + 1;
    const nextBlock = blocks[nextBlockIndex];
    if (nextBlock) {
      const safeGetReady = Math.max(0, Number(getReadyTime) || 0);
      if (userExitedBreak && safeGetReady > 0) {
        return {
          phase: 'Get Ready',
          duration: safeGetReady,
          breakMode: null,
          nextBlockIndex,
          nextRep: 0,
          completed: false
        };
      }
      return {
        phase: 'Work',
        duration: nextBlock.workTime,
        breakMode: null,
        nextBlockIndex,
        nextRep: 0,
        completed: false
      };
    }
    return {
      phase: 'Workout Complete!',
      duration: 0,
      breakMode: null,
      nextBlockIndex: currentBlockIndex,
      nextRep: currentRep + 1,
      completed: true
    };
  }

  return {
    phase: 'Ready',
    duration: 0,
    breakMode: null,
    nextBlockIndex: 0,
    nextRep: 0,
    completed: false
  };
}

export function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export function formatTimeWithHours(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}
