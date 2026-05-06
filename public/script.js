class IntervalTimer {
    constructor() {
        this.isRunning = false;
        this.isPaused = false;
        this.remainingTime = 0;
        this.elapsedTotalTime = 0;
        this.targetTotalTime = 0;
        this.currentPhase = '';
        this.currentRep = 0;
        this.totalReps = 0;
        this.timerId = null;
        this.audioContext = null;
        this.body = document.body;
        this.container = document.querySelector('.container');
        this.timerDisplayContainer = document.querySelector('.timer-display');
        this.timerDisplay = document.getElementById('timer');
        this.phaseDisplay = document.getElementById('phase');
        this.currentRepDisplay = document.getElementById('currentRep');
        this.totalTimeDisplay = document.getElementById('totalTime');
        this.startBtn = document.getElementById('startBtn');
        this.pauseBtn = document.getElementById('pauseBtn');
        this.resetBtn = document.getElementById('resetBtn');
        this.settingsContainer = document.querySelector('.settings');
        this.preWorkoutInput = document.getElementById('preWorkout');
        this.workTimeInput = document.getElementById('workTime');
        this.restTimeInput = document.getElementById('restTime');
        this.repetitionsInput = document.getElementById('repetitions');
        this.beepSoundCheckbox = document.getElementById('beepSound');
        this.audioContainer = document.getElementById('audioContainer');

        // Bind event listeners
        this.startBtn.addEventListener('click', () => this.start());
        this.pauseBtn.addEventListener('click', () => this.pause());
        this.resetBtn.addEventListener('click', () => this.reset());

        this.preWorkoutInput.addEventListener('input', () => this.validateAndClampInput(this.preWorkoutInput));
        this.workTimeInput.addEventListener('input', () => this.validateAndClampInput(this.workTimeInput, 1));
        this.restTimeInput.addEventListener('input', () => this.validateAndClampInput(this.restTimeInput, 1));
        this.repetitionsInput.addEventListener('input', () => this.validateAndClampInput(this.repetitionsInput, 1));

        // Initialize audio
        this.initAudio();

        // Load saved config from server
        this.loadConfig();

        // Init total time for defaults
        this.updateDisplay();
    }

    validateAndClampInput(input, minValue = 0) {
        const value = parseInt(input.value) || minValue;
        const clampedValue = Math.max(minValue, value);
        if (value !== clampedValue) {
            input.value = clampedValue;
        }
        this.updateDisplay();
    }

    initAudio() {
        // Create beep sound using Web Audio API
        // Note: AudioContext must be created after user gesture on mobile
        this.audioContext = null;
    }

    initAudioContext() {
        if (!this.audioContext) {
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
        }
    }

    createBeepSound(frequency = 800, duration = 0.1) {
        const oscillator = this.audioContext.createOscillator();
        const gainNode = this.audioContext.createGain();

        oscillator.connect(gainNode);
        gainNode.connect(this.audioContext.destination);

        oscillator.frequency.value = frequency;
        gainNode.gain.setValueAtTime(0, this.audioContext.currentTime);
        gainNode.gain.linearRampToValueAtTime(0.5, this.audioContext.currentTime + 0.01);
        gainNode.gain.exponentialRampToValueAtTime(0.001, this.audioContext.currentTime + duration);

        oscillator.start();
        oscillator.stop(this.audioContext.currentTime + duration);
    }

    createGongSound(frequency = 200, duration = 0.5) {
        const oscillator = this.audioContext.createOscillator();
        const gainNode = this.audioContext.createGain();

        oscillator.connect(gainNode);
        gainNode.connect(this.audioContext.destination);

        oscillator.frequency.value = frequency;
        gainNode.gain.setValueAtTime(0, this.audioContext.currentTime);
        gainNode.gain.linearRampToValueAtTime(0.3, this.audioContext.currentTime + 0.01);
        gainNode.gain.exponentialRampToValueAtTime(0.001, this.audioContext.currentTime + duration);

        oscillator.start();
        oscillator.stop(this.audioContext.currentTime + duration);
    }

    playBeep() {
        if (this.beepSoundCheckbox.checked) {
            this.initAudioContext();
            // Louder beep sound
            const oscillator = this.audioContext.createOscillator();
            const gainNode = this.audioContext.createGain();

            oscillator.connect(gainNode);
            gainNode.connect(this.audioContext.destination);

            oscillator.frequency.value = 1000; // Higher frequency
            gainNode.gain.setValueAtTime(0, this.audioContext.currentTime);
            gainNode.gain.linearRampToValueAtTime(1.5, this.audioContext.currentTime + 0.01); // Louder
            gainNode.gain.exponentialRampToValueAtTime(0.001, this.audioContext.currentTime + 0.3); // Longer duration

            oscillator.start();
            oscillator.stop(this.audioContext.currentTime + 0.3);
        }
    }

    playGong() {
        if (this.beepSoundCheckbox.checked) {
            this.initAudioContext();
            // Gong-like sound for phase start
            const oscillator = this.audioContext.createOscillator();
            const gainNode = this.audioContext.createGain();

            oscillator.connect(gainNode);
            gainNode.connect(this.audioContext.destination);

            oscillator.frequency.value = 250; // Low frequency for gong
            gainNode.gain.setValueAtTime(0, this.audioContext.currentTime);
            gainNode.gain.linearRampToValueAtTime(1.0, this.audioContext.currentTime + 0.02);
            gainNode.gain.exponentialRampToValueAtTime(0.001, this.audioContext.currentTime + 3.0); // Longer duration

            oscillator.start();
            oscillator.stop(this.audioContext.currentTime + 3.0);
        }
    }

    formatTime(seconds) {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }

    formatTimeWithHours(seconds) {
        const hours = Math.floor(seconds / 3600);
        const mins = Math.floor((seconds % 3600) / 60);
        const secs = seconds % 60;
        return `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }

    getRepetitions() {
        const repetitions = parseInt(this.repetitionsInput.value) || 1;
        return Math.max(1, repetitions); // Ensure at least 1
    }

    loadTotalReps() {
        this.totalReps = this.getRepetitions();
    }
    updateDisplay() {
        this.loadTotalReps();

        this.currentRepDisplay.textContent = this.totalReps > 0 ? `${this.currentRep + 1} / ${this.totalReps}` : '1 / X';
        this.timerDisplay.textContent = this.formatTime(this.remainingTime);
        this.setTotalTimeDisplay();
    }

    start() {
        if (this.isRunning && !this.isPaused) return;

        // Get settings from inputs
        const preWorkoutTime = parseInt(this.preWorkoutInput.value) || 0;
        const workTime = parseInt(this.workTimeInput.value) || 0;
        const restTime = parseInt(this.restTimeInput.value) || 0;

        this.loadTotalReps();

        if (workTime <= 0 || restTime <= 0 || this.totalReps <= 0) {
            alert('Please set valid values for work time, rest time, and repetitions');
            return;
        }

        // If resuming from pause
        if (this.isPaused) {
            this.isPaused = false;
            this.startBtn.textContent = 'Pause';
            this.pauseBtn.disabled = false;
            this.resumeTimer();
            return;
        }

        // Starting fresh
        this.isRunning = true;
        this.isPaused = false;
        this.currentRep = 0;

        // Update UI
        this.startBtn.disabled = true;
        this.pauseBtn.disabled = false;
        this.resetBtn.disabled = false;

        // Disable inputs during timer
        this.preWorkoutInput.disabled = true;
        this.workTimeInput.disabled = true;
        this.restTimeInput.disabled = true;
        this.repetitionsInput.disabled = true;
        this.beepSoundCheckbox.disabled = true;
        this.container.classList.add('timer-running');

        // Start with pre-workout phase if set
        if (preWorkoutTime > 0) {
            this.startPhase('Pre-workout', preWorkoutTime);
        } else {
            this.startPhase('Work', workTime);
        }
    }

    startPhase(phase, duration) {
        this.currentPhase = phase;
        this.remainingTime = duration;
        this.phaseDisplay.textContent = phase;
        this.updateDisplay();

        // Update body class for background gradient
        this.body.className = '';
        if (phase === 'Work') {
            this.body.classList.add('work-time');
        } else if (phase === 'Rest') {
            this.body.classList.add('rest-time');
        } else if (phase === 'Pre-workout') {
            // Keep the default purplish background for pre-workout
        }

        // Play gong at start of phase (except for pre-workout)
        if (phase !== 'Pre-workout') {
            this.playGong();
        }

        // Start countdown with beep for last 5 seconds
        this.startInterval();      
    }

    startInterval() {
        this.timerId = setInterval(() => {
            this.remainingTime--;
            this.elapsedTotalTime++;
            this.updateDisplay();

            // Play beep every second for last 3 seconds
            if (this.remainingTime <= 3 && this.remainingTime > 0) {
                this.playBeep();
            }

            if (this.remainingTime <= 0) {
                this.clearInterval();
                this.handlePhaseComplete();
            }
        }, 1000)
    }

    clearInterval() {
        if(this.timerId) {
            clearInterval(this.timerId);
            this.timerId = null;
        }
    }

    handlePhaseComplete() {
        if (this.currentPhase === 'Pre-workout') {
            const workTime = parseInt(this.workTimeInput.value) || 0;
            this.startPhase('Work', workTime);
        } else if (this.currentPhase === 'Work') {           
            const restTime = parseInt(this.restTimeInput.value) || 0;
            this.startPhase('Rest', restTime);
        } else if (this.currentPhase === 'Rest') {
            this.currentRep++;
            if (this.currentRep < this.totalReps) {
                const workTime = parseInt(this.workTimeInput.value) || 0;
                this.startPhase('Work', workTime);
            } else {
                // All repetitions complete
                this.phaseDisplay.textContent = 'Workout Complete!';
                this.playBeep();
                this.playBeep(); // Double beep for completion
                //this.saveConfig(); // Save config on completion --> AI generated, gonna allow user to save manually instead and remove this line later
                this.reset();
            }
        }
    }

    pause() {
        if (!this.isRunning || this.isPaused) return;

        this.isPaused = true;
        this.startBtn.textContent = 'Resume';
        this.startBtn.disabled = false;
        this.pauseBtn.disabled = true;
        this.resetBtn.disabled = false;

        // Add pause background
        this.body.className = '';
        this.body.classList.add('pause-time');

        this.clearInterval();
    }

    resumeTimer() {
        // Remove pause class when resuming
        this.body.className = '';
        if (this.currentPhase === 'Work') {
            this.body.classList.add('work-time');
        } else if (this.currentPhase === 'Rest') {
            this.body.classList.add('rest-time');
        }

        this.startInterval();
    }

    reset() {
        this.stopTimer();
        this.resetTimerUI();
    }

    stopTimer() {
        this.isRunning = false;
        this.isPaused = false;

        this.clearInterval();

        // Re-enable inputs
        this.preWorkoutInput.disabled = false;
        this.workTimeInput.disabled = false;
        this.restTimeInput.disabled = false;
        this.repetitionsInput.disabled = false;
        this.beepSoundCheckbox.disabled = false;
    }

    resetTimerUI() {
        this.startBtn.textContent = 'Start';
        this.startBtn.disabled = false;
        this.pauseBtn.disabled = true;
        this.resetBtn.disabled = false;
        this.phaseDisplay.textContent = 'Ready';
        this.timerDisplay.textContent = '00:00';
        this.currentRepDisplay.textContent = '1 / X';
        this.remainingTime = 0;
        this.elapsedTotalTime = 0;
        this.currentRep = 0;

        // Reset UI classes
        this.container.classList.remove('timer-running');
        this.body.className = '';

        this.updateDisplay();
    }

    setTotalTimeDisplay() {
        this.calculateTargetTotalTime();

        this.formattedElapsedTotalTime = this.formatTimeWithHours(this.elapsedTotalTime);
        this.formattedTargetTotalTime = this.formatTimeWithHours(this.targetTotalTime);
        this.totalTimeDisplay.textContent = `Total: ${this.formattedElapsedTotalTime}/${this.formattedTargetTotalTime}`;
    }

    calculateTargetTotalTime() {
        const preWorkoutTime = parseInt(this.preWorkoutInput.value) || 0;
        const workTime = parseInt(this.workTimeInput.value) || 0;
        const restTime = parseInt(this.restTimeInput.value) || 0;
        const repetitions = this.getRepetitions();

        this.targetTotalTime = preWorkoutTime + (workTime + restTime) * repetitions;
    }

    async loadConfig() {
        try {
            const response = await fetch('/api/config');
            if (response.ok) {
                const config = await response.json();
                this.preWorkoutInput.value = config.preWorkoutTime;
                this.workTimeInput.value = config.workTime;
                this.restTimeInput.value = config.restTime;
                this.repetitionsInput.value = config.repetitions;
                this.beepSoundCheckbox.checked = config.beepSound;
                this.updateDisplay();
            }
        } catch (err) {
            console.error('Failed to load config:', err);
        }
    }

    async saveConfig() {
        try {
            await fetch('/api/config', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    preWorkoutTime: parseInt(this.preWorkoutInput.value),
                    workTime: parseInt(this.workTimeInput.value),
                    restTime: parseInt(this.restTimeInput.value),
                    repetitions: parseInt(this.repetitionsInput.value),
                    beepSound: this.beepSoundCheckbox.checked
                })
            });
        } catch (err) {
            console.error('Failed to save config:', err);
        }
    }
}

// Initialize the timer when the page loads
document.addEventListener('DOMContentLoaded', () => {
    window.timer = new IntervalTimer();
});