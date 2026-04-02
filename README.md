# Interval Timer

A simple interval timer web application built with Node.js and Express. This app allows you to configure work/rest intervals for training sessions with customizable pre-workout time, repetitions, and beep sounds.

## Features

- Configure work time and rest time intervals
- Set number of repetitions for the work/rest cycle
- Configure pre-workout preparation time
- Enable/disable beep sounds at phase transitions
- Visual timer display showing current phase and remaining time
- Start, pause, and reset controls
- Responsive design for mobile and desktop

## Installation

1. Make sure you have Node.js installed (v14 or higher recommended)
2. Navigate to the project directory
3. Install dependencies:

```bash
npm install
```

## Usage

1. Start the server:

```bash
npm start
```

2. Open your browser and go to `http://localhost:3000`
3. Configure your timer settings:
   - Pre-workout Time: Time to prepare before starting (seconds)
   - Work Time: Duration of work intervals (seconds)
   - Rest Time: Duration of rest intervals (seconds)
   - Repetitions: Number of work/rest cycles
   - Enable Beep Sound: Toggle audio feedback
4. Click "Start" to begin the timer
5. Use "Pause" to temporarily stop the timer
6. Use "Reset" to stop the timer and reset to initial state

## How It Works

- The timer progresses through phases: Pre-workout → Work → Rest → Work → Rest → etc.
- A beep sound plays at the start of each work and rest phase (if enabled)
- When all repetitions are complete, a double beep sounds and the timer shows "Workout Complete!"
- The timer can be paused and resumed at any time
- Settings are locked during timer operation to prevent accidental changes

## File Structure

- `server.js` - Express server that serves the static files
- `public/index.html` - Main HTML structure
- `public/styles.css` - Styling for the application
- `public/script.js` - Timer logic and UI interactions
- `package.json` - Project dependencies and scripts

## Customization

You can modify the default values in the HTML inputs or adjust the styling in `styles.css` to suit your preferences.

## Technologies Used

- Node.js
- Express.js
- HTML5
- CSS3
- JavaScript (Vanilla)
- Web Audio API (for beep sounds)

## License

ISC