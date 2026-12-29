import { z } from "zod";
import { readLimitedBody } from "@/lib/assistant/body";
import { recognizeMessage } from "@/lib/assistant/online";
import { assistantFailure } from "@/lib/assistant/provider";
import { MAX_MESSAGE_LENGTH } from "@/lib/assistant/message";

const schema = z.object({ message: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH) }).strict();

export async function POST(request: Request) {
  const body = await readLimitedBody(request, 16 * 1024).catch(() => Buffer.alloc(0));
  if (!body) return Response.json({ error: "消息过长，请精简后再发送。" }, { status: 413 });
  let input: unknown;
  try {
    input = JSON.parse(body.toString("utf8"));
  } catch {
    return Response.json({ error: "消息格式无效。" }, { status: 400 });
  }
  const parsed = schema.safeParse(input);
  if (!parsed.success) return Response.json({ error: "请输入 1 至 2000 字的消息。" }, { status: 400 });
  try {
    const result = await recognizeMessage(parsed.data.message, request.signal);
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return assistantFailure(error);
  }
}
