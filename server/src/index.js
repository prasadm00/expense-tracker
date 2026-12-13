import mongoose from 'mongoose';
import { config, assertConfig } from './config.js';
import { connectDb } from './db.js';
import { createApp } from './app.js';
import { runMigrations } from './migrations.js';

assertConfig();
await connectDb(config.mongoUri);
await runMigrations();
const server = createApp().listen(config.port, () => console.log(`API listening on :${config.port}`));

const shutdown = (sig) => {
  console.log(`${sig} received, shutting down`);
  server.close(async () => { await mongoose.disconnect(); process.exit(0); });
  setTimeout(() => process.exit(1), 10000).unref();
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
