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
      if (phase !== 'Pre-workout') {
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

  function startOrResume(): void {
    sound.unlock();
    if (!engine.paused && !ui.hasValidFormValues()) {
      ui.showStatus('Please set valid values for work time, rest time, and repetitions.', true);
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

  ui.startBtn.addEventListener('click', startOrResume);
  ui.pauseBtn.addEventListener('click', pause);
  ui.resetBtn.addEventListener('click', reset);
  ui.muteBtn.addEventListener('click', () => ui.toggleSound());
  ui.beepSoundCheckbox.addEventListener('change', () => ui.syncSoundUI());

  const bindNumericInput = (input: HTMLInputElement, minValue: number): void => {
    input.addEventListener('input', () => {
      ui.clampInput(input, minValue);
      ui.renderSnapshot(engine.getSnapshot(ui.getFormConfig()));
    });
  };

  bindNumericInput(ui.preWorkoutInput, 0);
  bindNumericInput(ui.workTimeInput, 1);
  bindNumericInput(ui.restTimeInput, 1);
  bindNumericInput(ui.repetitionsInput, 1);

  ui.presetNameInput.addEventListener('input', () => ui.updateRenameButtonState());

  ui.presetSelect.addEventListener('change', async () => {
    const selected = ui.presetSelect.value;
    const preset = ui.getPreset(selected);
    if (!selected || !preset) return;

    ui.presetNameInput.value = selected;
    ui.applyWorkoutToForm(preset);
    ui.updateRenameButtonState();
    ui.renderSnapshot(engine.getSnapshot(ui.getFormConfig()));

    try {
      const data = await api.setActivePreset(selected);
      if (data.success) {
        ui.renderPresets(data, { applyActiveToForm: false });
      }
    } catch (err) {
      console.error('Failed to update active preset:', err);
    }
  });

  ui.savePresetBtn.addEventListener('click', async () => {
    const name = ui.presetNameInput.value.trim();
    if (!name) {
      ui.showStatus('Please enter a preset name before saving.', true);
      ui.presetNameInput.focus();
      return;
    }

    try {
      const data = await api.savePreset(name, ui.getFormConfig());
      if (!data.success) {
        ui.showStatus(data.errors?.join(', ') || 'Failed to save preset.', true);
        return;
      }
      ui.renderPresets(data);
      ui.renderSnapshot(engine.getSnapshot(ui.getFormConfig()));
      ui.showStatus(`Saved "${data.activePreset}".`);
    } catch (err) {
      console.error('Failed to save preset:', err);
      ui.showStatus('Failed to save preset.', true);
    }
  });

  ui.renamePresetBtn.addEventListener('click', async () => {
    const oldName = ui.presetSelect.value;
    const newName = ui.presetNameInput.value.trim();
    if (!oldName || !newName || oldName === newName) return;

    try {
      const data = await api.renamePreset(oldName, newName);
      if (!data.success) {
        ui.showStatus(data.errors?.join(', ') || 'Failed to rename preset.', true);
        return;
      }
      // Keep any unsaved form edits intact while updating the preset label
      ui.renderPresets(data, { applyActiveToForm: false });
      ui.showStatus(`Renamed "${oldName}" to "${data.activePreset}".`);
    } catch (err) {
      console.error('Failed to rename preset:', err);
      ui.showStatus('Failed to rename preset.', true);
    }
  });

  ui.deletePresetBtn.addEventListener('click', async () => {
    const name = ui.presetSelect.value;
    if (!name || ui.getPresetCount() <= 1) return;

    try {
      const data = await api.deletePreset(name);
      if (!data.success) {
        ui.showStatus(data.errors?.join(', ') || 'Failed to delete preset.', true);
        return;
      }
      ui.renderPresets(data);
      ui.renderSnapshot(engine.getSnapshot(ui.getFormConfig()));
      ui.showStatus(`Deleted "${name}".`);
    } catch (err) {
      console.error('Failed to delete preset:', err);
      ui.showStatus('Failed to delete preset.', true);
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
      if (engine.running && !engine.paused) {
        pause();
      } else {
        startOrResume();
      }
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
  ui.renderSnapshot(engine.getSnapshot(ui.getFormConfig()));

  void api
    .fetchConfig()
    .then((store) => {
      ui.renderPresets(store);
      ui.renderSnapshot(engine.getSnapshot(ui.getFormConfig()));
    })
    .catch((err) => {
      console.error('Failed to load config:', err);
      ui.showStatus('Could not load saved presets from server.', true);
    });
}

document.addEventListener('DOMContentLoaded', bootstrap);
