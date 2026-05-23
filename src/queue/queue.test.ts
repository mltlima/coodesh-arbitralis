import { describe, it, expect, beforeEach, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { messageQueue, MessageQueue } from './queue.js';
import { startWorker } from './worker.js';
import { buildApp } from '../app.js';
import { FastifyInstance, FastifyBaseLogger } from 'fastify';
import { LlmSimulatorService } from '../services/llm-simulator.service.js';

describe('MessageQueue & Background Worker', () => {
  describe('Queue Operations', () => {
    beforeEach(() => {
      messageQueue.reset();
    });


    it('1. should enqueue a new item with pending status', () => {
      const payload = {
        from: '+5511999999999',
        to: '+5511888888888',
        body: 'Fila teste',
      };

      const item = messageQueue.enqueue('msg-123', payload);

      expect(item.id).toBe('msg-123');
      expect(item.status).toBe('pending');
      expect(item.payload).toEqual(payload);
      expect(item.createdAt).toBeInstanceOf(Date);
      expect(item.processedAt).toBeUndefined();
    });

    it('2. should dequeue items in FIFO (First-In, First-Out) order', () => {
      const payload1 = { from: 'A', to: 'B', body: 'Mensagem 1' };
      const payload2 = { from: 'A', to: 'B', body: 'Mensagem 2' };

      messageQueue.enqueue('id-1', payload1);
      messageQueue.enqueue('id-2', payload2);

      const first = messageQueue.dequeue();
      expect(first?.id).toBe('id-1');
      expect(first?.status).toBe('processing');
      expect(first?.processedAt).toBeInstanceOf(Date);

      const second = messageQueue.dequeue();
      expect(second?.id).toBe('id-2');

      const third = messageQueue.dequeue();
      expect(third).toBeNull();
    });

    it('3. should return null when dequeueing from an empty queue', () => {
      const item = messageQueue.dequeue();
      expect(item).toBeNull();
    });

    it('4. should mark an item as completed and set completedAt timestamp', () => {
      const payload = { from: 'A', to: 'B', body: 'Completar' };
      messageQueue.enqueue('id-10', payload);
      messageQueue.dequeue(); // Mark as processing

      messageQueue.markCompleted('id-10');

      const item = messageQueue.getItem('id-10');
      expect(item?.status).toBe('completed');
      expect(item?.completedAt).toBeInstanceOf(Date);
      expect(item?.error).toBeUndefined();
    });

    it('5. should mark an item as failed and record the error message', () => {
      const payload = { from: 'A', to: 'B', body: 'Falhar' };
      messageQueue.enqueue('id-20', payload);
      messageQueue.dequeue(); // Mark as processing

      messageQueue.markFailed('id-20', 'API Timeout simulated');

      const item = messageQueue.getItem('id-20');
      expect(item?.status).toBe('failed');
      expect(item?.completedAt).toBeInstanceOf(Date);
      expect(item?.error).toBe('API Timeout simulated');
    });

    it('6. should return accurate queue counters via getStatus', () => {
      messageQueue.enqueue('1', { from: 'A', to: 'B', body: 'x' });
      messageQueue.enqueue('2', { from: 'A', to: 'B', body: 'x' });
      messageQueue.enqueue('3', { from: 'A', to: 'B', body: 'x' });
      messageQueue.enqueue('4', { from: 'A', to: 'B', body: 'x' });

      // dequeue two items -> processing
      messageQueue.dequeue();
      messageQueue.dequeue();

      // complete one
      messageQueue.markCompleted('1');

      // fail one
      messageQueue.markFailed('2', 'err');

      const status = messageQueue.getStatus();
      expect(status).toEqual({
        pending: 2,
        processing: 0, // Since 1 was completed and 2 was failed, both are no longer processing
        completed: 1,
        failed: 1,
        total: 4,
        dlq: 0,
      });
    });

    it('7. should clear all items and reset counters on reset()', () => {
      messageQueue.enqueue('id-reset', { from: 'A', to: 'B', body: 'x' });
      expect(messageQueue.getStatus().total).toBe(1);

      messageQueue.reset();

      expect(messageQueue.getStatus().total).toBe(0);
      expect(messageQueue.getItem('id-reset')).toBeUndefined();
    });

    it('11. should initialize retryCount to 0 on enqueue', () => {
      const payload = { from: 'A', to: 'B', body: 'x' };
      const item = messageQueue.enqueue('msg-retry-init', payload);
      expect(item.retryCount).toBe(0);
      expect(item.nextRetryAt).toBeUndefined();
    });

    it('12. should requeueForRetry, incrementing retryCount and setting nextRetryAt', () => {
      const payload = { from: 'A', to: 'B', body: 'x' };
      messageQueue.enqueue('msg-requeue', payload);
      messageQueue.dequeue(); // processing
      
      messageQueue.requeueForRetry('msg-requeue', 1000);
      
      const item = messageQueue.getItem('msg-requeue');
      expect(item?.status).toBe('pending');
      expect(item?.retryCount).toBe(1);
      expect(item?.nextRetryAt).toBeInstanceOf(Date);
      expect(item?.nextRetryAt!.getTime()).toBeGreaterThanOrEqual(Date.now() + 950);
      expect(item?.processedAt).toBeUndefined();
      expect(item?.completedAt).toBeUndefined();
      expect(item?.error).toBeUndefined();
    });

    it('13. should skip dequeueing items whose nextRetryAt is in the future', () => {
      const payload = { from: 'A', to: 'B', body: 'x' };
      messageQueue.enqueue('msg-future', payload);
      messageQueue.dequeue(); // processing
      
      // Requeue 10 seconds into the future
      messageQueue.requeueForRetry('msg-future', 10000);
      
      // Should not be dequeued
      const firstTry = messageQueue.dequeue();
      expect(firstTry).toBeNull();
      
      // Verify nextRetryAt exists
      const item = messageQueue.getItem('msg-future');
      expect(item?.nextRetryAt).toBeInstanceOf(Date);
    });

    it('14. should moveToDlq, removing item from items and pushing to deadLetterItems', () => {
      const payload = { from: 'A', to: 'B', body: 'x' };
      messageQueue.enqueue('msg-dlq', payload);
      
      messageQueue.moveToDlq('msg-dlq', 'Simulated ultimate failure');
      
      const status = messageQueue.getStatus();
      expect(status.dlq).toBe(1);
      expect(status.total).toBe(0); // Exited the main queue length
      expect(status.failed).toBe(0); // Status failed count in items is 0
      
      const item = messageQueue.getItem('msg-dlq');
      expect(item).toBeDefined(); // Found because getItem checks both
      expect(item?.status).toBe('failed');
      expect(item?.error).toBe('Simulated ultimate failure');
      expect(item?.completedAt).toBeInstanceOf(Date);
      
      const dlqItems = messageQueue.getDlqItems();
      expect(dlqItems).toHaveLength(1);
      expect(dlqItems[0].id).toBe('msg-dlq');
      expect(messageQueue.getDlqStatus().total).toBe(1);
    });

    it('15. should include dlq in status, and reset it on reset()', () => {
      const payload = { from: 'A', to: 'B', body: 'x' };
      messageQueue.enqueue('msg-reset-dlq', payload);
      messageQueue.moveToDlq('msg-reset-dlq', 'err');
      
      expect(messageQueue.getStatus().dlq).toBe(1);
      
      messageQueue.reset();
      
      expect(messageQueue.getStatus().dlq).toBe(0);
      expect(messageQueue.getDlqItems()).toHaveLength(0);
    });
  });

  describe('Worker Functionality & Graceful Shutdown', () => {
    let dummyLogger: FastifyBaseLogger;

    beforeEach(() => {
      messageQueue.reset();
      dummyLogger = {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
      } as unknown as FastifyBaseLogger;
      process.env.QUEUE_POLL_INTERVAL_MS = '50'; // fast polling for tests
    });

    afterEach(() => {
      delete process.env.QUEUE_POLL_INTERVAL_MS;
    });

    it('8. should poll, process enqueued messages, and shut down gracefully', async () => {
      const payload = { from: 'WorkerTest', to: 'B', body: 'Quero propor um acordo' };
      messageQueue.enqueue('msg-worker', payload);

      // Instancia um LLM simulator super rápido e sem falhas para os testes
      const llmService = new LlmSimulatorService({ minDelayMs: 5, maxDelayMs: 10, failureRate: 0 });

      // Start worker
      const stopWorker = startWorker(messageQueue, dummyLogger, llmService);

      // Wait enough time for polling (50ms) + simulated async delay (10ms)
      await new Promise((resolve) => setTimeout(resolve, 150));

      const item = messageQueue.getItem('msg-worker');
      expect(item?.status).toBe('completed');
      expect(dummyLogger.info).toHaveBeenCalledWith(expect.stringContaining('Starting background queue worker'));
      
      // Verifica o log estruturado do disparo da resposta de volta ao usuário
      expect(dummyLogger.info).toHaveBeenCalledWith(expect.objectContaining({
        msg: 'Response dispatched to user',
        messageId: 'msg-worker',
        direction: 'outbound',
        from: 'B',
        to: 'WorkerTest',
        responseLength: expect.any(Number),
        llmLatencyMs: expect.any(Number),
      }));

      // Clean up worker
      await stopWorker();
      expect(dummyLogger.info).toHaveBeenCalledWith(expect.objectContaining({
        msg: 'Queue worker stopped gracefully',
      }));
    });

    it('9. should handle worker errors by flagging failure on items', async () => {
      const faultyQueue = new MessageQueue();
      faultyQueue.enqueue('msg-faulty', { from: 'x', to: 'y', body: 'fail' });

      // Instancia um LLM simulator configurado para sempre falhar
      const llmService = new LlmSimulatorService({ minDelayMs: 5, maxDelayMs: 10, failureRate: 1 });

      const stopWorker = startWorker(faultyQueue, dummyLogger, llmService, { maxRetries: 0, baseRetryDelayMs: 1000 });
      await new Promise((resolve) => setTimeout(resolve, 150));

      const item = faultyQueue.getItem('msg-faulty');
      expect(item?.status).toBe('failed');
      expect(item?.error).toContain('LLM request failed: service timeout (simulated)');
      expect(dummyLogger.error).toHaveBeenCalledWith(expect.objectContaining({
        msg: 'Message moved to DLQ after exhausting retries',
        messageId: 'msg-faulty',
        error: 'LLM request failed: service timeout (simulated)',
      }));

      await stopWorker();
    });

    it('16. should retry failed LLM processes using exponential backoff up to maxRetries, then move to DLQ', async () => {
      const faultyQueue = new MessageQueue();
      faultyQueue.enqueue('msg-retry-dlq', { from: 'x', to: 'y', body: 'fail' });

      const llmService = new LlmSimulatorService({ minDelayMs: 5, maxDelayMs: 10, failureRate: 1 });

      const stopWorker = startWorker(faultyQueue, dummyLogger, llmService, {
        maxRetries: 2,
        baseRetryDelayMs: 10,
      });

      await new Promise((resolve) => setTimeout(resolve, 300));

      const status = faultyQueue.getStatus();
      expect(status.dlq).toBe(1);

      expect(dummyLogger.warn).toHaveBeenCalledTimes(2);
      expect(dummyLogger.warn).toHaveBeenCalledWith(expect.objectContaining({
        msg: 'Message processing failed, scheduling retry',
        messageId: 'msg-retry-dlq',
        retryCount: 1,
      }));
      expect(dummyLogger.warn).toHaveBeenCalledWith(expect.objectContaining({
        msg: 'Message processing failed, scheduling retry',
        messageId: 'msg-retry-dlq',
        retryCount: 2,
      }));

      expect(dummyLogger.error).toHaveBeenCalledWith(expect.objectContaining({
        msg: 'Message moved to DLQ after exhausting retries',
        messageId: 'msg-retry-dlq',
        totalAttempts: 3,
      }));

      await stopWorker();
    });

    it('17. should move to DLQ directly on failure if maxRetries is 0', async () => {
      const faultyQueue = new MessageQueue();
      faultyQueue.enqueue('msg-direct-dlq', { from: 'x', to: 'y', body: 'fail' });

      const llmService = new LlmSimulatorService({ minDelayMs: 5, maxDelayMs: 10, failureRate: 1 });

      const stopWorker = startWorker(faultyQueue, dummyLogger, llmService, {
        maxRetries: 0,
        baseRetryDelayMs: 10,
      });

      await new Promise((resolve) => setTimeout(resolve, 150));

      const status = faultyQueue.getStatus();
      expect(status.dlq).toBe(1);

      expect(dummyLogger.warn).not.toHaveBeenCalled();
      expect(dummyLogger.error).toHaveBeenCalledWith(expect.objectContaining({
        msg: 'Message moved to DLQ after exhausting retries',
        messageId: 'msg-direct-dlq',
        totalAttempts: 1,
      }));

      await stopWorker();
    });

    it('18. should respect backoff and not poll items before nextRetryAt', async () => {
      const faultyQueue = new MessageQueue();
      faultyQueue.enqueue('msg-backoff-respect', { from: 'x', to: 'y', body: 'fail' });

      const llmService = new LlmSimulatorService({ minDelayMs: 5, maxDelayMs: 10, failureRate: 1 });

      const stopWorker = startWorker(faultyQueue, dummyLogger, llmService, {
        maxRetries: 2,
        baseRetryDelayMs: 10000,
      });

      await new Promise((resolve) => setTimeout(resolve, 150));

      const item = faultyQueue.getItem('msg-backoff-respect');
      expect(item?.status).toBe('pending');
      expect(item?.retryCount).toBe(1);

      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(item?.retryCount).toBe(1);

      await stopWorker();
    });
  });

  describe('Server & Endpoint Integration', () => {
    let app: FastifyInstance;

    beforeAll(async () => {
      app = buildApp();
      await app.ready();
    });

    afterAll(async () => {
      await app.close();
    });

    beforeEach(() => {
      messageQueue.reset();
    });

    it('10. should automatically enqueue message on webhook POST and expose state in GET /health', async () => {
      // 1. Queue should start empty
      let healthRes = await app.inject({ method: 'GET', url: '/health' });
      let healthData = JSON.parse(healthRes.payload);
      expect(healthData.queue.total).toBe(0);

      // 2. Post to webhook
      const webhookRes = await app.inject({
        method: 'POST',
        url: '/webhook',
        payload: {
          from: '+5511999999999',
          to: '+5511888888888',
          body: 'Hello queue integration',
          messageId: 'webhook-to-queue-id',
        },
      });

      expect(webhookRes.statusCode).toBe(200);
      const webhookData = JSON.parse(webhookRes.payload);
      expect(webhookData.id).toBe('webhook-to-queue-id');

      // 3. Verify message is in the queue
      const item = messageQueue.getItem('webhook-to-queue-id');
      expect(item).toBeDefined();
      expect(item?.status).toBe('pending');
      expect(item?.payload.body).toBe('Hello queue integration');

      // 4. Verify queue status is reflected in health check endpoint
      healthRes = await app.inject({ method: 'GET', url: '/health' });
      healthData = JSON.parse(healthRes.payload);
      expect(healthData.queue.total).toBe(1);
      expect(healthData.queue.pending).toBe(1);
    });
  });
});
