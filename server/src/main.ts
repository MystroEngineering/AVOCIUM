import { createApp } from './bootstrap';
import { config } from './config';
import { logger } from './common/logger';

async function main() {
  const app = await createApp();
  app.enableShutdownHooks();
  await app.listen(config().PORT);
  logger.info('api_demarree', { port: config().PORT, environnement: config().NODE_ENV });
}

main().catch(error => {
  logger.error('demarrage_impossible', { message: (error as Error).message });
  process.exit(1);
});
