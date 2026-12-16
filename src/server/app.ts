import express from 'express';
import type { Express, NextFunction, Request, Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createConfigRouter } from './routes/config.ts';
import { createConfigStore } from './store/config-store.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const PUBLIC_DIR = path.join(PROJECT_ROOT, 'public');
const DEFAULT_CONFIG_FILE = path.join(PROJECT_ROOT, 'config.json');

export function createApp(configFile: string = DEFAULT_CONFIG_FILE): Express {
  const app = express();
  const store = createConfigStore(configFile);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    next();
  });

  app.use(express.static(PUBLIC_DIR));
  app.use(express.json({ limit: '10kb' }));

  app.use('/api/config', createConfigRouter(store));

  app.get('/', (_req, res) => {
    res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
  });

  app.use((err: Error & { type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    if (err && err.type === 'entity.parse.failed') {
      res.status(400).json({ success: false, errors: ['Invalid JSON payload'] });
      return;
    }
    console.error(err.stack);
    res.status(500).json({ success: false, error: 'Something went wrong!' });
  });

  return app;
}
