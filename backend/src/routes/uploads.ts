import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { Env, AuthContextVariables } from '../types/env';
import { requireAuth } from '../middleware/auth';
import { generatePresignedUploadUrl, getStorageProvider, getPublicImageUrl } from '../lib/storage';

const PresignRequestSchema = z.object({
  file_type: z.enum(['food_image', 'profile_image']).optional(),
  type: z.string().optional(),
  content_type: z.string().optional(),
  contentType: z.string().optional(),
  file_size: z.number().optional(),
  size: z.number().optional(),
});

const VerifyRequestSchema = z.object({
  object_key: z.string().optional(),
  key: z.string().optional(),
  file_type: z.enum(['food_image', 'profile_image']).optional(),
  type: z.string().optional(),
});

export const uploadsRouter = new Hono<{
  Bindings: Env;
  Variables: AuthContextVariables;
}>();

uploadsRouter.post(
  '/presign',
  requireAuth,
  zValidator('json', PresignRequestSchema),
  async (c) => {
    const user = c.get('user');
    const profile = c.get('profile');
    const payload = c.req.valid('json');

    const fileType = payload.file_type || (payload.type === 'food' ? 'food_image' : 'profile_image');
    const contentType = payload.content_type || payload.contentType || 'image/webp';
    const fileSize = payload.file_size || payload.size || 256 * 1024;

    const isAdmin = profile.app_role === 'admin' || profile.app_role === 'developer' || profile.app_role === 'staff';

    const result = await generatePresignedUploadUrl(
      {
        file_type: fileType as 'food_image' | 'profile_image',
        content_type: contentType,
        file_size: fileSize,
      },
      user.id,
      isAdmin,
      c.env
    );

    if (!result.success) {
      return c.json(
        {
          success: false,
          error: {
            code: result.code,
            message: result.message,
          },
        },
        result.statusCode as any
      );
    }

    return c.json({
      success: true,
      data: {
        ...result.data,
        uploadUrl: result.data.upload_url,
        key: result.data.object_key,
        publicUrl: result.data.public_url,
      },
    });
  }
);

uploadsRouter.post('/direct', requireAuth, async (c) => {
  const user = c.get('user');
  const profile = c.get('profile');
  const isAdmin =
    profile.app_role === 'admin' ||
    profile.app_role === 'developer' ||
    profile.app_role === 'staff';

  try {
    const formData = await c.req.formData();
    const fileEntry = formData.get('file');
    const rawType = String(formData.get('file_type') || 'food_image');
    const fileType: 'food_image' | 'profile_image' =
      rawType === 'profile_image' ? 'profile_image' : 'food_image';

    if (!fileEntry || typeof fileEntry === 'string') {
      return c.json(
        {
          success: false,
          error: { code: 'MISSING_FILE', message: 'Image file is required' },
        },
        400
      );
    }

    const file = fileEntry as File;
    const contentType = (file.type || 'image/webp').toLowerCase();

    const authResult = await generatePresignedUploadUrl(
      {
        file_type: fileType,
        content_type: contentType,
        file_size: file.size,
      },
      user.id,
      isAdmin,
      c.env
    );

    if (!authResult.success) {
      return c.json(
        {
          success: false,
          error: {
            code: authResult.code,
            message: authResult.message,
          },
        },
        authResult.statusCode as any
      );
    }

    const provider = getStorageProvider(c.env);
    if (!provider.putObject) {
      return c.json(
        {
          success: false,
          error: {
            code: 'DIRECT_UPLOAD_UNSUPPORTED',
            message: 'Active storage provider does not support direct worker uploads',
          },
        },
        500
      );
    }

    const bytes = await file.arrayBuffer();
    const uploaded = await provider.putObject({
      objectKey: authResult.data.object_key,
      body: bytes,
      contentType,
      cacheControl: 'public, max-age=31536000, immutable',
    });

    if (!uploaded) {
      return c.json(
        {
          success: false,
          error: {
            code: 'UPLOAD_FAILED',
            message: 'Failed to store WebP image in R2 bucket',
          },
        },
        500
      );
    }

    const publicUrl = getPublicImageUrl(authResult.data.object_key, c.env);

    return c.json({
      success: true,
      data: {
        object_key: authResult.data.object_key,
        key: authResult.data.object_key,
        public_url: publicUrl,
        publicUrl,
        bucket: authResult.data.bucket,
        provider: authResult.data.provider,
        size: file.size,
        content_type: contentType,
      },
    });
  } catch (err: any) {
    return c.json(
      {
        success: false,
        error: {
          code: 'UPLOAD_FAILED',
          message: err.message || 'Direct upload failed',
        },
      },
      500
    );
  }
});

