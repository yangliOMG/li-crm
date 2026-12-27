import crypto from "node:crypto";

/**
 * 访问口令鉴权。
 *
 * 只在设置了 ACCESS_PASSWORD 时启用：没设就完全放行，
 * 这样本地开发、playwright 端到端测试（webServer 不注入该变量）都不受影响。
 *
 * 会话是一个 HttpOnly 的签名 Cookie，签名密钥由口令派生，
 * 所以不需要额外维护 session 表，也不用把口令本身放进 Cookie。
 */

export const ACCESS_COOKIE = "li_crm_access";
/** 30 天：地推同事在手机上不想天天登录 */
export const ACCESS_MAX_AGE = 60 * 60 * 24 * 30;

/** 口令错误时的统一提示，不区分「没这个用户」和「密码错」，避免探测 */
export const WRONG_PASSWORD = "口令不正确";

export function isAccessEnabled(): boolean {
  return (process.env.ACCESS_PASSWORD ?? "").length > 0;
}

function secret(): Buffer {
  // 口令本身就是密钥来源；不额外引入 ACCESS_SECRET，避免多一个要同步维护的变量。
  return crypto
    .createHash("sha256")
    .update("li-crm-access:" + (process.env.ACCESS_PASSWORD ?? ""))
    .digest();
}

/** 令牌 = 过期时间戳.签名。口令变更后旧令牌自动失效。 */
export function issueToken(): string {
  const expires = Date.now() + ACCESS_MAX_AGE * 1000;
  const payload = String(expires);
  const signature = crypto
    .createHmac("sha256", secret())
    .update(payload)
    .digest("base64url");
  return payload + "." + signature;
}

export function verifyToken(token: string | undefined): boolean {
  if (!token || !isAccessEnabled()) return false;

  const dot = token.indexOf(".");
  if (dot <= 0) return false;

  const payload = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  const expected = crypto
    .createHmac("sha256", secret())
    .update(payload)
    .digest("base64url");

  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  // 长度不等时 timingSafeEqual 会抛错，先比长度
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

  const expires = Number(payload);
  return Number.isFinite(expires) && expires > Date.now();
}

/** 常量时间比较口令，避免按字符猜长度 */
export function checkPassword(input: string): boolean {
  const expected = process.env.ACCESS_PASSWORD ?? "";
  if (!expected) return false;
  const a = Buffer.from(input);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/** 只允许站内相对路径，防止登录后被重定向到外部站点（开放重定向） */
export function safeNextPath(next: string | null): string {
  if (!next || !next.startsWith("/") || next.startsWith("//")) return "/";
  return next;
}
