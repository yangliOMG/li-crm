export const MAX_PHOTOS = 12;
export const MAX_PHOTO_SIZE = 8 * 1024 * 1024;
export const ALLOWED_MIME = new Map([
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"],
  ["image/gif", ".gif"],
]);

export function photoError(files: File[], currentCount = 0): string | null {
  if (!files.length) return "请选择照片";
  if (currentCount + files.length > MAX_PHOTOS) return "每条记录最多 12 张照片";
  for (const file of files) {
    if (!ALLOWED_MIME.has(file.type)) return "请选择 JPG、PNG、WebP 或 GIF 图片";
    if (!file.size) return "不能上传空文件";
    if (file.size > MAX_PHOTO_SIZE) return "单张图片不能超过 8 MB";
  }
  return null;
}
