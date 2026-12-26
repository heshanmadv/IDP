import Fastify from 'fastify';
import { addPlatform } from './idp.js';

export function createApp(options) {
  const app = Fastify(options);
  addPlatform(app);

  // An example. Replace it with your own code.
  app.get('/', async () => ({ service: 'help-desk-tickets', message: 'Hello' }));

  return app;
}
