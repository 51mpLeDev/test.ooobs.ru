import { Router } from 'express';
import type { ResultService } from '../services/ResultService.js';
import { HttpError } from '../utils/http.js';

export function createResultRouter(resultService: ResultService): Router {
  const router = Router();

  router.get(['/', ''], (_req, res) => {
    res.json({
      service: 'client-dedup',
      endpoints: {
        health: 'health',
        result: 'result',
      },
    });
  });

  router.get('/result', async (_req, res) => {
    try {
      const data = await resultService.getResult();
      res.json({
        clients: data.clients,
        stats: data.stats,
      });
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      res.status(status).json({
        error: 'failed_to_build_result',
        message: 'Unable to fetch or process upstream data',
      });
    }
  });

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  return router;
}
