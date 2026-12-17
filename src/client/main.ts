import * as api from './api.ts';
import { SoundPlayer } from './audio.ts';
import { TimerEngine } from './timer-engine.ts';
import { TimerUI } from './ui.ts';
import { WakeLockController } from './wake-lock.ts';

function bootstrap(): void {
  const ui = new TimerUI();
  const sound = new SoundPlayer(() => ui.beepSoundCheckbox.checked);
  const wakeLock = new WakeLockController();

  const engine = new TimerEngine({
    onUpdate: (snapshot) => ui.renderSnapshot(snapshot),
    onPhaseStart: (phase) => {
      if (phase !== 'Pre-workout' && phase !== 'Get Ready') {
        sound.playGong();
      }
    },
    onCountdownBeep: () => {
      sound.playBeep();
    },
    onComplete: () => {
      void wakeLock.release();
      sound.playCompletionDoubleBeep();
    }
  });

  function refreshIdlePreview(): void {
    ui.renderSnapshot(engine.getSnapshot(ui.getFormConfig()));
  }

  ui.setOnFormChanged(refreshIdlePreview);

  function startOrResume(): void {
    sound.unlock();
    if (!engine.paused && !ui.hasValidFormValues()) {
      ui.showStatus('Please set valid values for all blocks and breaks.', true);
      return;
    }
    engine.start(ui.getFormConfig());
    void wakeLock.request();
  }

  function pause(): void {
    engine.pause();
    void wakeLock.release();
  }

  function reset(): void {
    engine.reset(ui.getFormConfig());
    void wakeLock.release();
  }

  function handleBreakAction(): void {
    sound.unlock();
    if (engine.inTimedBreak) {
      engine.skipBreak();
    } else if (engine.waitingForManualContinue) {
      engine.continueFromBreak();
    }
  }

  ui.startBtn.addEventListener('click', startOrResume);
  ui.pauseBtn.addEventListener('click', pause);
  ui.breakActionBtn.addEventListener('click', handleBreakAction);
  ui.resetBtn.addEventListener('click', reset);
  ui.muteBtn.addEventListener('click', () => ui.toggleSound());
  ui.beepSoundCheckbox.addEventListener('change', () => ui.syncSoundUI());

  ui.preWorkoutInput.addEventListener('input', () => {
    ui.clampInput(ui.preWorkoutInput, 0);
    refreshIdlePreview();
  });

  ui.getReadyInput.addEventListener('input', () => {
    ui.clampInput(ui.getReadyInput, 0);
    refreshIdlePreview();
  });

  ui.workoutNameInput.addEventListener('input', () => ui.updateRenameButtonState());

  ui.workoutSelect.addEventListener('change', async () => {
    const selected = ui.workoutSelect.value;
    const workout = ui.getWorkout(selected);
    if (!selected || !workout) return;

    ui.workoutNameInput.value = selected;
    ui.applyWorkoutToForm(workout);
    ui.updateRenameButtonState();
    refreshIdlePreview();

    try {
      const data = await api.setActiveWorkout(selected);
      if (data.success) {
        ui.renderWorkouts(data, { applyActiveToForm: false });
      }
    } catch (err) {
      console.error('Failed to update active workout:', err);
    }
  });

  ui.saveWorkoutBtn.addEventListener('click', async () => {
    const name = ui.workoutNameInput.value.trim();
    if (!name) {
      ui.showStatus('Please enter a workout name before saving.', true);
      ui.workoutNameInput.focus();
      return;
    }
    if (!ui.hasValidFormValues()) {
      ui.showStatus('Please set valid values for all blocks and breaks before saving.', true);
      return;
    }

    try {
      const data = await api.saveWorkout(name, ui.getFormConfig());
      if (!data.success) {
        ui.showStatus(data.errors?.join(', ') || 'Failed to save workout.', true);
        return;
      }
      ui.renderWorkouts(data);
      refreshIdlePreview();
      ui.showStatus(`Saved "${data.activeWorkout}".`);
    } catch (err) {
      console.error('Failed to save workout:', err);
      ui.showStatus('Failed to save workout.', true);
    }
  });

  ui.renameWorkoutBtn.addEventListener('click', async () => {
    const oldName = ui.workoutSelect.value;
    const newName = ui.workoutNameInput.value.trim();
    if (!oldName || !newName || oldName === newName) return;

    try {
      const data = await api.renameWorkout(oldName, newName);
      if (!data.success) {
        ui.showStatus(data.errors?.join(', ') || 'Failed to rename workout.', true);
        return;
      }
      // Keep any unsaved form edits intact while updating the workout label
      ui.renderWorkouts(data, { applyActiveToForm: false });
      ui.showStatus(`Renamed "${oldName}" to "${data.activeWorkout}".`);
    } catch (err) {
      console.error('Failed to rename workout:', err);
      ui.showStatus('Failed to rename workout.', true);
    }
  });

  ui.deleteWorkoutBtn.addEventListener('click', async () => {
    const name = ui.workoutSelect.value;
    if (!name || ui.getWorkoutCount() <= 1) return;

    try {
      const data = await api.deleteWorkout(name);
      if (!data.success) {
        ui.showStatus(data.errors?.join(', ') || 'Failed to delete workout.', true);
        return;
      }
      ui.renderWorkouts(data);
      refreshIdlePreview();
      ui.showStatus(`Deleted "${name}".`);
    } catch (err) {
      console.error('Failed to delete workout:', err);
      ui.showStatus('Failed to delete workout.', true);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    const tag = target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
      return;
    }

    if (event.code === 'Space') {
      event.preventDefault();
      if (engine.waitingForManualContinue) {
        handleBreakAction();
      } else if (engine.running && !engine.paused) {
        pause();
      } else {
        startOrResume();
      }
    } else if (event.code === 'Enter' && engine.waitingForManualContinue) {
      event.preventDefault();
      handleBreakAction();
    } else if (event.code === 'KeyR') {
      event.preventDefault();
      reset();
    } else if (event.code === 'KeyM') {
      event.preventDefault();
      ui.toggleSound();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && engine.running && !engine.paused) {
      void wakeLock.request();
      engine.tick();
    }
  });

  ui.syncSoundUI();
  refreshIdlePreview();

  void api
    .fetchConfig()
    .then((store) => {
      ui.renderWorkouts(store);
      refreshIdlePreview();
    })
    .catch((err) => {
      console.error('Failed to load config:', err);
      ui.showStatus('Could not load saved workouts from server.', true);
    });
}

document.addEventListener('DOMContentLoaded', bootstrap);
