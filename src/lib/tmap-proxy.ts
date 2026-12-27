/**
 * 腾讯位置服务 key 后端代理。
 *
 * 依据官方「key 代理转发」方案：前端 SDK 的 key 相关请求统一打到
 * serviceHost（本工程为 /api/tmap-service），由服务端补上 key 后转发到腾讯上游，
 * 前端代码与网络请求中都不出现 key。
 * 参考：https://lbs.qq.com/webApi/javascriptGL/glGuide/glKeyDelegate
 *
 * 路径映射（对应官方 Nginx 示例）：
 *   /tmap-service            → https://pr.map.qq.com/pingd?appid=jsapi_v3
 *   /tmap-service/checkKey   → https://apikey.map.qq.com/mkey/index.php/mkey/check
 *   /tmap-service/oversea/*  → https://overseactrl.map.qq.com/*
 *   /tmap-service/service/*  → https://apis.map.qq.com/ws/*
 */

export function isKeyConfigured(value = process.env.TMAP_KEY): boolean {
  const key = value?.trim();
  return !!key && !/apply for your own key|在这里填入你自己的key|你的key/i.test(key);
}

interface Upstream {
  url: string;
  keyParam: "key" | "apikey";
  fixedParams?: Record<string, string>;
}

export function resolveUpstream(segments: string[]): Upstream {
  const [head, ...rest] = segments;
  const tail = rest.length ? `/${rest.join("/")}` : "";

  switch (head) {
    case "service":
      return { url: `https://apis.map.qq.com/ws${tail}`, keyParam: "key" };
    case "checkKey":
      return {
        url: "https://apikey.map.qq.com/mkey/index.php/mkey/check",
        keyParam: "key",
      };
    case "oversea":
      return { url: `https://overseactrl.map.qq.com${tail}`, keyParam: "apikey" };
    default:
      return {
        url: "https://pr.map.qq.com/pingd",
        keyParam: "key",
        fixedParams: { appid: "jsapi_v3" },
      };
  }
}

export async function proxyToTencentMap(
  requestUrl: URL,
  segments: string[],
): Promise<Response> {
  if (!isKeyConfigured()) {
    return Response.json(
      {
        error: "TMAP_KEY 未配置",
        hint: "请到 https://lbs.qq.com/dev/console/application/key 申请 key，填入 .env 的 TMAP_KEY 后重启服务",
      },
      { status: 503 },
    );
  }

  const upstream = resolveUpstream(segments);
  const search = new URLSearchParams(requestUrl.searchParams);
  for (const [name, value] of Object.entries(upstream.fixedParams ?? {})) {
    search.set(name, value);
  }
  search.set(upstream.keyParam, process.env.TMAP_KEY!.trim());

  const target = `${upstream.url}?${search.toString()}`;

  try {
    const upstreamRes = await fetch(target, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    const body = await upstreamRes.text();
    return new Response(body, {
      status: upstreamRes.status,
      headers: {
        "Content-Type":
          upstreamRes.headers.get("content-type") ?? "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return Response.json({ error: "地图服务无法连接，请稍后重试" }, { status: 502 });
  }
}
