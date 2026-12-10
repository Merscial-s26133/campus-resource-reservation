// Build-time configuration (spec section 12.2). Only public values live here:
// the service role key must never appear in the web bundle (section 9.2).
const read = (key: keyof ImportMetaEnv, fallback = ''): string =>
  ((import.meta.env[key] as string | undefined) ?? fallback).trim();

export const env = {
  apiUrl: read('VITE_API_URL', 'http://localhost:4000').replace(/\/$/, ''),
  supabaseUrl: read('VITE_SUPABASE_URL'),
  supabaseAnonKey: read('VITE_SUPABASE_ANON_KEY'),
  campusTimezone: read('VITE_CAMPUS_TIMEZONE', 'Asia/Tokyo'),
};

export const isConfigured = Boolean(env.supabaseUrl && env.supabaseAnonKey);
