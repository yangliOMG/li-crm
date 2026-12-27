import path from "node:path";
import { stat, unlink } from "node:fs/promises";
import { ALLOWED_MIME } from "@/lib/photo";
import type { PhotoDTO } from "@/types/visit";

// 图片是运行时数据，不属于 Next.js 构建产物。
export const UPLOAD_DIR = path.resolve(/* turbopackIgnore: true */ process.env.UPLOAD_DIR || "data/uploads");

// 与上传接口生成的 UUID 文件名一致。读、写关联和清理使用相同的约束。
export const SAFE_FILENAME = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}\.(jpg|jpeg|png|webp|gif)$/i;

export const THUMB_DIR = path.join(UPLOAD_DIR, "thumbs");

export function thumbPath(filename: string) {
  return path.join(THUMB_DIR, filename + ".webp");
}

export function mimeFromFilename(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === ".jpeg") return "image/jpeg";
  for (const [mime, mapped] of ALLOWED_MIME) {
    if (mapped === ext) return mime;
  }
  return "application/octet-stream";
}

export type PhotoFile = Pick<PhotoDTO, "filename" | "mimeType" | "size">;

export async function uploadsExist(photos: PhotoFile[]) {
  const checks = await Promise.all(photos.map(async ({ filename, size, mimeType }) => {
    if (!SAFE_FILENAME.test(filename) || mimeFromFilename(filename) !== mimeType) return false;
    const file = await stat(path.join(UPLOAD_DIR, filename)).catch(() => null);
    return file?.isFile() && file.size === size;
  }));
  return checks.every(Boolean);
}

export async function removeUploads(filenames: string[]) {
  const paths = filenames.filter((name) => SAFE_FILENAME.test(name))
    .flatMap((name) => [path.join(UPLOAD_DIR, name), thumbPath(name)]);
  await Promise.all(paths.map(async (file) => {
    try {
      await unlink(file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") console.error("照片清理失败", error);
    }
  }));
}
