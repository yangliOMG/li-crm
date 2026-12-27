import { randomUUID } from "node:crypto";
import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { removeUploads, thumbPath, THUMB_DIR, UPLOAD_DIR, type PhotoFile } from "@/lib/uploads";
import { ALLOWED_MIME, MAX_PHOTOS, MAX_PHOTO_SIZE, photoError } from "@/lib/photo";

async function thumbnail(buffer: Buffer, mime: string) {
  try {
    const source = sharp(buffer);
    const { format } = await source.metadata();
    if ("image/" + format !== mime) return null;
    return await source.autoOrient().resize(360, 360, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 78 }).toBuffer();
  } catch {
    return null;
  }
}

export async function readPhotoForm(request: Request) {
  // 给 multipart 文件字段预留请求头空间，超大请求不再整体读入内存。
  if (Number(request.headers.get("content-length")) > MAX_PHOTOS * MAX_PHOTO_SIZE + 1024 * 1024) {
    return Response.json({ error: "上传的照片过大" }, { status: 413 });
  }
  const form = await request.formData().catch(() => null);
  if (!form) return Response.json({ error: "请使用表单上传照片" }, { status: 400 });

  const files = form.getAll("files");
  if (!files.every((entry) => entry instanceof File)) {
    return Response.json({ error: "照片字段无效" }, { status: 400 });
  }
  const error = photoError(files);
  if (error) return Response.json({ error }, { status: 400 });

  // 先生成文件描述，供记录校验使用。校验通过之前不写入磁盘。
  const uploads = files.map((file) => ({
    file,
    photo: {
      filename: randomUUID() + ALLOWED_MIME.get(file.type),
      mimeType: file.type,
      size: file.size,
    },
  }));
  return { form, uploads };
}

export type PhotoUploads = { file: File; photo: PhotoFile }[];

export async function writePhotos(uploads: PhotoUploads) {
  // 串行解码，避免多张手机原图同时展开。任何一张失败都撤销本批写入。
  const written: string[] = [];
  try {
    await mkdir(THUMB_DIR, { recursive: true });
    for (const { file, photo: { filename } } of uploads) {
      const buffer = Buffer.from(await file.arrayBuffer());
      const thumb = await thumbnail(buffer, file.type);
      if (!thumb) {
        await removeUploads(written);
        return Response.json({ error: "图片损坏或格式不符，请重新选择" }, { status: 400 });
      }
      await writeFile(path.join(UPLOAD_DIR, filename), buffer, { flag: "wx" });
      written.push(filename);
      await writeFile(thumbPath(filename), thumb, { flag: "wx" });
    }
    return null;
  } catch (error) {
    await removeUploads(written);
    console.error("照片写入失败", error);
    return Response.json({ error: "照片保存失败，请稍后重试" }, { status: 500 });
  }
}
