class IntervalTimer {
    constructor() {
        this.isRunning = false;
        this.isPaused = false;
        this.isCompleted = false;
        this.remainingTime = 0;
        this.elapsedTotalTime = 0;
        this.completedPhaseSeconds = 0;
        this.targetTotalTime = 0;
        this.currentPhase = 'Ready';
        this.currentPhaseDuration = 0;
        this.phaseEndTime = null;
        this.phaseRemainingMs = 0;
        this.lastBeepSecond = null;
        this.currentRep = 0;
        this.totalReps = 8;
        this.timerId = null;
        this.audioContext = null;
        this.wakeLock = null;
        this.presets = {};
        this.activePreset = 'Default';
        this.saveStatusTimer = null;

        this.body = document.body;
        this.container = document.querySelector('.container');
        this.timerDisplay = document.getElementById('timer');
        this.phaseDisplay = document.getElementById('phase');
        this.currentRepDisplay = document.getElementById('currentRep');
        this.totalTimeDisplay = document.getElementById('totalTime');

        this.startBtn = document.getElementById('startBtn');
        this.pauseBtn = document.getElementById('pauseBtn');
        this.resetBtn = document.getElementById('resetBtn');
        this.muteBtn = document.getElementById('muteBtn');

        this.presetSelect = document.getElementById('presetSelect');
        this.presetNameInput = document.getElementById('presetName');
        this.renamePresetBtn = document.getElementById('renamePresetBtn');
        this.savePresetBtn = document.getElementById('savePresetBtn');
        this.deletePresetBtn = document.getElementById('deletePresetBtn');
        this.saveStatus = document.getElementById('saveStatus');

        this.preWorkoutInput = document.getElementById('preWorkout');
        this.workTimeInput = document.getElementById('workTime');
        this.restTimeInput = document.getElementById('restTime');
        this.repetitionsInput = document.getElementById('repetitions');
        this.beepSoundCheckbox = document.getElementById('beepSound');

        // Bind control listeners
        this.startBtn.addEventListener('click', () => this.start());
        this.pauseBtn.addEventListener('click', () => this.pause());
        this.resetBtn.addEventListener('click', () => this.reset());
        this.muteBtn.addEventListener('click', () => this.toggleSound());

        // Bind preset listeners
        this.presetSelect.addEventListener('change', () => this.handlePresetSelect());
        this.presetNameInput.addEventListener('input', () => this.updateRenameButtonState());
        this.renamePresetBtn.addEventListener('click', () => this.renameSelectedPreset());
        this.savePresetBtn.addEventListener('click', () => this.saveCurrentPreset());
        this.deletePresetBtn.addEventListener('click', () => this.deleteSelectedPreset());

        // Bind settings listeners
        this.preWorkoutInput.addEventListener('input', () => this.validateAndClampInput(this.preWorkoutInput, 0));
        this.workTimeInput.addEventListener('input', () => this.validateAndClampInput(this.workTimeInput, 1));
        this.restTimeInput.addEventListener('input', () => this.validateAndClampInput(this.restTimeInput, 1));
        this.repetitionsInput.addEventListener('input', () => this.validateAndClampInput(this.repetitionsInput, 1));
        this.beepSoundCheckbox.addEventListener('change', () => this.syncSoundUI());

        // Bind keyboard shortcuts & visibility change for Wake Lock
        document.addEventListener('keydown', (e) => this.handleKeydown(e));
        document.addEventListener('visibilitychange', () => this.handleVisibilityChange());

        this.syncSoundUI();
        this.loadConfig();
        this.updateDisplay();
    }

    handleKeydown(event) {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        const tag = event.target && event.target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (event.target && event.target.isContentEditable)) {
            return;
        }

