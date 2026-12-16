import { Router } from 'express';
import type { ConfigStore } from '../store/config-store.ts';

export function createConfigRouter(store: ConfigStore): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    res.json(store.loadStore());
  });

  router.post('/workouts', (req, res) => {
    const body = (req.body ?? {}) as { name?: unknown; config?: unknown };
    const result = store.saveWorkout(body.name, body.config);
    if (!result.ok) {
      return res.status(result.status).json({ success: false, errors: result.errors });
    }
    return res.json({ success: true, ...result.store });
  });

  router.put('/active', (req, res) => {
    const body = (req.body ?? {}) as { name?: unknown };
    const result = store.setActiveWorkout(body.name);
    if (!result.ok) {
      return res.status(result.status).json({ success: false, errors: result.errors });
    }
    return res.json({ success: true, ...result.store });
  });

  router.patch('/workouts/:name', (req, res) => {
    const body = (req.body ?? {}) as { newName?: unknown };
    const result = store.renameWorkout(req.params.name, body.newName);
    if (!result.ok) {
      return res.status(result.status).json({ success: false, errors: result.errors });
    }
    return res.json({ success: true, ...result.store });
  });

  router.delete('/workouts/:name', (req, res) => {
    const result = store.deleteWorkout(req.params.name);
    if (!result.ok) {
      return res.status(result.status).json({ success: false, errors: result.errors });
    }
    return res.json({ success: true, ...result.store });
  });

  return router;
}
