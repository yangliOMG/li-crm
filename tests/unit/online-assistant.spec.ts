import { expect, test } from "@playwright/test";
import { POST as recognize } from "@/app/api/assistant/route";
import { POST as transcribe } from "@/app/api/assistant/speech/route";
import { SAMPLE_RATE } from "@/lib/assistant/audio";
import { assistantStatus } from "@/lib/assistant/provider";

const originalFetch = globalThis.fetch;
const settings = [
  "AI_API_KEY", "AI_MODEL", "AI_BASE_URL", "AI_API_MODE",
  "AI_SPEECH_MODEL", "AI_SPEECH_PROVIDER", "AI_SPEECH_BASE_URL", "AI_SPEECH_API_KEY",
];
const before = new Map(settings.map((k) => [k, process.env[k]]));
const key = "test-only-local-placeholder";

test.beforeEach(() => {
  for (const name of settings) delete process.env[name];
  globalThis.fetch = async () => { throw new Error("单元测试禁止外部请求"); };
});
test.afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const [name, value] of before) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

function send(message: string) {
  return recognize(new Request("http://localhost/api/assistant", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message }),
  }));
}

function speech() {
  const buffer = new Uint8Array(SAMPLE_RATE * 2);
  const view = new DataView(buffer.buffer);
  for (let i = 0; i < SAMPLE_RATE; i++) view.setInt16(i * 2, Math.round(9000 * Math.sin(i / 8)), true);
  return transcribe(new Request("http://localhost/api/assistant/speech", {
    method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: buffer,
  }));
}

function chatReply(data: unknown) {
  return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(data) } }] });
}

test("没有配置密钥时不提交任何文字或录音，也不使用本地模型", async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; return chatReply({ intent: "visit" }); };
  for (const result of [await send("新增一笔订单"), await speech()]) {
    expect(result.status).toBe(503);
    expect(await result.text()).toContain("API Key");
  }
  expect(calls).toBe(0);
});

test("只配置一个中转密钥即可按指定地址、模型和协议识别，使用经校验的模型字段", async () => {
  process.env.AI_API_KEY = key;
  let call: Request | undefined;
  globalThis.fetch = async (url, options) => {
    call = new Request(url, options);
    return chatReply({ intent: "visit", draft: { shopName: "鹿鸣小馆", category: "餐饮", contactName: "张姐", intentLevel: 3 } });
  };
  const message = "帮我记下陌拜，鹿鸣小馆做餐饮的，张姐说可以了解一下";
  const result = await send(message);
  expect(result.status).toBe(200);
  expect(call?.url).toBe("https://zkee.ai/v1/chat/completions");
  expect(call?.headers.get("authorization")).toBe("Bearer " + key);
  expect(call?.redirect).toBe("error");
  const body = await call!.json();
  expect(body.model).toBe("gpt-6.2-sol");
  expect(body.messages).toHaveLength(2);
  expect(body.messages[0].role).toBe("system");
  expect(body.messages[0].content).toContain("新增陌拜记录");
  expect(body.messages[0].content).toContain("新增销售订单");
  expect(body.messages[0].content).toContain('"intent":"unsupported"');
  expect(body.messages[1]).toEqual({ role: "user", content: message });
  expect(body.tools).toBeUndefined();
  expect(await result.json()).toEqual({ intent: "visit", draft: {
    shopName: "鹿鸣小馆", category: "餐饮", contactName: "张姐", intentLevel: 3,
  } });
});

