import mongoose from 'mongoose';
import { env } from './env';

let connectionPromise: Promise<typeof mongoose> | null = null;

export async function connectDatabase(): Promise<void> {
  if (mongoose.connection.readyState === 1) {
    return;
  }

  mongoose.set('strictQuery', true);

  if (!connectionPromise) {
    connectionPromise = mongoose
      .connect(env.mongodbUri, {
        autoIndex: !env.isProduction,
        serverSelectionTimeoutMS: 10000,
      })
      .then((m) => {
        console.log(`[DB] Connected to MongoDB: ${m.connection.name}`);
        return m;
      })
      .catch((err) => {
        connectionPromise = null;
        throw err;
      });
  }

  await connectionPromise;
}

export async function disconnectDatabase(): Promise<void> {
  connectionPromise = null;
  await mongoose.disconnect();
  console.log('[DB] Disconnected from MongoDB');
}
