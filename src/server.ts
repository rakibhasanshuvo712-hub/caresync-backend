import app from './app';
import { connectDatabase, disconnectDatabase } from './config/db';
import { env } from './config/env';

async function bootstrap(): Promise<void> {
  try {
    await connectDatabase();

    const server = app.listen(env.port, () => {
      console.log(
        `[SERVER] CareSync API running on http://localhost:${env.port} (${env.nodeEnv})`,
      );
    });

    const shutdown = async (signal: string) => {
      console.log(`\n[SERVER] Received ${signal}. Closing gracefully...`);
      server.close(async () => {
        await disconnectDatabase();
        process.exit(0);
      });
    };

    process.on('SIGINT', () => void shutdown('SIGINT'));
    process.on('SIGTERM', () => void shutdown('SIGTERM'));
  } catch (err) {
    console.error('[BOOTSTRAP] Failed to start server:', err);
    process.exit(1);
  }
}

void bootstrap();
