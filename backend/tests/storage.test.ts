import { describe, it, expect, vi, beforeEach } from 'vitest';
import app from '../src/index';
import * as supabaseLib from '../src/lib/supabase';
import {
  getStorageProvider,
  SupabaseStorageProvider,
  R2StorageProvider,
  getPublicImageUrl,
} from '../src/lib/storage';
import type { Env } from '../src/types/env';

describe('Storage Provider & Security Test Suite', () => {
  const mockAdminUser = {
    id: 'adm-100',
    email: 'admin@college.edu',
  };

  const mockAdminProfile = {
    id: 'adm-100',
    display_name: 'Super Admin',
    avatar_key: null,
    account_type: 'staff_t' as const,
    requested_account_type: 'staff_t' as const,
    approved_account_type: 'staff_t' as const,
    staff_approval_status: 'approved' as const,
    reviewed_by: null,
    reviewed_at: null,
    app_role: 'admin' as const,
    created_at: '2026-10-20T10:00:00.000Z',
    updated_at: '2026-10-20T10:00:00.000Z',
  };

  const mockCustomerUser = {
    id: 'usr-200',
    email: 'student@college.edu',
  };

  const mockCustomerProfile = {
    id: 'usr-200',
    display_name: 'Pooja Student',
    avatar_key: 'profiles/usr-200/avatar.jpg',
    account_type: 'student' as const,
    requested_account_type: 'student' as const,
    approved_account_type: 'student' as const,
    staff_approval_status: 'not_requested' as const,
    reviewed_by: null,
    reviewed_at: null,
    app_role: 'customer' as const,
    created_at: '2026-10-20T10:00:00.000Z',
    updated_at: '2026-10-20T10:00:00.000Z',
  };

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('defaults to R2StorageProvider when STORAGE_PROVIDER is unset and requires R2 credentials in production or explicit r2 mode', () => {
    const providerDefaultDev = getStorageProvider({});
    expect(providerDefaultDev.providerName).toBe('r2');
    expect(providerDefaultDev).toBeInstanceOf(R2StorageProvider);

    expect(() => getStorageProvider({ ENVIRONMENT: 'production' })).toThrowError(
      /Cloudflare R2 storage provider is missing required credentials/
    );

    const providerExplicitSupabase = getStorageProvider({ STORAGE_PROVIDER: 'supabase' });
    expect(providerExplicitSupabase.providerName).toBe('supabase');
    expect(providerExplicitSupabase).toBeInstanceOf(SupabaseStorageProvider);

    const r2Env: Env = {
      R2_ACCOUNT_ID: 'acc-123',
      R2_ACCESS_KEY_ID: 'key-123',
      R2_SECRET_ACCESS_KEY: 'sec-123',
      R2_BUCKET_NAME: 'cafeteriacev',
    };
    const providerDefaultR2 = getStorageProvider(r2Env);
    expect(providerDefaultR2.providerName).toBe('r2');
    expect(providerDefaultR2).toBeInstanceOf(R2StorageProvider);
  });

  it('selects R2StorageProvider when STORAGE_PROVIDER="r2" and credentials are provided', () => {
    const r2Env: Env = {
      STORAGE_PROVIDER: 'r2',
      R2_ACCOUNT_ID: 'acc-123',
      R2_ACCESS_KEY_ID: 'key-123',
      R2_SECRET_ACCESS_KEY: 'sec-123',
      R2_BUCKET_NAME: 'test-bucket',
    };
    const provider = getStorageProvider(r2Env);
    expect(provider.providerName).toBe('r2');
    expect(provider).toBeInstanceOf(R2StorageProvider);
  });

  it('throws clear configuration error when STORAGE_PROVIDER="r2" but credentials are missing', () => {
    const incompleteEnv: Env = {
      STORAGE_PROVIDER: 'r2',
    };
    expect(() => getStorageProvider(incompleteEnv)).toThrowError(
      /Cloudflare R2 storage provider is missing required credentials/
    );
  });

  it('throws clear error when an unsupported storage provider is configured', () => {
    const invalidEnv: any = {
      STORAGE_PROVIDER: 'unsupported_s3_mock',
    };
    expect(() => getStorageProvider(invalidEnv)).toThrowError(
      /Unsupported storage provider: "unsupported_s3_mock"/
    );
  });

  it('rejects food image upload when user is not an administrator', async () => {
    const provider = new SupabaseStorageProvider({});
    const result = await provider.createUploadAuthorization({
      fileType: 'food_image',
      contentType: 'image/jpeg',
      fileSize: 1024 * 100,
      userId: 'usr-200',
      isAdmin: false,
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.code).toBe('FORBIDDEN');
      expect(result.statusCode).toBe(403);
    }
  });

  it('rejects profile image upload when user is unauthenticated', async () => {
    const provider = new SupabaseStorageProvider({});
    const result = await provider.createUploadAuthorization({
      fileType: 'profile_image',
      contentType: 'image/png',
      fileSize: 1024 * 50,
      userId: '',
      isAdmin: false,
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.code).toBe('UNAUTHORIZED');
      expect(result.statusCode).toBe(401);
    }
  });

  it('scopes customer profile images strictly to their user ID directory', async () => {
    const provider = new SupabaseStorageProvider({});
    const result = await provider.createUploadAuthorization({
      fileType: 'profile_image',
      contentType: 'image/png',
      fileSize: 1024 * 50,
      userId: 'usr-200',
      isAdmin: false,
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.object_key).toMatch(/^profiles\/usr-200\/.*\.png$/);
      expect(result.data.bucket).toBe('profile-images');
      expect(result.data.public_url).toBeNull();
    }
  });

  it('rejects non-WebP MIME types on R2StorageProvider', async () => {
    const provider = new R2StorageProvider({
      STORAGE_PROVIDER: 'r2',
      R2_ACCOUNT_ID: 'acc-123',
      R2_ACCESS_KEY_ID: 'key-123',
      R2_SECRET_ACCESS_KEY: 'sec-123',
      R2_BUCKET_NAME: 'cafeteriacev',
    });
    const result = await provider.createUploadAuthorization({
      fileType: 'food_image',
      contentType: 'image/png',
      fileSize: 1024,
      userId: 'adm-100',
      isAdmin: true,
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.code).toBe('INVALID_MIME_TYPE');
      expect(result.statusCode).toBe(400);
    }
  });

  it('rejects oversized food image files exceeding 2MB on R2StorageProvider', async () => {
    const provider = new R2StorageProvider({
      STORAGE_PROVIDER: 'r2',
      R2_ACCOUNT_ID: 'acc-123',
      R2_ACCESS_KEY_ID: 'key-123',
      R2_SECRET_ACCESS_KEY: 'sec-123',
      R2_BUCKET_NAME: 'cafeteriacev',
    });
    const result = await provider.createUploadAuthorization({
      fileType: 'food_image',
      contentType: 'image/webp',
      fileSize: 3 * 1024 * 1024,
      userId: 'adm-100',
      isAdmin: true,
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.code).toBe('FILE_TOO_LARGE');
      expect(result.statusCode).toBe(400);
    }
  });

  it('rejects oversized profile image files exceeding 1MB on R2StorageProvider', async () => {
    const provider = new R2StorageProvider({
      STORAGE_PROVIDER: 'r2',
      R2_ACCOUNT_ID: 'acc-123',
      R2_ACCESS_KEY_ID: 'key-123',
      R2_SECRET_ACCESS_KEY: 'sec-123',
      R2_BUCKET_NAME: 'cafeteriacev',
    });
    const result = await provider.createUploadAuthorization({
      fileType: 'profile_image',
      contentType: 'image/webp',
      fileSize: 1.5 * 1024 * 1024,
      userId: 'usr-200',
      isAdmin: false,
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.code).toBe('FILE_TOO_LARGE');
      expect(result.statusCode).toBe(400);
    }
  });

  it('resolves public image URL appropriately for R2 relative keys, Worker proxy fallback, and legacy HTTP URLs', () => {
    const r2CustomDomain = getPublicImageUrl('food/dosa.webp', {
      STORAGE_PROVIDER: 'r2',
      R2_PUBLIC_URL: 'https://storage.shibili.xyz',
    });
    expect(r2CustomDomain).toBe('https://storage.shibili.xyz/food/dosa.webp');

    const r2WorkerFallback = getPublicImageUrl('food/dosa.webp', {});
    expect(r2WorkerFallback).toBe('/api/v1/uploads/media/food/dosa.webp');

    const legacyUrl = getPublicImageUrl('https://tfwodhnfxcynnjqvpbsy.supabase.co/storage/v1/object/public/food-images/food/dosa.png', {
      STORAGE_PROVIDER: 'r2',
      R2_PUBLIC_URL: 'https://storage.shibili.xyz',
    });
    expect(legacyUrl).toBe('https://tfwodhnfxcynnjqvpbsy.supabase.co/storage/v1/object/public/food-images/food/dosa.png');
  });

  it('POST /api/v1/uploads/presign returns R2 upload contract with WebP object key', async () => {
    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: mockAdminUser,
      profile: mockAdminProfile,
    });

    const res = await app.request(
      '/api/v1/uploads/presign',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer admin-token',
        },
        body: JSON.stringify({
          file_type: 'food_image',
          content_type: 'image/webp',
          file_size: 1024 * 120,
        }),
      },
      {
        STORAGE_PROVIDER: 'r2',
        R2_ACCOUNT_ID: 'acc-123',
        R2_ACCESS_KEY_ID: 'key-123',
        R2_SECRET_ACCESS_KEY: 'sec-123',
        R2_BUCKET_NAME: 'cafeteriacev',
        R2_PUBLIC_URL: 'https://storage.shibili.xyz',
      } as Env
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data).toHaveProperty('upload_url');
    expect(body.data.object_key).toMatch(/^food\/.*\.webp$/);
    expect(body.data).toHaveProperty('bucket', 'cafeteriacev');
    expect(body.data).toHaveProperty('provider', 'r2');
    expect(body.data).toHaveProperty('method', 'PUT');
    expect(body.data).toHaveProperty('expires_in', 300);
  });

  it('POST /api/v1/uploads/verify rejects customer attempting to verify another user profile image', async () => {
    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: mockCustomerUser,
      profile: mockCustomerProfile,
    });

    const res = await app.request('/api/v1/uploads/verify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer customer-token',
      },
      body: JSON.stringify({
        object_key: 'profiles/usr-attacker-victim/malicious.webp',
        file_type: 'profile_image',
      }),
    });

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe('FORBIDDEN');
  });

  it('GET /api/v1/uploads/avatar resolves private display URL for authenticated user', async () => {
    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: mockCustomerUser,
      profile: mockCustomerProfile,
    });

    const res = await app.request(
      '/api/v1/uploads/avatar',
      {
        headers: {
          Authorization: 'Bearer customer-token',
        },
      },
      {
        STORAGE_PROVIDER: 'r2',
        R2_ACCOUNT_ID: 'acc-123',
        R2_ACCESS_KEY_ID: 'key-123',
        R2_SECRET_ACCESS_KEY: 'sec-123',
        R2_BUCKET_NAME: 'cafeteriacev',
        R2_PUBLIC_URL: 'https://storage.shibili.xyz',
      } as Env
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.avatar_key).toBe('profiles/usr-200/avatar.jpg');
    expect(body.data.display_url).toBe('https://storage.shibili.xyz/profiles/usr-200/avatar.jpg');
  });
});
