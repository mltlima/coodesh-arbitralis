import { WebhookPayload } from '../schemas/webhook.schema.js';

export type QueueItemStatus = 'pending' | 'processing' | 'completed' | 'failed';

export interface QueueItem {
  id: string;
  payload: WebhookPayload;
  status: QueueItemStatus;
  createdAt: Date;
  processedAt?: Date;
  completedAt?: Date;
  error?: string;
  retryCount: number;
  nextRetryAt?: Date;
}

export interface QueueStatus {
  pending: number;
  processing: number;
  completed: number;
  failed: number;
  total: number;
  dlq: number;
}

export class MessageQueue {
  private items: QueueItem[] = [];
  private deadLetterItems: QueueItem[] = [];

  /**
   * Enqueues a new message for processing.
   */
  public enqueue(id: string, payload: WebhookPayload): QueueItem {
    const item: QueueItem = {
      id,
      payload,
      status: 'pending',
      createdAt: new Date(),
      retryCount: 0,
    };
    this.items.push(item);
    return item;
  }

  /**
   * Retrieves the oldest pending item that is not in backoff and marks it as processing.
   * Returns null if no eligible pending items exist.
   */
  public dequeue(): QueueItem | null {
    const now = Date.now();
    const item = this.items.find(
      (i) => i.status === 'pending' && (!i.nextRetryAt || i.nextRetryAt.getTime() <= now)
    );
    if (!item) {
      return null;
    }
    item.status = 'processing';
    item.processedAt = new Date();
    return item;
  }

  /**
   * Requeues an item for retry, incrementing its retry count and setting nextRetryAt.
   */
  public requeueForRetry(id: string, backoffMs: number): void {
    const item = this.items.find((i) => i.id === id);
    if (item) {
      item.status = 'pending';
      item.retryCount += 1;
      item.nextRetryAt = new Date(Date.now() + backoffMs);
      item.error = undefined;
      item.processedAt = undefined;
      item.completedAt = undefined;
    }
  }

  /**
   * Moves a queue item to the Dead Letter Queue.
   */
  public moveToDlq(id: string, finalError: string): void {
    const index = this.items.findIndex((i) => i.id === id);
    if (index !== -1) {
      const item = this.items[index];
      item.status = 'failed';
      item.error = finalError;
      item.completedAt = new Date();
      this.items.splice(index, 1);
      this.deadLetterItems.push(item);
    }
  }

  /**
   * Returns the count of items in the Dead Letter Queue.
   */
  public getDlqStatus(): { total: number } {
    return { total: this.deadLetterItems.length };
  }

  /**
   * Returns all items currently in the Dead Letter Queue.
   */
  public getDlqItems(): QueueItem[] {
    return [...this.deadLetterItems];
  }

  /**
   * Marks a queue item as successfully processed.
   */
  public markCompleted(id: string): void {
    const item = this.items.find((i) => i.id === id);
    if (item) {
      item.status = 'completed';
      item.completedAt = new Date();
    }
  }

  /**
   * Marks a queue item as failed with an error message.
   */
  public markFailed(id: string, error: string): void {
    const item = this.items.find((i) => i.id === id);
    if (item) {
      item.status = 'failed';
      item.completedAt = new Date();
      item.error = error;
    }
  }

  /**
   * Returns counters representing the current state of the queue.
   */
  public getStatus(): QueueStatus {
    const counts = {
      pending: 0,
      processing: 0,
      completed: 0,
      failed: 0,
    };

    for (const item of this.items) {
      counts[item.status]++;
    }

    return {
      ...counts,
      dlq: this.deadLetterItems.length,
      total: this.items.length,
    };
  }

  /**
   * Retrieves an item by its ID. Primarily for testing and debugging.
   */
  public getItem(id: string): QueueItem | undefined {
    return this.items.find((i) => i.id === id) || this.deadLetterItems.find((i) => i.id === id);
  }

  /**
   * Clears all items in the queue and DLQ. Critical for test isolation.
   */
  public reset(): void {
    this.items = [];
    this.deadLetterItems = [];
  }
}

// Export a single instance to be shared across webhook route and worker.
export const messageQueue = new MessageQueue();
