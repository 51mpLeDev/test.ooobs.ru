import express from 'express';
import { config } from './config.js';
import { createResultRouter } from './routes/result.js';
import { ResultService } from './services/ResultService.js';

export function createApp(
  resultService = new ResultService(),
  basePath = config.basePath,
) {
  const app = express();
  app.disable('x-powered-by');
  const router = createResultRouter(resultService);
  if (basePath) {
    app.use(basePath, router);
  } else {
    app.use(router);
  }
  return app;
}
