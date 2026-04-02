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
        
        // DOM elements
        this.timerDisplay = document.getElementById('timer');
        this.phaseDisplay = document.getElementById('phase');
        this.startBtn = document.getElementById('startBtn');
        this.pauseBtn = document.getElementById('pauseBtn');
        this.resetBtn = document.getElementById('resetBtn');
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
        
        // Create a simple beep sound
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
    }
    
    playBeep() {
        if (this.beepSoundCheckbox.checked && this.audioContext) {
            this.createBeepSound();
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
        this.startBtn.textContent = 'Pause';
        this.pauseBtn.disabled = false;
        this.resetBtn.disabled = true;
        
        // Disable inputs during timer
        this.preWorkoutInput.disabled = true;
        this.workTimeInput.disabled = true;
        this.restTimeInput.disabled = true;
        this.repetitionsInput.disabled = true;
        this.beepSoundCheckbox.disabled = true;
        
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
        
        // Play beep at start of phase (except for pre-workout)
        if (phase !== 'Pre-workout') {
            this.playBeep();
        }
        
        // Start countdown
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
                this.resetTimerUI();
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
        this.pauseBtn.disabled = true;
        
        if (this.timerId) {
            clearInterval(this.timerId);
            this.timerId = null;
        }
    }
    
    resumeTimer() {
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
        this.pauseBtn.disabled = true;
        this.resetBtn.disabled = false;
        this.phaseDisplay.textContent = 'Ready';
        this.timerDisplay.textContent = '00:00';
        this.remainingTime = 0;
    }
}

// Initialize the timer when the page loads
document.addEventListener('DOMContentLoaded', () => {
    window.timer = new IntervalTimer();
});