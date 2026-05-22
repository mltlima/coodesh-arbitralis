import fastify, { FastifyInstance } from 'fastify';
import fastifySensible from '@fastify/sensible';
import healthRoutes from './routes/health.js';
import webhookRoutes from './routes/webhook.js';
import { messageQueue } from './queue/queue.js';
import { startWorker } from './queue/worker.js';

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
      const stopWorker = startWorker(messageQueue, app.log);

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
