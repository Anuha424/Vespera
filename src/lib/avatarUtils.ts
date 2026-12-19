const MAX_AVATAR_DATA_URL_LENGTH = 44000;

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Не удалось прочитать изображение'));
    };
    img.src = objectUrl;
  });
}

function renderCroppedSquare(
  img: HTMLImageElement,
  size: number,
  mime: 'image/webp' | 'image/jpeg',
  quality: number
): string {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Браузер не поддерживает обработку изображений');
  }

  const minSide = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
  const sx = Math.max(0, ((img.naturalWidth || img.width) - minSide) / 2);
  const sy = Math.max(0, ((img.naturalHeight || img.height) - minSide) / 2);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

  return canvas.toDataURL(mime, quality);
}

export async function compressAvatarImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Выберите изображение формата PNG, JPG или WebP.');
  }
  if (file.type === 'image/svg+xml') {
    throw new Error('SVG-файлы не поддерживаются для аватаров. Используйте PNG, JPG или WebP.');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('Размер исходного файла не должен превышать 12 МБ.');
  }

  const img = await loadImageFromFile(file);

  const attempts: Array<{ size: number; mime: 'image/webp' | 'image/jpeg'; quality: number }> = [
    { size: 160, mime: 'image/webp', quality: 0.84 },
    { size: 160, mime: 'image/jpeg', quality: 0.82 },
    { size: 128, mime: 'image/webp', quality: 0.74 },
    { size: 128, mime: 'image/jpeg', quality: 0.72 },
    { size: 96, mime: 'image/jpeg', quality: 0.68 },
  ];

  for (const attempt of attempts) {
    const dataUrl = renderCroppedSquare(img, attempt.size, attempt.mime, attempt.quality);
    if (
      /^data:image\/(webp|jpeg|png);base64,/i.test(dataUrl) &&
      dataUrl.length <= MAX_AVATAR_DATA_URL_LENGTH
    ) {
      return dataUrl;
    }
  }

  throw new Error('Изображение получилось слишком большим даже после сжатия. Попробуйте другое фото.');
}
