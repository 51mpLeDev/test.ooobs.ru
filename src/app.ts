import express from 'express';
import { createResultRouter } from './routes/result.js';
import { ResultService } from './services/ResultService.js';

export function createApp(resultService = new ResultService()) {
  const app = express();
  app.disable('x-powered-by');
  app.use(createResultRouter(resultService));
  return app;
}
