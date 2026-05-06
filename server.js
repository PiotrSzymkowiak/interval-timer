const express = require('express');
const path = require('path');
const fs = require('fs');
const app = express();
const PORT = process.env.PORT || 3000;
const CONFIG_FILE = path.join(__dirname, 'config.json');

// Security headers middleware
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  next();
});

// Serve static files from public directory
app.use(express.static(path.join(__dirname, 'public')));

// Parse JSON bodies with size limit
app.use(express.json({ limit: '10kb' }));

// Load persisted config or return defaults
function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    }
  } catch (err) {
    console.error('Error loading config:', err);
  }
  return {
    preWorkoutTime: 10,
    workTime: 90,
    restTime: 20,
    repetitions: 8,
    beepSound: true
  };
}

// Save config to file
function saveConfig(config) {
  try {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
    return true;
  } catch (err) {
    console.error('Error saving config:', err);
    return false;
  }
}

// Validate config values
function validateConfig(config) {
  const errors = [];
  if (config.preWorkoutTime < 0) errors.push('preWorkoutTime must be >= 0');
  if (config.workTime < 1) errors.push('workTime must be >= 1');
  if (config.restTime < 1) errors.push('restTime must be >= 1');
  if (config.repetitions < 1) errors.push('repetitions must be >= 1');
  return errors;
}

// API endpoint to get timer configuration
app.get('/api/config', (req, res) => {
  res.json(loadConfig());
});

// API endpoint to save timer configuration
app.post('/api/config', (req, res) => {
  const config = req.body;
  const errors = validateConfig(config);
  
  if (errors.length > 0) {
    return res.status(400).json({ success: false, errors });
  }
  
  if (saveConfig(config)) {
    res.json({ success: true, config });
  } else {
    res.status(500).json({ success: false, error: 'Failed to save config' });
  }
});

// Serve the main HTML file
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Something went wrong!' });
});

app.listen(PORT, () => {
  console.log(`Interval Timer app listening on port ${PORT}`);
  console.log(`Open http://localhost:${PORT} in your browser`);
});