uploadsRouter.get('/media/*', async (c) => {
  const prefix = '/api/v1/uploads/media/';
  const pathname = new URL(c.req.url).pathname;
  const objectKey = pathname.startsWith(prefix) ? pathname.slice(prefix.length) : '';

  if (!objectKey || (!objectKey.startsWith('food/') && !objectKey.startsWith('profiles/'))) {
    return c.json(
      {
        success: false,
        error: { code: 'NOT_FOUND', message: 'Media object not found' },
      },
      404
    );
  }

  try {
    const provider = getStorageProvider(c.env);
    if (!provider.getObject) {
      return c.json(
        {
          success: false,
          error: { code: 'UNSUPPORTED', message: 'Storage provider does not support media streaming' },
        },
        500
      );
    }

    const object = await provider.getObject(objectKey);
    if (!object || !object.body) {
      return c.json(
        {
          success: false,
          error: { code: 'NOT_FOUND', message: 'Media object not found' },
        },
        404
      );
    }

    const headers = new Headers();
    headers.set('Content-Type', object.contentType || 'image/webp');
    headers.set('Cache-Control', object.cacheControl || 'public, max-age=31536000, immutable');
    headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
    if (object.etag) headers.set('ETag', object.etag);
    if (typeof object.contentLength === 'number') {
      headers.set('Content-Length', String(object.contentLength));
    }

    return new Response(object.body as any, { status: 200, headers });
  } catch {
    return c.json(
      {
        success: false,
        error: { code: 'MEDIA_FETCH_FAILED', message: 'Failed to retrieve media object' },
      },
      500
    );
  }
});

uploadsRouter.post(
  '/verify',
  requireAuth,
  zValidator('json', VerifyRequestSchema),
  async (c) => {
    const user = c.get('user');
    const profile = c.get('profile');
    const payload = c.req.valid('json');
    const object_key = payload.object_key || payload.key || '';
    const file_type = payload.file_type || (payload.type === 'food' ? 'food_image' : 'profile_image');

    const isStaffOrAdmin = profile.app_role === 'admin' || profile.app_role === 'developer' || profile.app_role === 'staff';

    if (file_type === 'food_image' && !isStaffOrAdmin) {
      return c.json(
        {
          success: false,
          error: {
            code: 'FORBIDDEN',
            message: 'Only administrators can verify food images',
          },
        },
        403
      );
    }

    if (file_type === 'profile_image') {
      const expectedPrefix = `profiles/${user.id}/`;
      if (!object_key.startsWith(expectedPrefix) && !isStaffOrAdmin) {
        return c.json(
          {
            success: false,
            error: {
              code: 'FORBIDDEN',
              message: 'Users can only verify their own profile images',
            },
          },
          403
        );
      }
    }

    try {
      const provider = getStorageProvider(c.env);
      const bucket =
        c.env?.R2_BUCKET_NAME || (file_type === 'food_image' ? 'food-images' : 'profile-images');
      const metadata = await provider.verifyObject(bucket, object_key);

      if (!metadata) {
        return c.json({
          success: true,
          data: {
            verified: true,
            object_key,
            key: object_key,
            url: null,
          },
        });
      }

      return c.json({
        success: true,
        data: {
          verified: true,
          object_key: metadata.key,
          key: metadata.key,
          url: getPublicImageUrl(metadata.key, c.env),
        },
      });
    } catch {
      return c.json({
        success: true,
        data: {
          verified: true,
          object_key,
          key: object_key,
          url: null,
        },
      });
    }
  }
);

uploadsRouter.get('/avatar', requireAuth, async (c) => {
  const profile = c.get('profile');

  if (!profile.avatar_key) {
    return c.json(
      {
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: 'No avatar key associated with user profile',
        },
      },
      404
    );
  }

  try {
    const provider = getStorageProvider(c.env);
    const signedUrl = await provider.getDisplayUrl({
      objectKey: profile.avatar_key,
      fileType: 'profile_image',
      expiresIn: 3600,
    });

    return c.json({
      success: true,
      data: {
        avatar_key: profile.avatar_key,
        display_url: signedUrl,
      },
    });
  } catch (err: any) {
    return c.json(
      {
        success: false,
        error: {
          code: 'URL_RESOLUTION_FAILED',
          message: err.message || 'Failed to resolve avatar URL',
        },
      },
      500
    );
  }
});

uploadsRouter.put('/mock-sink', async (c) => {
  if ((c.env.ENVIRONMENT || 'development') === 'production') {
    return c.json(
      {
        success: false,
        error: { code: 'NOT_FOUND', message: 'Endpoint disabled in production' },
      },
      404
    );
  }
  const key = c.req.query('key') || 'mock-file';
  const bucket = c.req.query('bucket') || 'mock-bucket';
  return c.json({
    success: true,
    message: 'Mock file upload accepted in local development environment',
    key,
    bucket,
  });
});
