import { createApp } from './app.js';
import { start } from './idp.js';

await start(createApp({ logger: true }));
