import { formatTime, formatTimeWithHours } from '../shared/timer-logic.ts';
import type { BlockConfig, BreakConfig, TimerPhase, WorkoutConfig, WorkoutStore } from '../shared/types.ts';
import type { TimerSnapshot } from './timer-engine.ts';

function getElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required DOM element: #${id}`);
  }
  return el as T;
}

const DEFAULT_BREAK_DURATION = 60;
const MAX_LABEL_LENGTH = 60;
const DEFAULT_BLOCK: BlockConfig = {
  workTime: 45,
  restTime: 15,
  repetitions: 5
};

function createDefaultBreak(): BreakConfig {
  return { mode: 'timed', duration: DEFAULT_BREAK_DURATION };
}

function makeCopyLabel(label?: string): string | undefined {
  const trimmed = label?.trim();
  if (!trimmed) return undefined;
  const suffix = ' (copy)';
  const base = trimmed.slice(0, MAX_LABEL_LENGTH - suffix.length).trimEnd();
  return `${base}${suffix}`;
}

export class TimerUI {
  readonly body = document.body;
  readonly container: HTMLElement;
  readonly timerDisplay = getElement<HTMLElement>('timer');
  readonly phaseDisplay = getElement<HTMLElement>('phase');
  readonly currentBlockDisplay = getElement<HTMLElement>('currentBlock');
  readonly currentRepDisplay = getElement<HTMLElement>('currentRep');
  readonly totalTimeDisplay = getElement<HTMLElement>('totalTime');

  readonly startBtn = getElement<HTMLButtonElement>('startBtn');
  readonly pauseBtn = getElement<HTMLButtonElement>('pauseBtn');
  readonly breakActionBtn = getElement<HTMLButtonElement>('breakActionBtn');
  readonly resetBtn = getElement<HTMLButtonElement>('resetBtn');
  readonly muteBtn = getElement<HTMLButtonElement>('muteBtn');

  readonly workoutSelect = getElement<HTMLSelectElement>('workoutSelect');
  readonly workoutNameInput = getElement<HTMLInputElement>('workoutName');
  readonly renameWorkoutBtn = getElement<HTMLButtonElement>('renameWorkoutBtn');
  readonly saveWorkoutBtn = getElement<HTMLButtonElement>('saveWorkoutBtn');
  readonly deleteWorkoutBtn = getElement<HTMLButtonElement>('deleteWorkoutBtn');
  readonly saveStatus = getElement<HTMLElement>('saveStatus');

  readonly preWorkoutInput = getElement<HTMLInputElement>('preWorkout');
  readonly getReadyInput = getElement<HTMLInputElement>('getReady');
  readonly beepSoundCheckbox = getElement<HTMLInputElement>('beepSound');
  readonly blocksContainer = getElement<HTMLElement>('blocksContainer');
  readonly addBlockBtn = getElement<HTMLButtonElement>('addBlockBtn');

  private workouts: Record<string, WorkoutConfig> = {};
  private activeWorkout = 'Default';
  private blocks: BlockConfig[] = [{ workTime: 90, restTime: 20, repetitions: 8 }];
  private saveStatusTimer: ReturnType<typeof setTimeout> | null = null;
  private isLocked = false;
  private onFormChanged: () => void = () => {};

  constructor() {
    const container = document.querySelector<HTMLElement>('.container');
    if (!container) {
      throw new Error('Missing required DOM element: .container');
    }
    this.container = container;
    this.addBlockBtn.addEventListener('click', () => this.addBlock());
    this.renderBlocks();
  }

  setOnFormChanged(handler: () => void): void {
    this.onFormChanged = handler;
  }

  getWorkout(name: string): WorkoutConfig | undefined {
    return this.workouts[name];
  }

  getWorkoutCount(): number {
    return Object.keys(this.workouts).length;
  }

  getFormConfig(): WorkoutConfig {
    const blocks: BlockConfig[] = this.blocks.map((block, index) => {
      const isLast = index === this.blocks.length - 1;
      const normalized: BlockConfig = {
        workTime: Math.max(1, Math.floor(block.workTime) || 1),
        restTime: Math.max(1, Math.floor(block.restTime) || 1),
        repetitions: Math.max(1, Math.floor(block.repetitions) || 1)
      };
      if (block.label && block.label.trim().length > 0) {
        normalized.label = block.label.trim();
      }
      if (!isLast) {
        normalized.breakAfter =
          block.breakAfter?.mode === 'manual'
            ? { mode: 'manual' }
            : {
                mode: 'timed',
                duration: Math.max(1, Math.floor(block.breakAfter?.duration ?? DEFAULT_BREAK_DURATION) || DEFAULT_BREAK_DURATION)
              };
      }
      return normalized;
    });

    return {
      preWorkoutTime: Math.max(0, parseInt(this.preWorkoutInput.value, 10) || 0),
      getReadyTime: Math.max(0, parseInt(this.getReadyInput.value, 10) || 0),
      beepSound: Boolean(this.beepSoundCheckbox.checked),
      blocks
    };
  }

