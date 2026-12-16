import { formatTime, formatTimeWithHours } from '../shared/timer-logic.ts';
import type { PresetStore, TimerPhase, WorkoutConfig } from '../shared/types.ts';
import type { TimerSnapshot } from './timer-engine.ts';

function getElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required DOM element: #${id}`);
  }
  return el as T;
}

export class TimerUI {
  readonly body = document.body;
  readonly container: HTMLElement;
  readonly timerDisplay = getElement<HTMLElement>('timer');
  readonly phaseDisplay = getElement<HTMLElement>('phase');
  readonly currentRepDisplay = getElement<HTMLElement>('currentRep');
  readonly totalTimeDisplay = getElement<HTMLElement>('totalTime');

  readonly startBtn = getElement<HTMLButtonElement>('startBtn');
  readonly pauseBtn = getElement<HTMLButtonElement>('pauseBtn');
  readonly resetBtn = getElement<HTMLButtonElement>('resetBtn');
  readonly muteBtn = getElement<HTMLButtonElement>('muteBtn');

  readonly presetSelect = getElement<HTMLSelectElement>('presetSelect');
  readonly presetNameInput = getElement<HTMLInputElement>('presetName');
  readonly renamePresetBtn = getElement<HTMLButtonElement>('renamePresetBtn');
  readonly savePresetBtn = getElement<HTMLButtonElement>('savePresetBtn');
  readonly deletePresetBtn = getElement<HTMLButtonElement>('deletePresetBtn');
  readonly saveStatus = getElement<HTMLElement>('saveStatus');

  readonly preWorkoutInput = getElement<HTMLInputElement>('preWorkout');
  readonly workTimeInput = getElement<HTMLInputElement>('workTime');
  readonly restTimeInput = getElement<HTMLInputElement>('restTime');
  readonly repetitionsInput = getElement<HTMLInputElement>('repetitions');
  readonly beepSoundCheckbox = getElement<HTMLInputElement>('beepSound');

  private presets: Record<string, WorkoutConfig> = {};
  private activePreset = 'Default';
  private saveStatusTimer: ReturnType<typeof setTimeout> | null = null;
  private isLocked = false;

  constructor() {
    const container = document.querySelector<HTMLElement>('.container');
    if (!container) {
      throw new Error('Missing required DOM element: .container');
    }
    this.container = container;
  }

  getPreset(name: string): WorkoutConfig | undefined {
    return this.presets[name];
  }

  getPresetCount(): number {
    return Object.keys(this.presets).length;
  }

  getFormConfig(): WorkoutConfig {
    return {
      preWorkoutTime: Math.max(0, parseInt(this.preWorkoutInput.value, 10) || 0),
      workTime: Math.max(1, parseInt(this.workTimeInput.value, 10) || 1),
      restTime: Math.max(1, parseInt(this.restTimeInput.value, 10) || 1),
      repetitions: Math.max(1, parseInt(this.repetitionsInput.value, 10) || 1),
      beepSound: Boolean(this.beepSoundCheckbox.checked)
    };
  }

  hasValidFormValues(): boolean {
    const pre = parseInt(this.preWorkoutInput.value, 10) || 0;
    const work = parseInt(this.workTimeInput.value, 10) || 0;
    const rest = parseInt(this.restTimeInput.value, 10) || 0;
    const reps = parseInt(this.repetitionsInput.value, 10) || 0;
    return pre >= 0 && work >= 1 && rest >= 1 && reps >= 1;
  }

  clampInput(input: HTMLInputElement, minValue: number): void {
    if (input.value === '') return;
    const parsed = parseInt(input.value, 10);
    if (Number.isNaN(parsed) || parsed < minValue) {
      input.value = String(minValue);
    }
  }

  applyWorkoutToForm(config: WorkoutConfig): void {
    this.preWorkoutInput.value = String(config.preWorkoutTime);
    this.workTimeInput.value = String(config.workTime);
    this.restTimeInput.value = String(config.restTime);
    this.repetitionsInput.value = String(config.repetitions);
    this.beepSoundCheckbox.checked = Boolean(config.beepSound);
    this.syncSoundUI();
  }

