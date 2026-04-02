const express = require('express');
const path = require('path');
const app = express();
const PORT = process.env.PORT || 3000;

// Serve static files from public directory
app.use(express.static(path.join(__dirname, 'public')));

// Parse JSON bodies
app.use(express.json());

// API endpoint to get timer configuration (for now just returns default)
app.get('/api/config', (req, res) => {
  res.json({
    preWorkoutTime: 10,
    workTime: 90,
    restTime: 20,
    repetitions: 8,
    beepSound: true
  });
});

// API endpoint to save timer configuration
app.post('/api/config', (req, res) => {
  const config = req.body;
  // In a real app, you might save this to a database
  console.log('Timer configuration saved:', config);
  res.json({ success: true, config });
});

// Serve the main HTML file
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Interval Timer app listening on port ${PORT}`);
  console.log(`Open http://localhost:${PORT} in your browser`);
});