const express = require('express');
const path = require('path');
const { createConfigStore } = require('./config-store');

const DEFAULT_CONFIG_FILE = path.join(__dirname, 'config.json');

function createApp(configFile = DEFAULT_CONFIG_FILE) {
  const app = express();
  const store = createConfigStore(configFile);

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

  // Get all presets and active preset
  app.get('/api/config', (req, res) => {
    res.json(store.loadStore());
  });

  // Create or update a named preset and set it active
  app.post('/api/config/presets', (req, res) => {
    const { name, config } = req.body || {};
    const result = store.savePreset(name, config);
    if (!result.ok) {
      return res.status(result.status).json({ success: false, errors: result.errors });
    }
    res.json({ success: true, ...result.store });
  });

  // Switch active preset
  app.put('/api/config/active', (req, res) => {
    const { name } = req.body || {};
    const result = store.setActivePreset(name);
    if (!result.ok) {
      return res.status(result.status).json({ success: false, errors: result.errors });
    }
    res.json({ success: true, ...result.store });
  });

  // Rename a named preset
  app.patch('/api/config/presets/:name', (req, res) => {
    const { newName } = req.body || {};
    const result = store.renamePreset(req.params.name, newName);
    if (!result.ok) {
      return res.status(result.status).json({ success: false, errors: result.errors });
    }
    res.json({ success: true, ...result.store });
  });

  // Delete a named preset
  app.delete('/api/config/presets/:name', (req, res) => {
    const result = store.deletePreset(req.params.name);
    if (!result.ok) {
      return res.status(result.status).json({ success: false, errors: result.errors });
    }
    res.json({ success: true, ...result.store });
  });

  // Serve the main HTML file
  app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
  });

  // Error handling middleware
  app.use((err, req, res, next) => {
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({ success: false, errors: ['Invalid JSON payload'] });
    }
    console.error(err.stack);
    res.status(500).json({ success: false, error: 'Something went wrong!' });
  });

  return app;
}

const app = createApp();

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`Interval Timer app listening on port ${PORT}`);
    console.log(`Open http://localhost:${PORT} in your browser`);
  });
}

module.exports = { app, createApp };