  syncSoundUI(): void {
    const enabled = this.beepSoundCheckbox.checked;
    this.muteBtn.textContent = enabled ? 'Sound: On' : 'Sound: Off';
    this.muteBtn.setAttribute('aria-pressed', String(enabled));
    this.muteBtn.classList.toggle('muted', !enabled);
  }

  toggleSound(): void {
    this.beepSoundCheckbox.checked = !this.beepSoundCheckbox.checked;
    this.syncSoundUI();
  }

  renderPresets(store: PresetStore, { applyActiveToForm = true } = {}): void {
    this.presets = store.presets || {};
    this.activePreset = store.activePreset;

    const names = Object.keys(this.presets);
    this.presetSelect.innerHTML = '';
    for (const name of names) {
      const option = document.createElement('option');
      option.value = name;
      option.textContent = name;
      if (name === this.activePreset) {
        option.selected = true;
      }
      this.presetSelect.appendChild(option);
    }

    this.presetNameInput.value = this.activePreset || '';
    this.deletePresetBtn.disabled = this.isLocked || names.length <= 1;
    this.updateRenameButtonState();

    if (applyActiveToForm && this.activePreset && this.presets[this.activePreset]) {
      this.applyWorkoutToForm(this.presets[this.activePreset]);
    }
  }

  updateRenameButtonState(): void {
    const selected = this.presetSelect.value;
    const candidate = this.presetNameInput.value.trim();
    this.renamePresetBtn.disabled = this.isLocked || !selected || !candidate || candidate === selected;
  }

  showStatus(message: string, isError = false): void {
    if (this.saveStatusTimer) {
      clearTimeout(this.saveStatusTimer);
    }
    this.saveStatus.textContent = message;
    this.saveStatus.className = `save-status ${isError ? 'error' : 'success'}`;
    this.saveStatusTimer = setTimeout(() => {
      this.saveStatus.textContent = '';
      this.saveStatus.className = 'save-status';
    }, 4000);
  }

  renderSnapshot(snapshot: TimerSnapshot): void {
    this.isLocked = snapshot.isRunning;

    const displayedRep = snapshot.isCompleted
      ? snapshot.totalReps
      : Math.min(snapshot.currentRep + 1, snapshot.totalReps);

    this.phaseDisplay.textContent = snapshot.currentPhase;
    this.currentRepDisplay.textContent = `${displayedRep} / ${snapshot.totalReps}`;
    this.timerDisplay.textContent = formatTime(snapshot.remainingTime);
    this.totalTimeDisplay.textContent = `Total: ${formatTimeWithHours(snapshot.elapsedTotalTime)}/${formatTimeWithHours(snapshot.targetTotalTime)}`;

    this.container.classList.toggle('timer-running', snapshot.isRunning);
    this.applyBodyClass(snapshot.currentPhase, snapshot.isPaused);

    if (snapshot.isRunning && snapshot.isPaused) {
      this.startBtn.textContent = 'Resume';
      this.startBtn.disabled = false;
      this.pauseBtn.disabled = true;
    } else if (snapshot.isRunning) {
      this.startBtn.textContent = 'Start';
      this.startBtn.disabled = true;
      this.pauseBtn.disabled = false;
    } else {
      this.startBtn.textContent = 'Start';
      this.startBtn.disabled = false;
      this.pauseBtn.disabled = true;
    }

    this.setSettingsDisabled(snapshot.isRunning);
  }

  private setSettingsDisabled(disabled: boolean): void {
    this.preWorkoutInput.disabled = disabled;
    this.workTimeInput.disabled = disabled;
    this.restTimeInput.disabled = disabled;
    this.repetitionsInput.disabled = disabled;
    this.presetSelect.disabled = disabled;
    this.presetNameInput.disabled = disabled;
    this.savePresetBtn.disabled = disabled;
    this.deletePresetBtn.disabled = disabled || this.getPresetCount() <= 1;
    this.updateRenameButtonState();
  }

  private applyBodyClass(phase: TimerPhase, isPaused: boolean): void {
    this.body.className = '';
    if (isPaused) {
      this.body.classList.add('pause-time');
      return;
    }
    if (phase === 'Work') {
      this.body.classList.add('work-time');
    } else if (phase === 'Rest') {
      this.body.classList.add('rest-time');
    } else if (phase === 'Workout Complete!') {
      this.body.classList.add('complete-time');
    }
  }
}
