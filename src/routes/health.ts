import { FastifyInstance, FastifyPluginAsync } from 'fastify';
import { messageQueue, QueueStatus } from '../queue/queue.js';

interface HealthResponse {
  status: string;
  timestamp: string;
  uptime: number;
  queue: QueueStatus;
}

const healthRoutes: FastifyPluginAsync = async (fastify: FastifyInstance) => {
  fastify.get<{ Reply: HealthResponse }>('/health', async (_request, reply) => {
    return reply.send({
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      queue: messageQueue.getStatus(),
    });
  });
};

export default healthRoutes;
