import { describe, it, expect, beforeEach, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { messageQueue, MessageQueue } from './queue.js';
import { startWorker } from './worker.js';
import { buildApp } from '../app.js';
import { FastifyInstance, FastifyBaseLogger } from 'fastify';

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
      });
    });

    it('7. should clear all items and reset counters on reset()', () => {
      messageQueue.enqueue('id-reset', { from: 'A', to: 'B', body: 'x' });
      expect(messageQueue.getStatus().total).toBe(1);

      messageQueue.reset();

      expect(messageQueue.getStatus().total).toBe(0);
      expect(messageQueue.getItem('id-reset')).toBeUndefined();
    });
  });

  describe('Worker Functionality & Graceful Shutdown', () => {
    let dummyLogger: FastifyBaseLogger;

    beforeEach(() => {
      messageQueue.reset();
      dummyLogger = {
        info: vi.fn(),
        error: vi.fn(),
      } as unknown as FastifyBaseLogger;
      process.env.QUEUE_POLL_INTERVAL_MS = '50'; // fast polling for tests
    });

    afterEach(() => {
      delete process.env.QUEUE_POLL_INTERVAL_MS;
    });

    it('8. should poll, process enqueued messages, and shut down gracefully', async () => {
      const payload = { from: 'WorkerTest', to: 'B', body: 'Check background loop' };
      messageQueue.enqueue('msg-worker', payload);

      // Start worker
      const stopWorker = startWorker(messageQueue, dummyLogger);

      // Wait enough time for polling (50ms) + simulated async delay (currently 1000ms, but we can mock timers or just wait)
      // Let's mock setTimeout to bypass the 1000ms delay if we want, or we can just wait 1100ms in real time.
      // Real-time wait is simple and tests integration properly:
      await new Promise((resolve) => setTimeout(resolve, 1100));

      const item = messageQueue.getItem('msg-worker');
      expect(item?.status).toBe('completed');
      expect(dummyLogger.info).toHaveBeenCalledWith(expect.stringContaining('Starting background queue worker'));
      expect(dummyLogger.info).toHaveBeenCalledWith(expect.objectContaining({
        msg: 'Message processed successfully',
        messageId: 'msg-worker',
      }));

      // Clean up worker
      await stopWorker();
      expect(dummyLogger.info).toHaveBeenCalledWith(expect.objectContaining({
        msg: 'Queue worker stopped gracefully',
      }));
    });

    it('9. should handle worker errors by flagging failure on items', async () => {
      // To test error handling, let's temporarily mock queue.markCompleted to throw or mock something
      // Let's create a custom MessageQueue instance for this specific scenario
      const faultyQueue = new MessageQueue();
      faultyQueue.enqueue('msg-faulty', { from: 'x', to: 'y', body: 'fail' });

      // Override faultyQueue dequeue to return an item, but simulate throwing when processing if we mock setTimeout/Promise or let dequeue throw.
      // Wait, we can mock the queue's markCompleted to throw!
      vi.spyOn(faultyQueue, 'markCompleted').mockImplementationOnce(() => {
        throw new Error('Database write error during simulated completion');
      });

      const stopWorker = startWorker(faultyQueue, dummyLogger);
      await new Promise((resolve) => setTimeout(resolve, 1100));

      const item = faultyQueue.getItem('msg-faulty');
      expect(item?.status).toBe('failed');
      expect(item?.error).toContain('Database write error during simulated completion');
      expect(dummyLogger.error).toHaveBeenCalledWith(expect.objectContaining({
        msg: 'Message processing failed',
        messageId: 'msg-faulty',
        error: 'Database write error during simulated completion',
      }));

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
