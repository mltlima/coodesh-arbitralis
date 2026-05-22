import { FastifyInstance, FastifyPluginAsync } from 'fastify';
import { WebhookPayload, WebhookResponse, webhookSchema } from '../schemas/webhook.schema.js';
import crypto from 'node:crypto';
import { messageQueue } from '../queue/queue.js';

const webhookRoutes: FastifyPluginAsync = async (fastify: FastifyInstance) => {
  fastify.post<{ Body: WebhookPayload; Reply: WebhookResponse }>(
    '/webhook',
    { schema: webhookSchema },
    async (request, reply) => {
      const payload = request.body;
      const id = payload.messageId || crypto.randomUUID();

      // Log the received message with structured details
      request.log.info({
        msg: 'Message received at webhook',
        messageId: id,
        from: payload.from,
        to: payload.to,
        bodyLength: payload.body.length,
      });

      // Enqueue message for async processing
      messageQueue.enqueue(id, payload);

      return reply.code(200).send({
        status: 'received',
        id,
      });
    }
  );
};

export default webhookRoutes;
