import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../app.js';
import { FastifyInstance } from 'fastify';

describe('GET /health', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = buildApp();
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('should return 200 OK with health status properties', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/health',
    });

    expect(response.statusCode).toBe(200);

    const body = JSON.parse(response.payload);
    expect(body).toHaveProperty('status', 'ok');
    expect(body).toHaveProperty('timestamp');
    expect(body).toHaveProperty('uptime');
    expect(typeof body.uptime).toBe('number');
  });

  it('should include all complete queue metrics counters', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/health',
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);

    expect(body).toHaveProperty('queue');
    const queue = body.queue;
    expect(typeof queue.pending).toBe('number');
    expect(typeof queue.processing).toBe('number');
    expect(typeof queue.completed).toBe('number');
    expect(typeof queue.failed).toBe('number');
    expect(typeof queue.dlq).toBe('number');
    expect(typeof queue.total).toBe('number');
  });

  it('should return a valid ISO 8601 timestamp', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/health',
    });

    const body = JSON.parse(response.payload);
    const date = new Date(body.timestamp);
    expect(date.toString()).not.toBe('Invalid Date');
    expect(body.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
  });

  it('should not contain any unexpected top-level fields', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/health',
    });

    const body = JSON.parse(response.payload);
    const keys = Object.keys(body).sort();
    expect(keys).toEqual(['queue', 'status', 'timestamp', 'uptime']);
  });
});
