import { readLimitedBody } from "./body";

export class AssistantError extends Error {
  constructor(message: string, readonly status = 502) {
    super(message);
  }
}

function serviceBase(base: string, name: "AI_BASE_URL" | "AI_SPEECH_BASE_URL") {
  const url = URL.canParse(base) ? new URL(base) : null;
  const local = url?.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (!url || (url.protocol !== "https:" && !local) || url.username || url.password || url.search || url.hash) {
    throw new AssistantError(name + " 配置有误，请检查服务地址。", 503);
  }
  return url.href.replace(/\/+$/, "");
}

// 只从 CRM 的服务端运行环境取值。避免误用其他应用、其他服务商的通用密钥。
export function assistantSettings() {
  const key = process.env.AI_API_KEY?.trim();
  const mode = process.env.AI_API_MODE?.trim() || "chat";
  const model = process.env.AI_MODEL?.trim() || "gpt-6.2-sol";
  const base = process.env.AI_BASE_URL?.trim() || "https://zkee.ai/v1";

  if (!key) throw new AssistantError("尚未配置 API Key，可先手动录入。", 503);
  if (mode !== "chat" && mode !== "responses") {
    throw new AssistantError("AI_API_MODE 配置有误，请选择 chat 或 responses。", 503);
  }
  return { key, mode, model, base: serviceBase(base, "AI_BASE_URL") };
}

export function speechSettings() {
  const model = process.env.AI_SPEECH_MODEL?.trim();
  const key = process.env.AI_SPEECH_API_KEY?.trim();
  const base = process.env.AI_SPEECH_BASE_URL?.trim();
  // 兼容只指定了旧转写模型的安装。每次请求只允许选择一个服务。
  const provider = process.env.AI_SPEECH_PROVIDER?.trim().toLowerCase() ||
    (model === "asr-1.0" || key || base ? "minimax" : "openai");
  if (provider === "minimax") {
    if (!key) throw new AssistantError("尚未配置 MiniMax 语音密钥，可继续打字。", 503);
    if (key === process.env.AI_API_KEY?.trim()) {
      throw new AssistantError("请为 MiniMax 语音配置独立的接口密钥。", 503);
    }
    if (model && model !== "asr-1.0") {
      throw new AssistantError("MiniMax 语音模型请配置为 asr-1.0。", 503);
    }
    return { provider, key, base: serviceBase(base || "https://api.minimax.cn/v1", "AI_SPEECH_BASE_URL"), model: "asr-1.0" };
  }
  if (provider !== "openai") throw new AssistantError("语音服务请配置为 minimax 或 openai。", 503);
  if (key || base) {
    if (!key || !base) throw new AssistantError("请同时配置独立的语音地址和语音密钥。", 503);
    return { provider, key, base: serviceBase(base, "AI_SPEECH_BASE_URL"), model: model || "whisper-1" };
  }
  const shared = assistantSettings();
  return { provider, key: shared.key, base: shared.base, model: model || "whisper-1" };
}

export function assistantStatus() {
  let model: string;
  try {
    model = assistantSettings().model;
  } catch (error) {
    const notice = error instanceof AssistantError ? error.message : "请检查 AI 助手配置。";
    return { model: "", notice, speechNotice: "", speechLabel: "" };
  }
  try {
    const speech = speechSettings();
    return { model, notice: "", speechNotice: "", speechLabel: speech.provider === "minimax" ? "MiniMax" : "在线" };
  } catch (error) {
    const speechNotice = error instanceof AssistantError ? error.message : "请检查语音转写配置。";
    return { model, notice: "", speechNotice, speechLabel: "" };
  }
}

export function assistantFailure(error: unknown) {
  const failure = error instanceof AssistantError ? error : new AssistantError("在线模型暂时不可用，请稍后重试。");
  return Response.json({ error: failure.message }, { status: failure.status, headers: { "Cache-Control": "no-store" } });
}

type Endpoint = "chat/completions" | "responses" | "audio/transcriptions" | "speech_to_text";

