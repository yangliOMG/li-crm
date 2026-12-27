import path from "node:path";
import { readFile } from "node:fs/promises";
import { mimeFromFilename, SAFE_FILENAME, thumbPath, UPLOAD_DIR } from "@/lib/uploads";

export const runtime = "nodejs";

type Context = { params: Promise<{ filename: string }> };

export async function GET(request: Request, context: Context) {
  const { filename } = await context.params;
  if (!SAFE_FILENAME.test(filename)) return new Response("Bad Request", { status: 400 });

  try {
    // 旧照片没有缩略图时仍然可读，无需迁移已有文件。
    const thumb = new URL(request.url).searchParams.get("thumb") === "1"
      ? await readFile(thumbPath(filename)).catch(() => null) : null;
    const buffer = thumb ?? await readFile(path.join(UPLOAD_DIR, filename));
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": thumb ? "image/webp" : mimeFromFilename(filename),
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("Not Found", { status: 404 });
  }
}