test("Responses 协议传递原文和逐件日期，模型遗漏的预付款留空", async () => {
  process.env.AI_API_KEY = key;
  process.env.AI_BASE_URL = "https://relay.example.com/prefix/v1/";
  process.env.AI_API_MODE = "responses";
  process.env.AI_MODEL = "test-model";
  let call: Request | undefined;
  globalThis.fetch = async (url, options) => {
    call = new Request(url, options);
    const answer = { intent: "order", draft: { shopName: "青茶", order: {
      quantity: 2, totalAmount: "1234.55", prepaidAmount: null, dates: [null, "2028-02-29"],
    } } };
    return Response.json({ status: "completed", output: [
      { type: "reasoning" }, { type: "message", content: [{ type: "output_text", text: JSON.stringify(answer) }] },
    ] });
  };
  const message = "给青茶开单，收款共1234.55元，预付三百，2件，后一件排到2028年2月29日";
  const result = await send(message);
  expect(result.status).toBe(200);
  expect(call?.url).toBe("https://relay.example.com/prefix/v1/responses");
  expect(await call!.json()).toMatchObject({ model: "test-model", store: false, input: message });
  expect(await result.json()).toEqual({ intent: "order", draft: {
    shopName: "青茶", intentLevel: 5, order: { quantity: 2, totalAmount: "1234.55", dates: ["", "2028-02-29"] },
  } });
});

test("每条消息只发给模型一次，保留客户原话、口误、标点和全角数字", async () => {
  process.env.AI_API_KEY = key;
  const submitted: string[] = [];
  const answer = { intent: "visit", draft: { shopName: "星河球馆", contactName: "王老板" } };
  globalThis.fetch = async (url, options) => {
    const { messages } = await new Request(url, options).json();
    submitted.push(messages[1].content);
    return chatReply(answer);
  };
  const inputs = [
    "今天拜访了星河球馆王老板，客户问多少钱？",
    "今天拜访了星河球馆王老板，他说如果价格合适就合作",
    "今天去星河球馆拜访了他们的负责人呃王老板,然后他很有意向。",
    "莫拜记录，星河球馆王老板要求修改方案，预算３０００元。",
    "星河球馆 王老板\n对产品很感兴趣，想再了解一下",
  ];
  for (const message of inputs) {
    const response = await send(message);
    expect(response.status, message).toBe(200);
    expect(await response.json(), message).toEqual(answer);
  }
  expect(submitted).toEqual(inputs);
});

test("即使是无关、取消或混合请求，也由在线模型返回不支持", async () => {
  process.env.AI_API_KEY = key;
  const submitted: string[] = [];
  globalThis.fetch = async (url, options) => {
    const { messages } = await new Request(url, options).json();
    submitted.push(messages[1].content);
    return chatReply({ intent: "unsupported" });
  };
  const inputs = ["查询陌拜记录", "修改订单", "新增订单再帮我写代码", "先别登记这条陌拜", "今天天气如何", "新增一笔订单"];
  for (const message of inputs) {
    expect(await (await send(message)).json()).toEqual({ intent: "unsupported" });
  }
  expect(submitted).toEqual(inputs);
});

test("同一句话以模型的意图为准，CRM 不按文字复判或补填字段", async () => {
  process.env.AI_API_KEY = key;
  const message = "新增陌拜记录，店名南风书店，联系人王女士，比较有意向";
  for (const reply of [
    { intent: "visit", draft: { notes: "待回访" } },
    { intent: "order", draft: { intentLevel: 5, order: { afterSalesNotes: "保修一年", dates: [] } } },
    { intent: "unsupported" },
  ]) {
    let calls = 0;
    globalThis.fetch = async () => { calls++; return chatReply(reply); };
    expect(await (await send(message)).json()).toEqual(reply);
    expect(calls).toBe(1);
  }
});

test("原先会被拦截的消息也能看到真实的模型服务错误，不重试也不回退", async () => {
  process.env.AI_API_KEY = key;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response(null, { status: 429 }); };
  const response = await send("今天拜访了王老板，客户要求修改方案，问价格多少？");
  expect(response.status).toBe(429);
  expect(await response.json()).toEqual({ error: expect.stringContaining("受限") });
  expect(calls).toBe(1);
});

test("中转地址和协议配置异常时不向上游发送录音或文字", async () => {
  process.env.AI_API_KEY = key;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return chatReply({ intent: "order" }); };
  for (const base of ["http://relay.example.org/v1", "https://relay.example.org/v1?key=test", "地址有误"]) {
    process.env.AI_BASE_URL = base;
    expect((await send("新增订单")).status).toBe(503);
    expect((await speech()).status).toBe(503);
  }
  delete process.env.AI_BASE_URL;
  process.env.AI_API_MODE = "unknown";
  expect((await send("新增订单")).status).toBe(503);
  expect(calls).toBe(0);
});

