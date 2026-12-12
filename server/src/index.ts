import Fastify from 'fastify';
import cors from '@fastify/cors';
import { ZodError } from 'zod';
import { runStartupMigrations } from './db/index.js';
import { seedDatabase } from './db/seed.js';
import { accountRoutes } from './routes/accounts.js';
import { categoryRoutes } from './routes/categories.js';
import { paymentMethodRoutes } from './routes/paymentMethods.js';
import { yearRoutes } from './routes/years.js';

const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? '0.0.0.0';

function extractErrorMessages(error: unknown): string {
  const messages: string[] = [];
  let current: unknown = error;

  while (current && typeof current === 'object') {
    if ('message' in current && typeof current.message === 'string') {
      messages.push(current.message);
    }
    current = 'cause' in current ? current.cause : null;
  }

  return messages.join(' | ');
}

async function bootstrap(): Promise<void> {
  runStartupMigrations();
  seedDatabase();

  const app = Fastify({
    logger: true,
  });

  await app.register(cors, {
    origin: true,
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ZodError) {
      return reply.status(400).send({
        message: 'Dados inválidos enviados na requisição.',
        issues: error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }

    const fullMessage = extractErrorMessages(error);
    if (fullMessage.includes('UNIQUE constraint failed')) {
      let conflictMessage = 'Já existe um registro cadastrado com este nome.';
      if (fullMessage.includes('accounts.name')) {
        conflictMessage = 'Já existe uma conta cadastrada com este nome.';
      } else if (fullMessage.includes('categories.name')) {
        conflictMessage = 'Já existe uma categoria cadastrada com este nome.';
      } else if (fullMessage.includes('payment_methods.name')) {
        conflictMessage = 'Já existe uma forma de pagamento cadastrada com este nome.';
      }

      return reply.status(409).send({
        message: conflictMessage,
      });
    }

    app.log.error(error);
    return reply.status(500).send({
      message: 'Erro interno no servidor.',
    });
  });

  app.get('/api/health', async () => {
    return { status: 'ok' };
  });

  await app.register(accountRoutes, { prefix: '/api/accounts' });
  await app.register(categoryRoutes, { prefix: '/api/categories' });
  await app.register(paymentMethodRoutes, { prefix: '/api/payment-methods' });
  await app.register(yearRoutes, { prefix: '/api/years' });

  await app.listen({ port: PORT, host: HOST });
}

bootstrap().catch((err) => {
  console.error('Failed to start Talvy server:', err);
  process.exit(1);
});