  hasValidFormValues(): boolean {
    const pre = parseInt(this.preWorkoutInput.value, 10);
    if (Number.isNaN(pre) || pre < 0) return false;
    const getReady = parseInt(this.getReadyInput.value, 10);
    if (Number.isNaN(getReady) || getReady < 0) return false;
    if (this.blocks.length === 0) return false;

    for (let i = 0; i < this.blocks.length; i++) {
      const b = this.blocks[i];
      if (!Number.isInteger(b.workTime) || b.workTime < 1) return false;
      if (!Number.isInteger(b.restTime) || b.restTime < 1) return false;
      if (!Number.isInteger(b.repetitions) || b.repetitions < 1) return false;
      if (i < this.blocks.length - 1 && b.breakAfter?.mode === 'timed') {
        if (!Number.isInteger(b.breakAfter.duration) || b.breakAfter.duration < 1) return false;
      }
    }
    return true;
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
    this.getReadyInput.value = String(config.getReadyTime);
    this.beepSoundCheckbox.checked = Boolean(config.beepSound);
    this.blocks =
      config.blocks.length > 0
        ? config.blocks.map((b) => ({
            ...b,
            breakAfter: b.breakAfter ? { ...b.breakAfter } : undefined
          }))
        : [{ ...DEFAULT_BLOCK }];
    this.ensureBreakDefaults();
    this.syncSoundUI();
    this.renderBlocks();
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

  renderWorkouts(store: WorkoutStore, { applyActiveToForm = true } = {}): void {
    this.workouts = store.workouts || {};
    this.activeWorkout = store.activeWorkout;

    const names = Object.keys(this.workouts);
    this.workoutSelect.innerHTML = '';
    for (const name of names) {
      const option = document.createElement('option');
      option.value = name;
      option.textContent = name;
      if (name === this.activeWorkout) {
        option.selected = true;
      }
      this.workoutSelect.appendChild(option);
    }

    this.workoutNameInput.value = this.activeWorkout || '';
    this.deleteWorkoutBtn.disabled = this.isLocked || names.length <= 1;
    this.updateRenameButtonState();

    if (applyActiveToForm && this.activeWorkout && this.workouts[this.activeWorkout]) {
      this.applyWorkoutToForm(this.workouts[this.activeWorkout]);
    }
  }

  updateRenameButtonState(): void {
    const selected = this.workoutSelect.value;
    const candidate = this.workoutNameInput.value.trim();
    this.renameWorkoutBtn.disabled = this.isLocked || !selected || !candidate || candidate === selected;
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
    const lockChanged = this.isLocked !== snapshot.isRunning;
    this.isLocked = snapshot.isRunning;

    const displayedRep = snapshot.isCompleted
      ? snapshot.totalReps
      : Math.min(snapshot.currentRep + 1, snapshot.totalReps);

    if (snapshot.currentPhase === 'Break' && snapshot.nextBlockLabel) {
      this.phaseDisplay.textContent = `Break · Next: ${snapshot.nextBlockLabel}`;
    } else {
      this.phaseDisplay.textContent = snapshot.currentPhase;
    }

    if (snapshot.totalBlocks > 1) {
      this.currentBlockDisplay.hidden = false;
      const labelSuffix = snapshot.currentBlockLabel ? ` · ${snapshot.currentBlockLabel}` : '';
      this.currentBlockDisplay.textContent = `Block ${snapshot.currentBlockIndex + 1} / ${snapshot.totalBlocks}${labelSuffix}`;
    } else {
      this.currentBlockDisplay.hidden = true;
      this.currentBlockDisplay.textContent = '';
    }

    this.currentRepDisplay.textContent = `${displayedRep} / ${snapshot.totalReps}`;
    this.timerDisplay.textContent = formatTime(snapshot.displaySeconds);

    const manualSuffix =
      snapshot.hasManualBreaks && !snapshot.isRunning && !snapshot.isCompleted ? ' (+ manual)' : '';
    this.totalTimeDisplay.textContent = `Total: ${formatTimeWithHours(snapshot.elapsedTotalTime)}/${formatTimeWithHours(snapshot.targetTotalTime)}${manualSuffix}`;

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

    if (snapshot.isRunning && snapshot.currentPhase === 'Break' && snapshot.breakMode === 'timed') {
      this.breakActionBtn.hidden = false;
      this.breakActionBtn.textContent = 'Skip Break';
      this.breakActionBtn.disabled = snapshot.isPaused;
    } else if (snapshot.isRunning && snapshot.currentPhase === 'Break' && snapshot.breakMode === 'manual') {
      this.breakActionBtn.hidden = false;
      this.breakActionBtn.textContent = 'Continue';
      this.breakActionBtn.disabled = snapshot.isPaused;
    } else {
      this.breakActionBtn.hidden = true;
    }

    this.setSettingsDisabled(snapshot.isRunning, lockChanged);
  }

  private addBlock(): void {
    this.blocks.push({ ...DEFAULT_BLOCK });
    this.ensureBreakDefaults();
    this.renderBlocks();
    this.onFormChanged();
  }

  private duplicateBlock(index: number): void {
    const source = this.blocks[index];
    if (!source) return;
    const copy: BlockConfig = {
      label: makeCopyLabel(source.label),
      workTime: source.workTime,
      restTime: source.restTime,
      repetitions: source.repetitions,
      breakAfter: source.breakAfter ? { ...source.breakAfter } : undefined
    };
    this.blocks.splice(index + 1, 0, copy);
    this.ensureBreakDefaults();
    this.renderBlocks();
    this.onFormChanged();
  }

  private moveBlock(index: number, delta: -1 | 1): void {
    const target = index + delta;
    if (target < 0 || target >= this.blocks.length) return;
    const [moved] = this.blocks.splice(index, 1);
    this.blocks.splice(target, 0, moved);
    this.ensureBreakDefaults();
    this.renderBlocks();
    this.onFormChanged();
  }

  private removeBlock(index: number): void {
    if (this.blocks.length <= 1) return;
    this.blocks.splice(index, 1);
    this.ensureBreakDefaults();
    this.renderBlocks();
    this.onFormChanged();
  }

  private ensureBreakDefaults(): void {
    for (let i = 0; i < this.blocks.length; i++) {
      if (i < this.blocks.length - 1) {
        if (!this.blocks[i].breakAfter) {
          this.blocks[i].breakAfter = createDefaultBreak();
        }
      } else {
        delete this.blocks[i].breakAfter;
      }
    }
  }

  private renderBlocks(): void {
    this.blocksContainer.innerHTML = '';

    this.blocks.forEach((block, index) => {
      this.blocksContainer.appendChild(this.createBlockCard(block, index));
      if (index < this.blocks.length - 1) {
        this.blocksContainer.appendChild(this.createBreakConnector(block, index));
      }
    });
  }

  private createBlockCard(block: BlockConfig, index: number): HTMLElement {
    const card = document.createElement('div');
    card.className = 'block-card';

    const header = document.createElement('div');
    header.className = 'block-header';

    const title = document.createElement('span');
    title.className = 'block-title';
    title.textContent = `Block ${index + 1}`;
    header.appendChild(title);

    const actions = document.createElement('div');
    actions.className = 'block-actions';

    const dupBtn = this.makeMiniButton('Duplicate', () => this.duplicateBlock(index));
    const upBtn = this.makeMiniButton('↑', () => this.moveBlock(index, -1), index === 0);
    upBtn.title = 'Move block up';
    const downBtn = this.makeMiniButton(
      '↓',
      () => this.moveBlock(index, 1),
      index === this.blocks.length - 1
    );
    downBtn.title = 'Move block down';
    const removeBtn = this.makeMiniButton(
      '×',
      () => this.removeBlock(index),
      this.blocks.length <= 1,
      'danger-btn'
    );
    removeBtn.title = 'Remove block';

    actions.append(dupBtn, upBtn, downBtn, removeBtn);
    header.appendChild(actions);
    card.appendChild(header);

    const labelField = document.createElement('div');
    labelField.className = 'block-label-field';
    const labelInput = document.createElement('input');
    labelInput.type = 'text';
    labelInput.maxLength = MAX_LABEL_LENGTH;
    labelInput.placeholder = 'Optional block label (e.g. Push-ups, Sprints)';
    labelInput.value = block.label ?? '';
    labelInput.disabled = this.isLocked;
    labelInput.addEventListener('input', () => {
      block.label = labelInput.value;
      this.onFormChanged();
    });
    labelField.appendChild(labelInput);
    card.appendChild(labelField);

    const fields = document.createElement('div');
    fields.className = 'block-fields';
    fields.append(
      this.makeNumberField('Work (s)', block.workTime, 1, (val) => {
        block.workTime = val;
        this.onFormChanged();
      }),
      this.makeNumberField('Rest (s)', block.restTime, 1, (val) => {
        block.restTime = val;
        this.onFormChanged();
      }),
      this.makeNumberField('Reps', block.repetitions, 1, (val) => {
        block.repetitions = val;
        this.onFormChanged();
      })
    );
    card.appendChild(fields);
    return card;
  }

  private createBreakConnector(block: BlockConfig, index: number): HTMLElement {
    const breakConfig = block.breakAfter ?? createDefaultBreak();
    const connector = document.createElement('div');
    connector.className = 'break-connector';

    const breakLabel = document.createElement('span');
    breakLabel.className = 'break-label';
    breakLabel.textContent = `Break after Block ${index + 1}:`;

    const modeSelect = document.createElement('select');
    modeSelect.disabled = this.isLocked;
    modeSelect.setAttribute('aria-label', `Break mode after Block ${index + 1}`);
    const timedOpt = new Option('Timed (seconds)', 'timed', false, breakConfig.mode === 'timed');
    const manualOpt = new Option('Manual (wait for Continue)', 'manual', false, breakConfig.mode === 'manual');
    modeSelect.append(timedOpt, manualOpt);

    modeSelect.addEventListener('change', () => {
      block.breakAfter = modeSelect.value === 'manual' ? { mode: 'manual' } : createDefaultBreak();
      this.renderBlocks();
      this.onFormChanged();
    });

    connector.append(breakLabel, modeSelect);

    if (breakConfig.mode === 'timed') {
      const durInput = document.createElement('input');
      durInput.type = 'number';
      durInput.min = '1';
      durInput.value = Number.isInteger(breakConfig.duration) ? String(breakConfig.duration) : '';
      durInput.className = 'break-duration-input';
      durInput.disabled = this.isLocked;
      durInput.setAttribute('aria-label', `Break duration in seconds after Block ${index + 1}`);
      durInput.addEventListener('input', () => {
        this.clampInput(durInput, 1);
        const parsed = durInput.value === '' ? Number.NaN : parseInt(durInput.value, 10);
        block.breakAfter = { mode: 'timed', duration: parsed };
        this.onFormChanged();
      });
      connector.appendChild(durInput);
    }

    return connector;
  }

  private makeMiniButton(
    text: string,
    onClick: () => void,
    disabled = false,
    extraClass = ''
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = text;
    btn.className = `mini-btn ${extraClass}`.trim();
    btn.disabled = this.isLocked || disabled;
    btn.addEventListener('click', onClick);
    return btn;
  }

  private makeNumberField(
    labelText: string,
    value: number,
    min: number,
    onChange: (val: number) => void
  ): HTMLElement {
    const wrapper = document.createElement('label');
    wrapper.className = 'block-field';
    const caption = document.createElement('span');
    caption.textContent = labelText;
    const input = document.createElement('input');
    input.type = 'number';
    input.min = String(min);
    input.value = Number.isInteger(value) ? String(value) : '';
    input.disabled = this.isLocked;
    input.addEventListener('input', () => {
      this.clampInput(input, min);
      const parsed = input.value === '' ? Number.NaN : parseInt(input.value, 10);
      onChange(parsed);
    });
    wrapper.append(caption, input);
    return wrapper;
  }

  private setSettingsDisabled(disabled: boolean, reRenderBlocks: boolean): void {
    this.preWorkoutInput.disabled = disabled;
    this.getReadyInput.disabled = disabled;
    this.workoutSelect.disabled = disabled;
    this.workoutNameInput.disabled = disabled;
    this.saveWorkoutBtn.disabled = disabled;
    this.addBlockBtn.disabled = disabled;
    this.deleteWorkoutBtn.disabled = disabled || this.getWorkoutCount() <= 1;
    this.updateRenameButtonState();
    if (reRenderBlocks) {
      this.renderBlocks();
    }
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
    } else if (phase === 'Break') {
      this.body.classList.add('break-time');
    } else if (phase === 'Workout Complete!') {
      this.body.classList.add('complete-time');
    }
  }
}