test("接口错误、截断回复、越权字段和非法订单值不会泄露密钥或生成可保存草稿", async () => {
  process.env.AI_API_KEY = key;
  for (const [response, expected] of [
    [Response.json({ error: key }, { status: 401 }), 502],
    [new Response(key, { status: 429 }), 429],
    [new Response(key, { status: 500 }), 502],
    [new Response("html " + key), 502],
    [Response.json({ choices: [{ finish_reason: "length", message: { content: '{"intent":"order"}' } }] }), 502],
    [chatReply({ intent: "delete" }), 502],
    [chatReply({ intent: "order", draft: { action: "deliver" } }), 502],
    [chatReply({ intent: "order", draft: { order: { quantity: 20000 } } }), 502],
    [chatReply({ intent: "order", draft: { order: { dates: ["2027-02-29"] } } }), 502],
    [chatReply({ intent: "order", draft: { order: { totalAmount: "-1" } } }), 502],
  ] as const) {
    globalThis.fetch = async () => response;
    const result = await send("新增订单");
    expect(result.status).toBe(expected);
    const text = await result.text();
    expect(text).not.toContain(key);
    expect(text).not.toContain("draft");
  }
});

test("语音以标准中文单声道 WAV 上传到同一中转站，返回可修改文字", async () => {
  process.env.AI_API_KEY = key;
  process.env.AI_SPEECH_MODEL = "test-asr";
  let call: Request | undefined;
  globalThis.fetch = async (url, options) => {
    call = new Request(url, options);
    return Response.json({ text: "帮我新增一条莫拜记录" });
  };
  const res = await speech();
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ text: "帮我新增一条莫拜记录" });
  expect(call?.url).toBe("https://zkee.ai/v1/audio/transcriptions");
  expect(call?.headers.get("authorization")).toBe("Bearer " + key);
  const data = await call!.formData();
  expect(data.get("model")).toBe("test-asr");
  expect(data.get("language")).toBe("zh");
  const file = data.get("file") as File;
  expect(file.type).toBe("audio/wav");
  const wave = Buffer.from(await file.arrayBuffer());
  expect(wave.subarray(0, 4).toString()).toBe("RIFF");
  expect(wave.subarray(8, 12).toString()).toBe("WAVE");
  expect(wave.readUInt16LE(22)).toBe(1);
  expect(wave.readUInt32LE(24)).toBe(SAMPLE_RATE);
  expect(wave.readUInt16LE(34)).toBe(16);
  expect(wave.readUInt32LE(40)).toBe(SAMPLE_RATE * 2);
  expect(wave.length).toBe(SAMPLE_RATE * 2 + 44);
});

const voiceKey = "only-for-speech";

function useMiniMax() {
  process.env.AI_API_KEY = key;
  process.env.AI_SPEECH_PROVIDER = "minimax";
  process.env.AI_SPEECH_API_KEY = voiceKey;
}

