import { MAX_BYTES, SAMPLE_RATE, hasVoice } from "@/lib/assistant/audio";
import { readLimitedBody } from "@/lib/assistant/body";
import { MAX_MESSAGE_LENGTH } from "@/lib/assistant/message";
import { assistantFailure, requestModel, speechSettings } from "@/lib/assistant/provider";

export const runtime = "nodejs";

// 直接给录音数据加 WAV 文件头，无需编码工具和临时文件。
function wav(bytes: Buffer) {
  const file = new Uint8Array(44 + bytes.byteLength);
  const header = Buffer.from(file.buffer, 0, 44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + bytes.byteLength, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // 单声道
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(SAMPLE_RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(bytes.byteLength, 40);
  file.set(bytes, 44);
  return new Blob([file], { type: "audio/wav" });
}

let decoding = false;

function failure(error: string, status: number) {
  return Response.json({ error }, { status });
}

export async function POST(request: Request) {
  if (request.headers.get("content-type") !== "application/octet-stream") {
    return failure("录音格式不支持，请重新录音。", 415);
  }
  const bytes = await readLimitedBody(request, MAX_BYTES).catch(() => Buffer.alloc(0));
  if (!bytes) return failure("单次语音不能超过 60 秒。", 413);
  if (bytes.byteLength < SAMPLE_RATE || bytes.byteLength % 2) return failure("录音太短，请再说一次。", 400);
  if (decoding) return failure("语音识别正忙，请稍后再试。", 429);
  const silent = "没有听清，请靠近麦克风再试。";
  if (!hasVoice(bytes)) return failure(silent, 422);

  decoding = true;
  try {
    const settings = speechSettings();
    const miniMax = settings.provider === "minimax";
    const form = new FormData();
    form.set("model", settings.model);
    if (miniMax) {
      // MiniMax 的 language 是请求头，不能作为表单字段发送。
      form.set("response_format", "json");
      form.set("stream", "false");
    } else {
      form.set("language", "zh");
    }
    form.set("file", wav(bytes), "recording.wav");
    const result = await requestModel(settings, miniMax ? "speech_to_text" : "audio/transcriptions", form, request.signal);
    if (!result || typeof result !== "object" || !("text" in result) || typeof result.text !== "string") {
      return failure("语音转写返回格式异常，请检查转写模型。", 502);
    }
    const text = result.text.trim();
    if (!text) return failure(silent, 422);
    if (text.length > MAX_MESSAGE_LENGTH) return failure("转写文字过长，请缩短录音。", 422);
    return Response.json({ text }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return assistantFailure(error);
  } finally {
    decoding = false;
  }
}
