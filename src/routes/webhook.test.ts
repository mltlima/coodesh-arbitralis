import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../app.js';
import { FastifyInstance } from 'fastify';

describe('POST /webhook', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = buildApp();
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('1. should return 200 OK and generate an id for valid payload without optional fields', async () => {
    const payload = {
      from: '+5511999999999',
      to: '+5511888888888',
      body: 'Olá, preciso resolver um conflito',
    };

    const response = await app.inject({
      method: 'POST',
      url: '/webhook',
      payload,
    });

    expect(response.statusCode).toBe(200);

    const body = JSON.parse(response.payload);
    expect(body).toHaveProperty('status', 'received');
    expect(body).toHaveProperty('id');
    expect(body.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i); // is UUID v4
  });

  it('2. should return 200 OK and use the provided messageId as id if specified', async () => {
    const customId = 'wamid.HBgNNTUxMTk5OTk5OTk5OQ==';
    const payload = {
      from: '+5511999999999',
      to: '+5511888888888',
      body: 'Olá, preciso resolver um conflito',
      messageId: customId,
    };

    const response = await app.inject({
      method: 'POST',
      url: '/webhook',
      payload,
    });

    expect(response.statusCode).toBe(200);

    const body = JSON.parse(response.payload);
    expect(body.status).toBe('received');
    expect(body.id).toBe(customId);
  });

  it('3. should return 200 OK for valid payload with timestamp', async () => {
    const payload = {
      from: '+5511999999999',
      to: '+5511888888888',
      body: 'Olá, preciso resolver um conflito',
      timestamp: new Date().toISOString(),
    };

    const response = await app.inject({
      method: 'POST',
      url: '/webhook',
      payload,
    });

    expect(response.statusCode).toBe(200);
  });

  it('4. should return 400 Bad Request if request body is empty', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/webhook',
      headers: { 'Content-Type': 'application/json' },
    });

    expect(response.statusCode).toBe(400);
  });

  it('5. should return 400 Bad Request if from is missing', async () => {
    const payload = {
      to: '+5511888888888',
      body: 'Olá, preciso resolver um conflito',
    };

    const response = await app.inject({
      method: 'POST',
      url: '/webhook',
      payload,
    });

    expect(response.statusCode).toBe(400);

    const body = JSON.parse(response.payload);
    expect(body.message).toContain("body must have required property 'from'");
  });

  it('6. should return 400 Bad Request if body is empty string', async () => {
    const payload = {
      from: '+5511999999999',
      to: '+5511888888888',
      body: '',
    };

    const response = await app.inject({
      method: 'POST',
      url: '/webhook',
      payload,
    });

    expect(response.statusCode).toBe(400);

    const body = JSON.parse(response.payload);
    expect(body.message).toContain('body/body must NOT have fewer than 1 characters');
  });

  it('7. should return 400 Bad Request if body exceeds 4096 characters', async () => {
    const payload = {
      from: '+5511999999999',
      to: '+5511888888888',
      body: 'a'.repeat(4097),
    };

    const response = await app.inject({
      method: 'POST',
      url: '/webhook',
      payload,
    });

    expect(response.statusCode).toBe(400);

    const body = JSON.parse(response.payload);
    expect(body.message).toContain('body/body must NOT have more than 4096 characters');
  });

  it('8. should return 404 Not Found for GET /webhook', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/webhook',
    });

    expect(response.statusCode).toBe(404);
  });

  it('9. should return 200 OK for valid payload with all optional fields (timestamp + messageId)', async () => {
    const customId = 'wamid.HBgNNTUxMTk5OTk5OTk5OQ==';
    const payload = {
      from: '+5511999999999',
      to: '+5511888888888',
      body: 'Olá, preciso resolver um conflito',
      timestamp: new Date().toISOString(),
      messageId: customId,
    };

    const response = await app.inject({
      method: 'POST',
      url: '/webhook',
      payload,
    });

    expect(response.statusCode).toBe(200);

    const body = JSON.parse(response.payload);
    expect(body.status).toBe('received');
    expect(body.id).toBe(customId);
  });

  it('10. should return 400 Bad Request if additional properties are present', async () => {
    const payload = {
      from: '+5511999999999',
      to: '+5511888888888',
      body: 'Olá, preciso resolver um conflito',
      extraField: 'hack',
    };

    const response = await app.inject({
      method: 'POST',
      url: '/webhook',
      payload,
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.payload);
    expect(body.message).toContain('body must NOT have additional properties');
  });

  it('11. should return 400 Bad Request if timestamp format is not a valid date-time', async () => {
    const payload = {
      from: '+5511999999999',
      to: '+5511888888888',
      body: 'Olá, preciso resolver um conflito',
      timestamp: 'não-é-data',
    };

    const response = await app.inject({
      method: 'POST',
      url: '/webhook',
      payload,
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.payload);
    expect(body.message).toContain('body/timestamp must match format "date-time"');
  });
});
