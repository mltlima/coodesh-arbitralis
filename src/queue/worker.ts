import { FastifyBaseLogger } from 'fastify';
import { MessageQueue } from './queue.js';

export function startWorker(
  queue: MessageQueue,
  logger: FastifyBaseLogger,
): () => Promise<void> {
  const pollIntervalMs = process.env.QUEUE_POLL_INTERVAL_MS
    ? parseInt(process.env.QUEUE_POLL_INTERVAL_MS, 10)
    : 500;

  logger.info(`Starting background queue worker (poll interval: ${pollIntervalMs}ms)`);

  let isProcessing = false;
  let isShuttingDown = false;

  const intervalId = setInterval(async () => {
    // Prevent starting a new processing tick if already busy or shutting down
    if (isProcessing || isShuttingDown) {
      return;
    }

    const item = queue.dequeue();
    if (!item) {
      return; // Fila vazia, aguarda próximo tick
    }

    isProcessing = true;
    const { id, payload } = item;

    logger.info({
      msg: 'Processing message from queue',
      messageId: id,
      from: payload.from,
      to: payload.to,
      bodyLength: payload.body.length,
    });

    try {
      // Simulate asynchronous LLM processing (Part 4 integration placeholder)
      // Standard timeout of 1000ms
      await new Promise((resolve) => setTimeout(resolve, 1000));

      queue.markCompleted(id);
      logger.info({
        msg: 'Message processed successfully',
        messageId: id,
      });
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      queue.markFailed(id, errorMessage);
      logger.error({
        msg: 'Message processing failed',
        messageId: id,
        error: errorMessage,
      });
    } finally {
      isProcessing = false;
    }
  }, pollIntervalMs);

  /**
   * Graceful shutdown cleanup function.
   * Clears interval and waits for any active item processing to complete.
   */
  const stopWorker = async (): Promise<void> => {
    isShuttingDown = true;
    clearInterval(intervalId);

    // If currently processing an item, poll until it's finished
    if (isProcessing) {
      logger.info('Waiting for active queue processing to finish...');
      await new Promise<void>((resolve) => {
        const checkActive = setInterval(() => {
          if (!isProcessing) {
            clearInterval(checkActive);
            resolve();
          }
        }, 50);
      });
    }

    const finalStatus = queue.getStatus();
    logger.info({
      msg: 'Queue worker stopped gracefully',
      finalStatus,
    });
  };

  return stopWorker;
}
