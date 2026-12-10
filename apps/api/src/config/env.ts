// Environment configuration (spec section 12.2), validated at startup.
import { z } from 'zod';
import { isValidTimeZone } from '../domain/time.js';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  SUPABASE_URL: z.url(),
  SUPABASE_ANON_KEY: z.string().min(20),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  FRONTEND_ORIGIN: z.string().min(1),
  CAMPUS_TIMEZONE: z.string().refine(isValidTimeZone, 'Must be an IANA time zone').default('Asia/Tokyo'),
  MAX_ACTIVE_BOOKINGS_PER_USER: z.coerce.number().int().min(1).max(100).default(5),
  CHECKIN_GRACE_MINUTES: z.coerce.number().int().min(0).max(120).default(15),
});

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
  /** Allowed CORS origins. FRONTEND_ORIGIN may list several, comma-separated. */
  frontendOrigins: string[];
  campusTimezone: string;
  maxActiveBookingsPerUser: number;
  checkinGraceMinutes: number;
}

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${problems}`);
  }
  const env = parsed.data;
  return {
    nodeEnv: env.NODE_ENV,
    port: env.PORT,
    supabaseUrl: env.SUPABASE_URL,
    supabaseAnonKey: env.SUPABASE_ANON_KEY,
    supabaseServiceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
    frontendOrigins: env.FRONTEND_ORIGIN.split(',')
      .map((o) => o.trim().replace(/\/$/, ''))
      .filter(Boolean),
    campusTimezone: env.CAMPUS_TIMEZONE,
    maxActiveBookingsPerUser: env.MAX_ACTIVE_BOOKINGS_PER_USER,
    checkinGraceMinutes: env.CHECKIN_GRACE_MINUTES,
  };
}
