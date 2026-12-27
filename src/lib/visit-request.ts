import { z } from "zod";
import { readPhotoForm, writePhotos, type PhotoUploads } from "@/lib/photo-upload";
import { invalidPhoto, validationError, type VisitPhotoInput } from "@/lib/visit-input";
import { cleanUnusedPhotos } from "@/lib/visit-photos";
import { uploadsExist } from "@/lib/uploads";

// 新照片按 files 字段的顺序填入空位，已有照片继续使用原来的文件描述。
const manifest = z.object({ photos: z.array(z.unknown()) }).passthrough();

export async function withVisitInput<T extends { photos?: VisitPhotoInput[] }>(
  request: Request, schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  save: (visit: T) => Promise<Response>,
): Promise<Response> {
  let input: unknown;
  let uploads: PhotoUploads = [];
  if (request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data")) {
    const batch = await readPhotoForm(request);
    if (batch instanceof Response) return batch;
    uploads = batch.uploads;
    const json = batch.form.get("visit");
    if (typeof json !== "string") return invalidPhoto();
    try {
      input = JSON.parse(json);
    } catch {
      return Response.json({ error: "记录格式无效" }, { status: 400 });
    }
    const draft = manifest.safeParse(input);
    if (!draft.success) return invalidPhoto();
    let index = 0;
    const photos = draft.data.photos.map((p) => p === null ? uploads[index++]?.photo : p);
    if (index !== uploads.length) return invalidPhoto();
    input = { ...draft.data, photos };
  } else {
    input = await request.json().catch(() => null);
  }

  const parsed = schema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  const names = uploads.map(({ photo }) => photo.filename);
  const existing = parsed.data.photos?.filter((p) => !names.includes(p.filename));
  if (existing?.length && !(await uploadsExist(existing))) return invalidPhoto();
  if (!uploads.length) return save(parsed.data);

  const failed = await writePhotos(uploads);
  if (failed) return failed;
  let saved = false;
  try {
    const response = await save(parsed.data);
    saved = response.ok;
    return response;
  } finally {
    // 版本冲突、记录已删除或事务异常时，只清理本次新建且没有被引用的文件。
    if (!saved) await cleanUnusedPhotos(names);
  }
}
