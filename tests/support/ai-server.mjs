// 只在 Playwright 的回环地址上启动。模拟中转协议，绝不读取开发或生产的密钥。
import { createServer } from "node:http";
import { strict as assert } from "node:assert";

async function reply(req) {
  assert.equal(req.method, "POST");
  const chunks = [];
  for await (const part of req) chunks.push(part);
  const body = Buffer.concat(chunks);
  if (req.url === "/v1/speech_to_text") {
    assert.equal(req.headers.authorization, "Bearer crm-voice-test");
    assert.equal(req.headers.language, "zh");
    const form = await new Request("http://127.0.0.1/", {
      method: "POST", headers: { "content-type": req.headers["content-type"] }, body,
    }).formData();
    assert.equal(form.has("language"), false);
    assert.equal(form.get("model"), "asr-1.0");
    assert.equal(form.get("response_format"), "json");
    assert.equal(form.get("stream"), "false");
    const file = form.get("file");
    assert.equal(file.type, "audio/wav");
    const wav = Buffer.from(await file.arrayBuffer());
    assert.equal(wav.toString("ascii", 0, 4), "RIFF");
    assert.equal(wav.readUInt32LE(40), wav.length - 44);
    assert.ok(wav.length > 16000);
    return { text: "帮我新增一笔订单，店名青柠茶社，总金额两千元，预付五百元", duration: (wav.length - 44) / 32000 };
  }
  assert.equal(req.headers.authorization, "Bearer crm-contract-test");
  assert.equal(req.url, "/v1/chat/completions");
  const data = JSON.parse(body.toString());
  assert.equal(data.model, "gpt-6.2-sol");
  assert.equal(data.messages.length, 2);
  assert.equal(data.messages[0].role, "system");
  assert.equal(data.messages[1].role, "user");
  assert.equal(data.response_format.type, "json_object");
  const text = data.messages[1].content;
  // 只匹配测试里的完整消息，前缀由 Playwright 随机生成。未声明的请求应让测试失败。
  const prefix = text.match(/样例[0-9a-f]{8}/)?.[0] ?? "";
  const visit = (draft = {}) => ({ intent: "visit", draft });
  const order = (shopName, fields = {}) => ({ intent: "order", draft: { shopName, order: fields } });
  const unsupported = { intent: "unsupported" };
  const replies = new Map([
    ["查询本月新增订单 " + prefix, unsupported],
    ["给我讲个笑话", unsupported],
    ["今天天气怎么样", unsupported],
    ["新增陌拜记录并帮我查今天的订单", unsupported],
    ["先别录入这笔订单", unsupported],
    ["新增陌拜记录", visit()],
    ["帮我新增陌拜记录", visit()],
    ["帮我登记一次陌拜", visit()],
    ["新增订单，店名临江书店", order("临江书店")],
    ["拜访了星河咖啡，联系人陈店长，很有意向。", visit({ shopName: "星河咖啡", contactName: "陈店长", intentLevel: 4 })],
    ["给青柠书店开一单，2 件合计 3200 元，预付 800 元。", order("青柠书店", { quantity: 2, totalAmount: "3200", prepaidAmount: "800" })],
    ["帮我新增一笔订单，店名青柠书店，总金额两千元，预付五百元", order("青柠书店", { totalAmount: "2000", prepaidAmount: "500" })],
    ["帮我记下今天的陌拜，美好小馆做餐饮的，王女士说想了解一下",
      visit({ shopName: "美好小馆", contactName: "王女士", category: "餐饮", intentLevel: 3 })],
    ["今天去" + prefix + "星河篮球公园拜访了他们的负责人呃王老板,然后他很有意向。",
      visit({ shopName: prefix + "星河篮球公园", contactName: "王老板", intentLevel: 4 })],
    ["帮我新增一条陌拜记录，店名" + prefix + "星河咖啡，联系人刘女士，电话 13800138000，地址人民路 18 号，比较有意向",
      visit({ shopName: prefix + "星河咖啡", contactName: "刘女士", contactPhone: "13800138000", address: "人民路 18 号", intentLevel: 4 })],
    ["帮我给" + prefix + "青柠书店开一单，总金额三千二百元，预付八百元，两件产品，第一件2027年1月3日生产，第二件2027年1月5日生产，销售备注老客户",
      order(prefix + "青柠书店", { totalAmount: "3200", prepaidAmount: "800", quantity: 2, dates: ["2027-01-03", "2027-01-05"], salesNotes: "老客户" })],
    ["新增一条陌拜记录，店名" + prefix + "花店", visit({ shopName: prefix + "花店" })],
    ["今天去" + prefix + "球馆莫拜了，客户问多少钱？他说如果价格合适就合作。",
      visit({ shopName: prefix + "球馆", notes: "客户询价，价格合适再合作" })],
    ["给" + prefix + "花店开单，预付３００元，第二件2027年3月1日生产",
      order(prefix + "花店", { dates: [null, "2027-03-01"], prepaidAmount: null })],
    ["帮我查一下这份报价", { intent: "query" }],
  ]);
  const result = replies.get(text);
  assert.ok(result);
  return { choices: [{ message: { role: "assistant", content: JSON.stringify(result) }, finish_reason: "stop" }] };
}

createServer(async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  if (req.url === "/health") return res.end("{}");
  try {
    res.end(JSON.stringify(await reply(req)));
  } catch {
    res.statusCode = 400;
    res.end('{"error":"Invalid relay contract"}');
  }
}).listen(3178, "127.0.0.1");
