import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import app from './server/app.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

async function startServer() {
  if (IS_PRODUCTION) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(JSON.stringify({ event: 'server_started', port: PORT, prod: IS_PRODUCTION }));
  });

  // Explicit HTTP server timeouts: keepAliveTimeout exceeds typical reverse-proxy
  // idle windows (~60s) to avoid 502 socket races, and requestTimeout exceeds model retries.
  server.requestTimeout = 70_000;
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
}

startServer().catch((err) => {
  const errorClass = err instanceof Error ? err.name : 'StartupError';
  console.error(JSON.stringify({ event: 'server_start_failed', errorClass }));
  process.exit(1);
});
