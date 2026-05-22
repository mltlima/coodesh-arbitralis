import * as dotenv from 'dotenv';
import { buildApp } from './app.js';

// Load environment variables
dotenv.config();

const port = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const host = '0.0.0.0'; // Essential for Docker / Cloud deployment compatibility

const app = buildApp();

const start = async () => {
  try {
    await app.listen({ port, host });
    // app.log is automatically set up by Fastify with Pino
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
};

start();