test("MiniMax 转写用独立密钥、中文请求头和带容器的 WAV，文字仍交给 Zkee", async () => {
  useMiniMax();
  const calls: Request[] = [];
  globalThis.fetch = async (url, options) => {
    calls.push(new Request(url, options));
    return calls.length === 1
      ? Response.json({ text: "帮我新增一条莫拜记录", duration: 1, trace_id: "not-public" })
      : chatReply({ intent: "visit" });
  };
  const res = await speech();
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ text: "帮我新增一条莫拜记录" });
  expect(calls).toHaveLength(1);
  const [voice] = calls;
  expect(voice.url).toBe("https://api.minimax.cn/v1/speech_to_text");
  expect(voice.method).toBe("POST");
  expect(voice.redirect).toBe("error");
  expect(voice.headers.get("authorization")).toBe("Bearer " + voiceKey);
  expect(voice.headers.get("language")).toBe("zh");
  expect(voice.headers.get("content-type")).toMatch(/^multipart\/form-data; boundary=/);
  const data = await voice.formData();
  expect(data.has("language")).toBe(false);
  expect(data.get("model")).toBe("asr-1.0");
  expect(data.get("response_format")).toBe("json");
  expect(data.get("stream")).toBe("false");
  const file = data.get("file") as File;
  expect(file.name).toMatch(/\.wav$/);
  expect(file.type).toBe("audio/wav");
  expect(file.size).toBe(32044);
  expect(Buffer.from(await file.arrayBuffer()).toString("ascii", 8, 12)).toBe("WAVE");
  expect((await send("帮我新增一条莫拜记录")).status).toBe(200);
  expect(calls).toHaveLength(2);
  expect(calls[1].url).toBe("https://zkee.ai/v1/chat/completions");
  expect(calls[1].headers.get("authorization")).toBe("Bearer " + key);
  expect(calls[1].headers.has("language")).toBe(false);
  expect((await calls[1].json()).messages[1].content).toBe("帮我新增一条莫拜记录");
  const status = JSON.stringify(assistantStatus());
  expect(status).not.toContain(voiceKey);
  expect(status).not.toContain(key);
});

test("MiniMax 未配密钥时不发送录音或复用文字密钥，文字输入仍可用", async () => {
  useMiniMax();
  process.env.AI_SPEECH_API_KEY = "  ";
  let calls = 0;
  globalThis.fetch = async () => { calls++; return chatReply({ intent: "visit" }); };
  const res = await speech();
  expect(res.status).toBe(503);
  expect(await res.text()).toContain("MiniMax");
  expect(calls).toBe(0);
  expect(assistantStatus()).toMatchObject({ notice: "", speechNotice: expect.stringContaining("MiniMax") });
  expect((await send("新增陌拜记录")).status).toBe(200);
  expect(calls).toBe(1);
});

test("转写地址不安全、协议或模型不匹配时不上传，不切换到其他平台", async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ text: "不应发起调用" }); };
  for (const [name, value] of [
    ["AI_SPEECH_PROVIDER", "invalid"],
    ["AI_SPEECH_BASE_URL", "http://speech.example.net/v1"],
    ["AI_SPEECH_BASE_URL", "https://speech.example.net/v1?api_key=test"],
    ["AI_SPEECH_MODEL", "whisper-1"],
    ["AI_SPEECH_API_KEY", key],
  ]) {
    useMiniMax();
    process.env[name] = value;
    expect((await speech()).status, name).toBe(503);
    delete process.env[name];
  }
  expect(calls).toBe(0);
});

test("可识别原中转站 503 model_not_found，未开通模型时不会笼统报告服务不可用", async () => {
  process.env.AI_API_KEY = key;
  process.env.AI_SPEECH_MODEL = "whisper-1";
  globalThis.fetch = async () => Response.json({ error: { code: "model_not_found", message: key } }, { status: 503 });
  const res = await speech();
  const text = await res.text();
  expect(res.status).toBe(502);
  expect(text).toContain("转写模型");
  expect(text).not.toContain(key);
});

test("MiniMax 鉴权、余额、限流、超时等错误便于区分且不透传敏感信息或重发录音", async () => {
  useMiniMax();
  for (const [status, expected, hint] of [
    [400, 502, "参数"], [401, 502, "密钥"], [402, 502, "余额"], [413, 413, "过大"],
    [422, 422, "录音"], [429, 429, "频繁"], [500, 502, "暂时不可用"], [504, 504, "超时"],
  ] as const) {
    let calls = 0;
    globalThis.fetch = async () => {
      calls++;
      return Response.json({ type: "error", error: { message: voiceKey, http_code: String(status) } }, { status });
    };
    const res = await speech();
    const text = await res.text();
    expect(res.status).toBe(expected);
    expect(text).toContain("MiniMax");
    expect(text).toContain(hint);
    expect(text).not.toContain(voiceKey);
    expect(calls).toBe(1);
  }
});
