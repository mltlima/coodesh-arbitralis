import { FastifyBaseLogger } from 'fastify';
import { MessageQueue } from './queue.js';
import { LlmSimulatorService } from '../services/llm-simulator.service.js';

export function startWorker(
  queue: MessageQueue,
  logger: FastifyBaseLogger,
  llmService: LlmSimulatorService,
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
      // Process the message through the simulated LLM service
      const llmResponse = await llmService.process(payload.body);

      // Log simulating final response dispatch back to the user
      logger.info({
        msg: 'Response dispatched to user',
        messageId: id,
        direction: 'outbound',
        from: payload.to, // Iaxi replies (from the recipient address)
        to: payload.from, // To the sender
        responseLength: llmResponse.text.length,
        llmLatencyMs: llmResponse.latencyMs,
      });

      queue.markCompleted(id);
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
