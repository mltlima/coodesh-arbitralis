import { FastifyInstance, FastifyPluginAsync } from 'fastify';

interface HealthResponse {
  status: string;
  timestamp: string;
  uptime: number;
}

const healthRoutes: FastifyPluginAsync = async (fastify: FastifyInstance) => {
  fastify.get<{ Reply: HealthResponse }>('/health', async (_request, reply) => {
    return reply.send({
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    });
  });
};

export default healthRoutes;
