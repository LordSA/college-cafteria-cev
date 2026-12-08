const IMAGE_EXTENSION_PATTERN = /\.(jpe?g|png|webp|avif|gif|bmp|svg|tiff?|ico|heic|heif)$/i;
const DEFAULT_MAX_DIMENSION = 1200;
const DEFAULT_TARGET_BYTES = 350 * 1024;
const MAX_INPUT_BYTES = 25 * 1024 * 1024;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const QUALITY_STEPS = [0.86, 0.8, 0.74, 0.68];

interface DecodedImage {
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void;
  cleanup: () => void;
}

export function isSupportedImageFile(file: File): boolean {
  return file.type.startsWith('image/') || IMAGE_EXTENSION_PATTERN.test(file.name);
}

async function decodeImage(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function' && file.type !== 'image/svg+xml') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width || DEFAULT_MAX_DIMENSION,
        height: bitmap.height || DEFAULT_MAX_DIMENSION,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close(),
      };
    } catch {
    }
  }

  return new Promise<DecodedImage>((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width || DEFAULT_MAX_DIMENSION,
        height: img.naturalHeight || img.height || DEFAULT_MAX_DIMENSION,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Unsupported or unreadable image format'));
    };
    img.src = objectUrl;
  });
}

function encodeCanvasToWebp(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob || blob.type !== 'image/webp') {
          reject(new Error('WebP image optimization is not supported in this browser'));
          return;
        }
        resolve(blob);
      },
      'image/webp',
      quality
    );
  });
}

function getWebpFilename(originalName: string): string {
  const dotIndex = originalName.lastIndexOf('.');
  const stem = dotIndex > 0 ? originalName.slice(0, dotIndex) : originalName;
  return `${stem || 'dish-image'}.webp`;
}

export async function convertAndOptimizeToWebp(
  file: File,
  options?: {
    maxDimension?: number;
    targetMaxBytes?: number;
  }
): Promise<File> {
  if (!isSupportedImageFile(file)) {
    throw new Error('Please choose a valid image file');
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error('Selected image is too large (max 25MB raw file)');
  }

  const maxDimension = options?.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const targetMaxBytes = options?.targetMaxBytes ?? DEFAULT_TARGET_BYTES;
  const decoded = await decodeImage(file);

  try {
    const scale = Math.min(1, maxDimension / Math.max(decoded.width, decoded.height, 1));
    const targetWidth = Math.max(1, Math.round(decoded.width * scale));
    const targetHeight = Math.max(1, Math.round(decoded.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Unable to initialize image optimizer');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    decoded.draw(ctx, targetWidth, targetHeight);

    let bestBlob = await encodeCanvasToWebp(canvas, QUALITY_STEPS[0] ?? 0.86);
    for (const quality of QUALITY_STEPS.slice(1)) {
      if (bestBlob.size <= targetMaxBytes) break;
      bestBlob = await encodeCanvasToWebp(canvas, quality);
    }

    const canReuseOriginalWebp =
      file.type === 'image/webp' &&
      decoded.width <= maxDimension &&
      decoded.height <= maxDimension &&
      file.size <= targetMaxBytes &&
      file.size <= bestBlob.size;

    if (canReuseOriginalWebp) {
      return file;
    }

    return new File([bestBlob], getWebpFilename(file.name), {
      type: 'image/webp',
      lastModified: Date.now(),
    });
  } finally {
    decoded.cleanup();
  }
}

export async function uploadOptimizedFoodImage(
  file: File,
  accessToken: string,
  apiBaseUrl: string
): Promise<{
  imageKey: string;
  previewUrl: string;
}> {
  const optimizedFile = await convertAndOptimizeToWebp(file);
  if (optimizedFile.size > MAX_UPLOAD_BYTES) {
    throw new Error('Optimized WebP image exceeds 5MB limit');
  }

  const presignRes = await fetch(`${apiBaseUrl}/api/v1/uploads/presign`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      file_type: 'food_image',
      content_type: 'image/webp',
      file_size: optimizedFile.size,
      type: 'food',
      contentType: 'image/webp',
    }),
  });

  const presignBody = await presignRes.json();
  if (!presignRes.ok || !presignBody.success) {
    throw new Error(presignBody.error?.message || 'Failed to get upload authorization');
  }

  const uploadUrl = presignBody.data?.uploadUrl || presignBody.data?.upload_url;
  const key = presignBody.data?.key || presignBody.data?.object_key;
  const publicUrl = presignBody.data?.publicUrl || presignBody.data?.public_url;
  const signedHeaders = presignBody.data?.headers as Record<string, string> | undefined;

  const uploadRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      ...signedHeaders,
      'Content-Type': 'image/webp',
    },
    body: optimizedFile,
  });

  if (!uploadRes.ok) {
    throw new Error(`Upload to storage bucket failed (HTTP ${uploadRes.status})`);
  }

  return {
    imageKey: publicUrl || key,
    previewUrl: URL.createObjectURL(optimizedFile),
  };
}
