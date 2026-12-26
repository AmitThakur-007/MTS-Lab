import {
  createApp,
  createSpaFallbackHandler,
  createStaticDistMiddleware,
  missingAssetHandler,
} from './app';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';

dotenv.config();

async function startDevServer() {
  const app = createApp();
  const portArgIndex = process.argv.indexOf('--port');
  const cliPort = portArgIndex !== -1 ? Number(process.argv[portArgIndex + 1]) : null;
  const PORT = cliPort && !isNaN(cliPort)
    ? cliPort
    : (process.env.PORT && process.env.PORT !== '8080' ? parseInt(process.env.PORT, 10) : 3000);

  if (process.env.NODE_ENV !== 'production') {
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } catch (viteErr: any) {
      console.warn('[VITE DEV SERVER NOTICE]', viteErr?.message || viteErr);
      const distPath = path.join(process.cwd(), 'dist');
      if (fs.existsSync(distPath)) {
        app.use(createStaticDistMiddleware(distPath));
        app.use(missingAssetHandler);
        app.get('*', createSpaFallbackHandler(distPath));
      }
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log('--------------------------------------------------');
    console.log(`🚀 MTS LAB SERVER RUNNING ON PORT ${PORT}`);
    console.log(`💻 LOCAL: http://localhost:${PORT}`);
    console.log('⚡ BACKEND: Supabase PostgreSQL + Supabase Auth');
    console.log('--------------------------------------------------');
  });
}

startDevServer().catch(console.error);
