// Production entry point.
import { existsSync } from 'node:fs';
import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import { consoleLogger } from './deps.js';
import { SupabaseAuthGateway, SupabaseStorageGateway, createServiceClient } from './lib/supabase.js';
import { SupabaseRepository } from './repositories/supabase.repository.js';

// Local development reads apps/api/.env. On Render, variables come from the dashboard.
if (existsSync('.env')) process.loadEnvFile('.env');

const config = loadConfig();
const client = createServiceClient(config);

const app = createApp({
  config,
  repo: new SupabaseRepository(client),
  auth: new SupabaseAuthGateway(client),
  storage: new SupabaseStorageGateway(client),
  clock: () => new Date(),
  logger: consoleLogger,
});

const server = app.listen(config.port, () => {
  consoleLogger.info('API listening', {
    port: config.port,
    timezone: config.campusTimezone,
    origins: config.frontendOrigins,
  });
});

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    consoleLogger.info('Shutting down', { signal });
    server.close(() => process.exit(0));
  });
}
