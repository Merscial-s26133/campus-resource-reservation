// Supabase clients and gateways for the API. The service role key is used
// only here, on the server (section 9.2).
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AppConfig } from '../config/env.js';

export const RESOURCE_IMAGES_BUCKET = 'resource-images';

export function createServiceClient(config: AppConfig): SupabaseClient {
  return createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/** Verifies access tokens (section 9.1). */
export interface AuthGateway {
  /** Returns the user id for a valid token, or null. */
  verifyAccessToken(token: string): Promise<{ id: string; email: string | null } | null>;
}

export class SupabaseAuthGateway implements AuthGateway {
  constructor(private readonly client: SupabaseClient) {}

  async verifyAccessToken(token: string) {
    const { data, error } = await this.client.auth.getUser(token);
    if (error || !data.user) return null;
    return { id: data.user.id, email: data.user.email ?? null };
  }
}

/** Object storage for resource photos (section 5.5). */
export interface StorageGateway {
  upload(path: string, bytes: Buffer, contentType: string): Promise<void>;
  remove(path: string): Promise<void>;
  publicUrl(path: string): string;
}

export class SupabaseStorageGateway implements StorageGateway {
  constructor(private readonly client: SupabaseClient) {}

  async upload(path: string, bytes: Buffer, contentType: string) {
    const { error } = await this.client.storage
      .from(RESOURCE_IMAGES_BUCKET)
      .upload(path, bytes, { contentType, upsert: false, cacheControl: '86400' });
    if (error) throw new Error(`Storage upload failed: ${error.message}`);
  }

  async remove(path: string) {
    const { error } = await this.client.storage.from(RESOURCE_IMAGES_BUCKET).remove([path]);
    if (error) throw new Error(`Storage delete failed: ${error.message}`);
  }

  publicUrl(path: string) {
    return this.client.storage.from(RESOURCE_IMAGES_BUCKET).getPublicUrl(path).data.publicUrl;
  }
}
