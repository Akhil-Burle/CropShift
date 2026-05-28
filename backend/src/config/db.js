import mongoose from 'mongoose';
import dns from 'dns';

function isSrvConnectionString(mongoUri) {
  return typeof mongoUri === 'string' && mongoUri.startsWith('mongodb+srv://');
}

function applyDnsFallback() {
  const customServers = process.env.MONGO_DNS_SERVERS;

  if (customServers) {
    const servers = customServers
      .split(',')
      .map((server) => server.trim())
      .filter(Boolean);

    if (servers.length > 0) {
      dns.setServers(servers);
      return;
    }
  }

  dns.setServers(['1.1.1.1', '8.8.8.8']);
}

export async function connectDatabase(mongoUri) {
  if (!mongoUri) {
    throw new Error('MONGO_URI is required');
  }

  mongoose.set('strictQuery', true);

  try {
    await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000,
    });
  } catch (error) {
    if (!isSrvConnectionString(mongoUri) || error?.code !== 'ECONNREFUSED') {
      throw error;
    }

    applyDnsFallback();

    await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000,
    });
  }

  return mongoose.connection;
}
