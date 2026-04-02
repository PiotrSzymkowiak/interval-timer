class IntervalTimer {
    constructor() {
        this.isRunning = false;
        this.isPaused = false;
        this.remainingTime = 0;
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

        // Initialize audio
        this.initAudio();
    }

    initAudio() {
        // Create beep sound using Web Audio API
        this.audioContext = new (window.AudioContext || window.webkitAudioContext)();

        // Create a beep sound (for countdown)
        this.createBeepSound = (frequency = 800, duration = 0.1) => {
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
        };

        // Create a gong sound (for phase start)
        this.createGongSound = (frequency = 200, duration = 0.5) => {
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
        };
    }

    playBeep() {
        if (this.beepSoundCheckbox.checked && this.audioContext) {
            // Louder beep sound
            const oscillator = this.audioContext.createOscillator();
            const gainNode = this.audioContext.createGain();

            oscillator.connect(gainNode);
            gainNode.connect(this.audioContext.destination);

            oscillator.frequency.value = 1000; // Higher frequency
            gainNode.gain.setValueAtTime(0, this.audioContext.currentTime);
            gainNode.gain.linearRampToValueAtTime(0.8, this.audioContext.currentTime + 0.01); // Louder
            gainNode.gain.exponentialRampToValueAtTime(0.001, this.audioContext.currentTime + 0.15); // Longer duration

            oscillator.start();
            oscillator.stop(this.audioContext.currentTime + 0.15);
        }
    }

    playGong() {
        if (this.beepSoundCheckbox.checked && this.audioContext) {
            // Gong-like sound for phase start
            const oscillator = this.audioContext.createOscillator();
            const gainNode = this.audioContext.createGain();

            oscillator.connect(gainNode);
            gainNode.connect(this.audioContext.destination);

            oscillator.frequency.value = 150; // Low frequency for gong
            gainNode.gain.setValueAtTime(0, this.audioContext.currentTime);
            gainNode.gain.linearRampToValueAtTime(0.6, this.audioContext.currentTime + 0.02);
            gainNode.gain.exponentialRampToValueAtTime(0.001, this.audioContext.currentTime + 0.8); // Longer duration

            oscillator.start();
            oscillator.stop(this.audioContext.currentTime + 0.8);
        }
    }

    formatTime(seconds) {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }

    updateDisplay() {
        this.timerDisplay.textContent = this.formatTime(this.remainingTime);
    }

    start() {
        if (this.isRunning && !this.isPaused) return;

        // Get settings from inputs
        const preWorkoutTime = parseInt(this.preWorkoutInput.value) || 0;
        const workTime = parseInt(this.workTimeInput.value) || 0;
        const restTime = parseInt(this.restTimeInput.value) || 0;
        const repetitions = parseInt(this.repetitionsInput.value) || 0;

        if (workTime <= 0 || restTime <= 0 || repetitions <= 0) {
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
        this.totalReps = repetitions;

        // Update UI
        this.startBtn.disabled = true
        this.pauseBtn.disabled = false;
        this.resetBtn.disabled = false;

        // Disable inputs during timer
        this.preWorkoutInput.disabled = true;
        this.workTimeInput.disabled = true;
        this.restTimeInput.disabled = true;
        this.repetitionsInput.disabled = true;
        this.beepSoundCheckbox.disabled = true;
        this.settingsContainer.classList.add('hide');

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
        this.currentRepDisplay.textContent = this.totalReps > 0 ? `${this.currentRep + 1} / ${this.totalReps}` : '';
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

        // Expand timer display when timer is running
        if (this.isRunning && !this.isPaused) {
            this.timerDisplayContainer.classList.add('expanded');
            this.timerDisplay.classList.add('expanded');
            this.phaseDisplay.classList.add('expanded');
            this.currentRepDisplay.classList.add('expanded');
            this.container.classList.add('expanded');
        }

        // Play gong at start of phase (except for pre-workout)
        if (phase !== 'Pre-workout') {
            this.playGong();
        }

        // Start countdown with beep for last 5 seconds
        this.timerId = setInterval(() => {
            this.remainingTime--;
            this.updateDisplay();

            // Play beep every second for last 5 seconds
            if (this.remainingTime <= 5 && this.remainingTime > 0) {
                this.playBeep();
            }

            if (this.remainingTime <= 0) {
                clearInterval(this.timerId);
                this.timerId = null;
                this.handlePhaseComplete();
            }
        }, 1000);
    }

    handlePhaseComplete() {
        if (this.currentPhase === 'Pre-workout') {
            // After pre-workout, start work phase
            const workTime = parseInt(this.workTimeInput.value) || 0;
            this.startPhase('Work', workTime);
        } else if (this.currentPhase === 'Work') {
            this.currentRep++;
            if (this.currentRep < this.totalReps) {
                // More repetitions left, go to rest
                const restTime = parseInt(this.restTimeInput.value) || 0;
                this.startPhase('Rest', restTime);
            } else {
                // All repetitions complete
                this.phaseDisplay.textContent = 'Workout Complete!';
                this.playBeep();
                this.playBeep(); // Double beep for completion
                this.reset();
            }
        } else if (this.currentPhase === 'Rest') {
            // After rest, go back to work
            const workTime = parseInt(this.workTimeInput.value) || 0;
            this.startPhase('Work', workTime);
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

        if (this.timerId) {
            clearInterval(this.timerId);
            this.timerId = null;
        }
    }

    resumeTimer() {
        // Remove pause class when resuming
        this.body.className = '';
        if (this.currentPhase === 'Work') {
            this.body.classList.add('work-time');
        } else if (this.currentPhase === 'Rest') {
            this.body.classList.add('rest-time');
        }

        this.timerId = setInterval(() => {
            this.remainingTime--;
            this.updateDisplay();

            if (this.remainingTime <= 0) {
                clearInterval(this.timerId);
                this.timerId = null;
                this.handlePhaseComplete();
            }
        }, 1000);
    }

    reset() {
        this.stopTimer();
        this.resetTimerUI();
    }

    stopTimer() {
        this.isRunning = false;
        this.isPaused = false;

        if (this.timerId) {
            clearInterval(this.timerId);
            this.timerId = null;
        }

        // Re-enable inputs
        this.preWorkoutInput.disabled = false;
        this.workTimeInput.disabled = false;
        this.restTimeInput.disabled = false;
        this.repetitionsInput.disabled = false;
        this.beepSoundCheckbox.disabled = false;
    }

    resetTimerUI() {
        this.startBtn.textContent = 'Start';
        this.startBtn.disabled = false
        this.pauseBtn.disabled = true;
        this.resetBtn.disabled = false;
        this.phaseDisplay.textContent = 'Ready';
        this.timerDisplay.textContent = '00:00';
        this.currentRepDisplay.textContent = '1 / X';
        this.remainingTime = 0;

        // Reset UI classes
        this.settingsContainer.classList.remove('hide');
        this.timerDisplayContainer.classList.remove('expanded');
        this.timerDisplay.classList.remove('expanded');
        this.phaseDisplay.classList.remove('expanded');
        this.currentRepDisplay.classList.remove('expanded');
        this.container.classList.remove('expanded');
        this.body.className = '';
    }
}

// Initialize the timer when the page loads
document.addEventListener('DOMContentLoaded', () => {
    window.timer = new IntervalTimer();
});