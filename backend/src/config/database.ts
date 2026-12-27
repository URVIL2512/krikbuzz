import dns from 'node:dns';
import mongoose from 'mongoose';
import { logger } from '../utils/logger.js';

const FALLBACK_DNS_SERVERS = ['8.8.8.8', '1.1.1.1'];

function extractSrvHost(uri: string): string | null {
  const match = uri.match(/^mongodb\+srv:\/\/(?:[^@]+@)?([^/?]+)/);
  return match ? match[1] : null;
}

async function ensureSrvResolvable(host: string): Promise<void> {
  try {
    await dns.promises.resolveSrv(`_mongodb._tcp.${host}`);
  } catch (error) {
    logger.warn(
      { err: error },
      'Default DNS resolver could not resolve the mongodb+srv record, retrying with public DNS',
    );
    dns.setServers(FALLBACK_DNS_SERVERS);
  }
}

export async function connectDatabase(uri: string): Promise<void> {
  const srvHost = extractSrvHost(uri);
  if (srvHost) await ensureSrvResolvable(srvHost);
  mongoose.set('strictQuery', true);
  mongoose.connection.on('disconnected', () => logger.warn('MongoDB disconnected'));
  mongoose.connection.on('connected', () => logger.info('MongoDB connected'));
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000, maxPoolSize: 20 });
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
}
