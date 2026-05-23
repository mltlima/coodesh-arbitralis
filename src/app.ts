import fastify, { FastifyInstance } from 'fastify';
import fastifySensible from '@fastify/sensible';
import healthRoutes from './routes/health.js';
import webhookRoutes from './routes/webhook.js';
import { messageQueue } from './queue/queue.js';
import { startWorker } from './queue/worker.js';
import { LlmSimulatorService } from './services/llm-simulator.service.js';

// Safe parsers returning fallback if the parsed value is NaN or infinite
function safeParseInt(value: string | undefined, fallback: number): number {
  const parsed = parseInt(value ?? '', 10);
  return Number.isNaN(parsed) || !Number.isFinite(parsed) ? fallback : parsed;
}

function safeParseFloat(value: string | undefined, fallback: number): number {
  const parsed = parseFloat(value ?? '');
  return Number.isNaN(parsed) || !Number.isFinite(parsed) ? fallback : parsed;
}

export function buildApp(): FastifyInstance {
  const app = fastify({
    logger: {
      level: process.env.NODE_ENV === 'test' ? 'silent' : 'info',
      transport:
        process.env.NODE_ENV === 'development'
          ? {
              target: 'pino-pretty',
              options: {
                translateTime: 'HH:MM:ss Z',
                ignore: 'pid,hostname',
              },
            }
          : undefined,
    },
  });

  // Register sensible plugin for utility response helpers (like reply.badRequest())
  app.register(fastifySensible);

  // Register routes
  app.register(healthRoutes);
  app.register(webhookRoutes);

  // Start background worker after server is ready
  app.addHook('onReady', async () => {
    if (process.env.NODE_ENV !== 'test') {
      const llmService = new LlmSimulatorService({
        minDelayMs: safeParseInt(process.env.LLM_MIN_DELAY_MS, 500),
        maxDelayMs: safeParseInt(process.env.LLM_MAX_DELAY_MS, 3000),
        failureRate: safeParseFloat(process.env.LLM_FAILURE_RATE, 0.2),
      });

      const stopWorker = startWorker(
        messageQueue,
        app.log,
        llmService,
        {
          maxRetries: safeParseInt(process.env.WORKER_MAX_RETRIES, 3),
          baseRetryDelayMs: safeParseInt(process.env.WORKER_BASE_RETRY_DELAY_MS, 1000),
        },
      );

      // Register graceful shutdown hook to stop worker when server closes
      app.addHook('onClose', async () => {
        app.log.info('Shutting down queue worker...');
        await stopWorker();
        app.log.info('Queue worker stopped gracefully');
      });
    }
  });

  return app;
}