        if (event.code === 'Space') {
            event.preventDefault();
            if (this.isRunning && !this.isPaused) {
                this.pause();
            } else {
                this.start();
            }
        } else if (event.code === 'KeyR') {
            event.preventDefault();
            this.reset();
        } else if (event.code === 'KeyM') {
            event.preventDefault();
            this.toggleSound();
        }
    }

    async handleVisibilityChange() {
        if (document.visibilityState === 'visible' && this.isRunning && !this.isPaused) {
            await this.requestWakeLock();
            this.tick();
        }
    }

    async requestWakeLock() {
        if (!('wakeLock' in navigator) || this.wakeLock) return;
        try {
            this.wakeLock = await navigator.wakeLock.request('screen');
            this.wakeLock.addEventListener('release', () => {
                this.wakeLock = null;
            });
        } catch (err) {
            // Ignore wake lock rejection (e.g., low battery or unsupported policy)
        }
    }

    async releaseWakeLock() {
        if (!this.wakeLock) return;
        try {
            await this.wakeLock.release();
        } catch (err) {
            // Ignore release errors
        } finally {
            this.wakeLock = null;
        }
    }

    toggleSound() {
        this.beepSoundCheckbox.checked = !this.beepSoundCheckbox.checked;
        this.syncSoundUI();
    }

    syncSoundUI() {
        const enabled = this.beepSoundCheckbox.checked;
        this.muteBtn.textContent = enabled ? 'Sound: On' : 'Sound: Off';
        this.muteBtn.setAttribute('aria-pressed', String(enabled));
        this.muteBtn.classList.toggle('muted', !enabled);
    }

    validateAndClampInput(input, minValue = 0) {
        if (input.value === '') return;
        const parsed = parseInt(input.value, 10);
        if (Number.isNaN(parsed)) {
            input.value = minValue;
        } else if (parsed < minValue) {
            input.value = minValue;
        }
        this.updateDisplay();
    }

    initAudioContext() {
        if (!this.audioContext) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (AudioCtx) {
                this.audioContext = new AudioCtx();
            }
        }
        if (this.audioContext && this.audioContext.state === 'suspended') {
            this.audioContext.resume().catch(() => {});
        }
    }

    scheduleTone({ frequency, peakGain, duration, startOffset = 0 }) {
        if (!this.beepSoundCheckbox.checked) return;
        this.initAudioContext();
        if (!this.audioContext) return;

        const now = this.audioContext.currentTime + startOffset;
        const safeGain = Math.min(1.0, Math.max(0.01, peakGain));
        const oscillator = this.audioContext.createOscillator();
        const gainNode = this.audioContext.createGain();

        oscillator.connect(gainNode);
        gainNode.connect(this.audioContext.destination);

        oscillator.frequency.setValueAtTime(frequency, now);
        gainNode.gain.setValueAtTime(0.0001, now);
        gainNode.gain.linearRampToValueAtTime(safeGain, now + 0.015);
        gainNode.gain.exponentialRampToValueAtTime(0.001, now + duration);

        oscillator.start(now);
        oscillator.stop(now + duration + 0.02);
    }

    playBeep() {
        this.scheduleTone({ frequency: 1000, peakGain: 0.85, duration: 0.25 });
    }

    playGong() {
        this.scheduleTone({ frequency: 250, peakGain: 0.85, duration: 2.5 });
    }

    playCompletionDoubleBeep() {
        this.scheduleTone({ frequency: 1000, peakGain: 0.85, duration: 0.22, startOffset: 0 });
        this.scheduleTone({ frequency: 1200, peakGain: 0.85, duration: 0.35, startOffset: 0.32 });
    }

    getFormConfig() {
        return {
            preWorkoutTime: Math.max(0, parseInt(this.preWorkoutInput.value, 10) || 0),
            workTime: Math.max(1, parseInt(this.workTimeInput.value, 10) || 1),
            restTime: Math.max(1, parseInt(this.restTimeInput.value, 10) || 1),
            repetitions: Math.max(1, parseInt(this.repetitionsInput.value, 10) || 1),
            beepSound: Boolean(this.beepSoundCheckbox.checked)
        };
    }

    applyWorkoutToForm(config) {
        this.preWorkoutInput.value = config.preWorkoutTime;
        this.workTimeInput.value = config.workTime;
        this.restTimeInput.value = config.restTime;
        this.repetitionsInput.value = config.repetitions;
        this.beepSoundCheckbox.checked = Boolean(config.beepSound);
        this.syncSoundUI();
        this.updateDisplay();
    }

    setSettingsDisabled(disabled) {
        this.preWorkoutInput.disabled = disabled;
        this.workTimeInput.disabled = disabled;
        this.restTimeInput.disabled = disabled;
        this.repetitionsInput.disabled = disabled;
        this.presetSelect.disabled = disabled;
        this.presetNameInput.disabled = disabled;
        this.savePresetBtn.disabled = disabled;
        this.deletePresetBtn.disabled = disabled || Object.keys(this.presets).length <= 1;
        this.updateRenameButtonState();
    }

    updateRenameButtonState() {
        const selected = this.presetSelect.value;
        const candidate = this.presetNameInput.value.trim();
        this.renamePresetBtn.disabled = this.isRunning || !selected || !candidate || candidate === selected;
    }

    showSaveStatus(message, isError = false) {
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

    renderPresets(store, { applyActiveToForm = true } = {}) {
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
        this.deletePresetBtn.disabled = this.isRunning || names.length <= 1;
        this.updateRenameButtonState();

        if (applyActiveToForm && this.activePreset && this.presets[this.activePreset]) {
            this.applyWorkoutToForm(this.presets[this.activePreset]);
        }
    }

    updateDisplay() {
        const cfg = this.getFormConfig();
        this.totalReps = cfg.repetitions;

        const displayedRep = this.isCompleted
            ? this.totalReps
            : Math.min(this.currentRep + 1, this.totalReps);
        this.currentRepDisplay.textContent = `${displayedRep} / ${this.totalReps}`;
        this.timerDisplay.textContent = TimerLogic.formatTime(this.remainingTime);
        this.setTotalTimeDisplay(cfg);
    }

    setTotalTimeDisplay(cfg) {
        this.targetTotalTime = TimerLogic.calculateTargetTotalTime(cfg);
        const clampedElapsed = Math.min(this.elapsedTotalTime, this.targetTotalTime);
        const formattedElapsed = TimerLogic.formatTimeWithHours(clampedElapsed);
        const formattedTarget = TimerLogic.formatTimeWithHours(this.targetTotalTime);
        this.totalTimeDisplay.textContent = `Total: ${formattedElapsed}/${formattedTarget}`;
    }

    start() {
        if (this.isRunning && !this.isPaused) return;

        // Unlock Web Audio on user gesture
        this.initAudioContext();

        // Resuming from pause
        if (this.isPaused) {
            this.isPaused = false;
            this.startBtn.textContent = 'Start';
            this.startBtn.disabled = true;
            this.pauseBtn.disabled = false;
            this.resumeTimer();
            return;
        }

        const preWorkoutTime = parseInt(this.preWorkoutInput.value, 10) || 0;
        const workTime = parseInt(this.workTimeInput.value, 10) || 0;
        const restTime = parseInt(this.restTimeInput.value, 10) || 0;
        const totalReps = parseInt(this.repetitionsInput.value, 10) || 0;

        if (preWorkoutTime < 0 || workTime < 1 || restTime < 1 || totalReps < 1) {
            this.showSaveStatus('Please set valid values for work time, rest time, and repetitions.', true);
            return;
        }

        this.isRunning = true;
        this.isPaused = false;
        this.isCompleted = false;
        this.currentRep = 0;
        this.totalReps = totalReps;
        this.elapsedTotalTime = 0;
        this.completedPhaseSeconds = 0;

        this.startBtn.textContent = 'Start';
        this.startBtn.disabled = true;
        this.pauseBtn.disabled = false;
        this.resetBtn.disabled = false;
        this.setSettingsDisabled(true);
        this.container.classList.add('timer-running');

        this.requestWakeLock();

        if (preWorkoutTime > 0) {
            this.startPhase('Pre-workout', preWorkoutTime);
        } else {
            this.startPhase('Work', workTime);
        }
    }

    applyPhaseBodyClass(phase) {
        this.body.className = '';
        if (phase === 'Work') {
            this.body.classList.add('work-time');
        } else if (phase === 'Rest') {
            this.body.classList.add('rest-time');
        } else if (phase === 'Workout Complete!') {
            this.body.classList.add('complete-time');
        }
    }

    startPhase(phase, duration) {
        this.currentPhase = phase;
        this.currentPhaseDuration = duration;
        this.remainingTime = duration;
        this.phaseRemainingMs = duration * 1000;
        this.phaseEndTime = Date.now() + this.phaseRemainingMs;
        this.lastBeepSecond = null;

        this.phaseDisplay.textContent = phase;
        this.applyPhaseBodyClass(phase);
        this.updateDisplay();

        if (phase !== 'Pre-workout') {
            this.playGong();
        }

        this.startInterval();
    }

    startInterval() {
        this.clearInterval();
        this.timerId = setInterval(() => this.tick(), 200);
    }

    tick() {
        if (!this.isRunning || this.isPaused || this.phaseEndTime === null) return;

        const remainingMs = Math.max(0, this.phaseEndTime - Date.now());
        this.phaseRemainingMs = remainingMs;

        const nextRemainingSec = Math.ceil(remainingMs / 1000);
        const phaseElapsedSec = Math.min(
            this.currentPhaseDuration,
            Math.floor((this.currentPhaseDuration * 1000 - remainingMs) / 1000)
        );
        this.elapsedTotalTime = this.completedPhaseSeconds + Math.max(0, phaseElapsedSec);

        if (nextRemainingSec !== this.remainingTime) {
            this.remainingTime = nextRemainingSec;
            if (this.remainingTime <= 3 && this.remainingTime > 0 && this.lastBeepSecond !== this.remainingTime) {
                this.lastBeepSecond = this.remainingTime;
                this.playBeep();
            }
        }

        this.updateDisplay();

        if (remainingMs <= 0) {
            this.clearInterval();
            this.completedPhaseSeconds += this.currentPhaseDuration;
            this.handlePhaseComplete();
        }
    }

    clearInterval() {
        if (this.timerId) {
            clearInterval(this.timerId);
            this.timerId = null;
        }
    }

    handlePhaseComplete() {
        const cfg = this.getFormConfig();
        const next = TimerLogic.getNextPhase({
            currentPhase: this.currentPhase,
            currentRep: this.currentRep,
            totalReps: this.totalReps,
            workTime: cfg.workTime,
            restTime: cfg.restTime
        });

        this.currentRep = next.nextRep;

        if (next.completed) {
            this.completeWorkout();
            return;
        }

        this.startPhase(next.phase, next.duration);
    }

    completeWorkout() {
        this.clearInterval();
        this.releaseWakeLock();

        this.isRunning = false;
        this.isPaused = false;
        this.isCompleted = true;
        this.currentPhase = 'Workout Complete!';
        this.remainingTime = 0;
        this.phaseEndTime = null;
        this.phaseRemainingMs = 0;
        this.elapsedTotalTime = this.targetTotalTime;

        this.phaseDisplay.textContent = 'Workout Complete!';
        this.applyPhaseBodyClass('Workout Complete!');
        this.container.classList.remove('timer-running');

        this.startBtn.textContent = 'Start';
        this.startBtn.disabled = false;
        this.pauseBtn.disabled = true;
        this.resetBtn.disabled = false;
        this.setSettingsDisabled(false);

        this.playCompletionDoubleBeep();
        this.updateDisplay();
    }

    pause() {
        if (!this.isRunning || this.isPaused) return;

        this.phaseRemainingMs = Math.max(0, this.phaseEndTime - Date.now());
        this.phaseEndTime = null;
        this.isPaused = true;

        this.startBtn.textContent = 'Resume';
        this.startBtn.disabled = false;
        this.pauseBtn.disabled = true;
        this.resetBtn.disabled = false;

        this.body.className = '';
        this.body.classList.add('pause-time');

        this.clearInterval();
        this.releaseWakeLock();
    }

    resumeTimer() {
        this.phaseEndTime = Date.now() + this.phaseRemainingMs;
        this.applyPhaseBodyClass(this.currentPhase);
        this.requestWakeLock();
        this.startInterval();
    }

    reset() {
        this.stopTimer();
        this.resetTimerUI();
    }

    stopTimer() {
        this.isRunning = false;
        this.isPaused = false;
        this.isCompleted = false;
        this.phaseEndTime = null;
        this.phaseRemainingMs = 0;
        this.lastBeepSecond = null;

        this.clearInterval();
        this.releaseWakeLock();
        this.setSettingsDisabled(false);
    }

    resetTimerUI() {
        this.startBtn.textContent = 'Start';
        this.startBtn.disabled = false;
        this.pauseBtn.disabled = true;
        this.resetBtn.disabled = false;

        this.currentPhase = 'Ready';
        this.phaseDisplay.textContent = 'Ready';
        this.remainingTime = 0;
        this.elapsedTotalTime = 0;
        this.completedPhaseSeconds = 0;
        this.currentRep = 0;

        this.container.classList.remove('timer-running');
        this.body.className = '';

        this.updateDisplay();
    }

    async loadConfig() {
        try {
            const response = await fetch('/api/config');
            if (response.ok) {
                const store = await response.json();
                this.renderPresets(store);
            }
        } catch (err) {
            console.error('Failed to load config:', err);
            this.showSaveStatus('Could not load saved presets from server.', true);
        }
    }

    async handlePresetSelect() {
        const selected = this.presetSelect.value;
        if (!selected || !this.presets[selected]) return;

        this.activePreset = selected;
        this.presetNameInput.value = selected;
        this.updateRenameButtonState();
        this.applyWorkoutToForm(this.presets[selected]);

        try {
            const response = await fetch('/api/config/active', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: selected })
            });
            if (response.ok) {
                const store = await response.json();
                this.presets = store.presets;
                this.activePreset = store.activePreset;
            }
        } catch (err) {
            console.error('Failed to update active preset:', err);
        }
    }

    async saveCurrentPreset() {
        const name = this.presetNameInput.value.trim();
        if (!name) {
            this.showSaveStatus('Please enter a preset name before saving.', true);
            this.presetNameInput.focus();
            return;
        }

        const config = this.getFormConfig();

        try {
            const response = await fetch('/api/config/presets', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name, config })
            });
            const data = await response.json();
            if (!response.ok || !data.success) {
                const msg = (data.errors && data.errors.join(', ')) || 'Failed to save preset.';
                this.showSaveStatus(msg, true);
                return;
            }
            this.renderPresets(data);
            this.showSaveStatus(`Saved "${data.activePreset}".`);
        } catch (err) {
            console.error('Failed to save preset:', err);
            this.showSaveStatus('Failed to save preset.', true);
        }
    }

    async renameSelectedPreset() {
        const oldName = this.presetSelect.value;
        const newName = this.presetNameInput.value.trim();
        if (!oldName || !newName || oldName === newName) return;

        try {
            const response = await fetch(`/api/config/presets/${encodeURIComponent(oldName)}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ newName })
            });
            const data = await response.json();
            if (!response.ok || !data.success) {
                const msg = (data.errors && data.errors.join(', ')) || 'Failed to rename preset.';
                this.showSaveStatus(msg, true);
                return;
            }
            // Keep any unsaved form edits intact while updating the preset label
            this.renderPresets(data, { applyActiveToForm: false });
            this.showSaveStatus(`Renamed "${oldName}" to "${data.activePreset}".`);
        } catch (err) {
            console.error('Failed to rename preset:', err);
            this.showSaveStatus('Failed to rename preset.', true);
        }
    }

    async deleteSelectedPreset() {
        const name = this.presetSelect.value;
        if (!name || Object.keys(this.presets).length <= 1) return;

        try {
            const response = await fetch(`/api/config/presets/${encodeURIComponent(name)}`, {
                method: 'DELETE'
            });
            const data = await response.json();
            if (!response.ok || !data.success) {
                const msg = (data.errors && data.errors.join(', ')) || 'Failed to delete preset.';
                this.showSaveStatus(msg, true);
                return;
            }
            this.renderPresets(data);
            this.showSaveStatus(`Deleted "${name}".`);
        } catch (err) {
            console.error('Failed to delete preset:', err);
            this.showSaveStatus('Failed to delete preset.', true);
        }
    }
}

// Initialize the timer when the page loads
document.addEventListener('DOMContentLoaded', () => {
    window.timer = new IntervalTimer();
});
