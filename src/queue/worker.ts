import { FastifyBaseLogger } from 'fastify';
import { MessageQueue } from './queue.js';
import { LlmSimulatorService } from '../services/llm-simulator.service.js';
import { safeParseInt } from '../helpers/safe-parse.js';

export interface WorkerConfig {
  maxRetries: number;
  baseRetryDelayMs: number;
}

export function startWorker(
  queue: MessageQueue,
  logger: FastifyBaseLogger,
  llmService: LlmSimulatorService,
  config: WorkerConfig = { maxRetries: 3, baseRetryDelayMs: 1000 },
): () => Promise<void> {
  const { maxRetries, baseRetryDelayMs } = config;
  const pollIntervalMs = Math.max(1, safeParseInt(process.env.QUEUE_POLL_INTERVAL_MS, 500));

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
      const currentRetry = item.retryCount;

      if (currentRetry < maxRetries) {
        // Exponential backoff: baseRetryDelayMs * 2^retryCount
        const backoffMs = baseRetryDelayMs * Math.pow(2, currentRetry);
        queue.requeueForRetry(id, backoffMs);

        logger.warn({
          msg: 'Message processing failed, scheduling retry',
          messageId: id,
          error: errorMessage,
          retryCount: currentRetry + 1,
          maxRetries,
          nextRetryInMs: backoffMs,
        });
      } else {
        // Exhausted all retries — move to DLQ
        queue.moveToDlq(id, errorMessage);
        logger.error({
          msg: 'Message moved to DLQ after exhausting retries',
          messageId: id,
          error: errorMessage,
          totalAttempts: currentRetry + 1,
        });
      }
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