function speechError(status: number, service: string) {
  const prefix = service + "语音转写";
  if (status === 401 || status === 403) return new AssistantError(prefix + "鉴权失败，请检查语音密钥和权限。");
  if (status === 402) return new AssistantError(prefix + "余额或额度不足，请检查账户。");
  if (status === 429) return new AssistantError(prefix + "请求过于频繁，请稍后再试。", 429);
  if (status === 408 || status === 504) return new AssistantError(prefix + "超时，请稍后再试。", 504);
  if (status === 413) return new AssistantError(prefix + "收到的录音过大，请缩短后再试。", 413);
  if (status === 422) return new AssistantError(prefix + "未接受这段录音，请重新录音或打字。", 422);
  if (status === 404 || status === 405) return new AssistantError(prefix + "接口不存在，请检查语音服务地址。");
  if (status === 400 || status === 415) return new AssistantError(prefix + "参数有误，请检查转写模型和音频格式。");
  return new AssistantError(prefix + "暂时不可用，请稍后重试或直接打字。");
}

function providerError(status: number, endpoint: Endpoint) {
  if (endpoint === "speech_to_text") return speechError(status, "MiniMax ");
  if (endpoint === "audio/transcriptions") return speechError(status, "中转站");
  if (status === 401 || status === 403) return new AssistantError("中转站鉴权失败，请检查 API Key 和模型权限。");
  if (status === 429) return new AssistantError("中转站请求受限，请稍后重试或检查可用额度。", 429);
  if (status === 408 || status === 504) return new AssistantError("在线模型响应超时，请重试。", 504);
  if ([400, 404, 405, 415, 422].includes(status)) {
    return new AssistantError("中转站未接受此请求，请检查接口地址、文字模型和调用协议。");
  }
  return new AssistantError("在线模型暂时不可用，请稍后重试。");
}

export async function requestModel(
  settings: { base: string; key: string },
  endpoint: Endpoint,
  body: object | FormData,
  signal: AbortSignal,
): Promise<unknown> {
  const audio = body instanceof FormData;
  const timeout = AbortSignal.timeout(audio ? 30000 : 40000);
  try {
    const headers = new Headers({ Authorization: "Bearer " + settings.key });
    if (!audio) headers.set("Content-Type", "application/json");
    if (endpoint === "speech_to_text") headers.set("language", "zh");
    const response = await fetch(settings.base + "/" + endpoint, {
      method: "POST", headers, body: audio ? body : JSON.stringify(body),
      signal: AbortSignal.any([signal, timeout]), cache: "no-store", redirect: "error",
    });
    // 只识别已知错误码，不记录或透传上游响应原文。
    if (!response.ok) {
      if (audio && [400, 404, 503].includes(response.status)) {
        const bytes = await readLimitedBody(response, 8192).catch(() => null);
        if (bytes && isMissingModel(bytes)) throw new AssistantError("当前账号未开通此转写模型，请检查模型名称和权限。");
      } else {
        await response.body?.cancel();
      }
      throw providerError(response.status, endpoint);
    }
    const data = await readLimitedBody(response, 256 * 1024);
    if (!data) throw new AssistantError("在线模型返回的内容过长，请简化后重试。");
    return JSON.parse(data.toString("utf8"));
  } catch (error) {
    if (error instanceof AssistantError) throw error;
    if (timeout.aborted) throw providerError(504, endpoint);
    if (error instanceof SyntaxError) throw new AssistantError(audio
      ? "语音服务返回格式异常，请检查转写地址。" : "中转站返回格式异常，请检查接口地址。");
    if (audio) throw new AssistantError("无法连接语音服务，请检查服务器网络和转写地址。");
    throw new AssistantError("无法连接在线模型，请检查服务器网络和中转站地址。");
  }
}

function isMissingModel(bytes: Buffer) {
  try {
    return JSON.parse(bytes.toString("utf8"))?.error?.code === "model_not_found";
  } catch {
    return false;
  }
}
