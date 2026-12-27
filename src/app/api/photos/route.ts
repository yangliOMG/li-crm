import { readPhotoForm, writePhotos } from "@/lib/photo-upload";
import { photoUrl } from "@/types/visit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const batch = await readPhotoForm(request);
  if (batch instanceof Response) return batch;
  const failed = await writePhotos(batch.uploads);
  if (failed) return failed;
  const files = batch.uploads.map(({ photo }) => ({ ...photo, url: photoUrl(photo.filename) }));
  return Response.json({ files }, { status: 201 });
}
