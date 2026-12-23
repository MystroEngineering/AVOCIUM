import { createServer } from 'vite';
import { settings, startServer } from './index.mjs';

const config = settings();
await startServer({ ...config, host: '127.0.0.1' });
const vite = await createServer({ server: { host: '0.0.0.0', proxy: { '/api': `http://127.0.0.1:${config.port}` } } });
await vite.listen();
vite.printUrls();
