import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  serverExternalPackages: ["@prisma/client", "prisma"],
  // 腾讯地图 SDK 的请求常带尾部斜杠（如 /service/geocoder/v1/），
  // 关掉框架的尾部斜杠重定向，避免代理被 308 拦一道
  skipTrailingSlashRedirect: true,
};

export default nextConfig;
