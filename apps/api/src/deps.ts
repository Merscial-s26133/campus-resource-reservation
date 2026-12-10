// Dependencies injected into the application. Tests replace the repository,
// the gateways and the clock.
import type { AppConfig } from './config/env.js';
import type { AuthGateway, StorageGateway } from './lib/supabase.js';
import type { Repository } from './repositories/types.js';

export interface Logger {
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
}

export interface AppDeps {
  config: AppConfig;
  repo: Repository;
  auth: AuthGateway;
  storage: StorageGateway;
  clock: () => Date;
  logger: Logger;
  /** Disable rate limiting (tests only). */
  disableRateLimit?: boolean;
}

/** JSON lines on stdout. Never pass tokens, passwords or keys here (section 9.4). */
export const consoleLogger: Logger = {
  info: (message, meta) => console.info(JSON.stringify({ level: 'info', message, ...meta })),
  warn: (message, meta) => console.warn(JSON.stringify({ level: 'warn', message, ...meta })),
  error: (message, meta) => console.error(JSON.stringify({ level: 'error', message, ...meta })),
};

export const silentLogger: Logger = { info: () => {}, warn: () => {}, error: () => {} };
