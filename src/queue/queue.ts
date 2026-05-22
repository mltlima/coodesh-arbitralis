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
}

export interface QueueStatus {
  pending: number;
  processing: number;
  completed: number;
  failed: number;
  total: number;
}

export class MessageQueue {
  private items: QueueItem[] = [];

  /**
   * Enqueues a new message for processing.
   */
  public enqueue(id: string, payload: WebhookPayload): QueueItem {
    const item: QueueItem = {
      id,
      payload,
      status: 'pending',
      createdAt: new Date(),
    };
    this.items.push(item);
    return item;
  }

  /**
   * Retrieves the oldest pending item and marks it as processing.
   * Returns null if no pending items exist.
   */
  public dequeue(): QueueItem | null {
    const item = this.items.find((i) => i.status === 'pending');
    if (!item) {
      return null;
    }
    item.status = 'processing';
    item.processedAt = new Date();
    return item;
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
      total: this.items.length,
    };
  }

  /**
   * Retrieves an item by its ID. Primarily for testing and debugging.
   */
  public getItem(id: string): QueueItem | undefined {
    return this.items.find((i) => i.id === id);
  }

  /**
   * Clears all items in the queue. Critical for test isolation.
   */
  public reset(): void {
    this.items = [];
  }
}

// Export a single instance to be shared across webhook route and worker.
export const messageQueue = new MessageQueue();
