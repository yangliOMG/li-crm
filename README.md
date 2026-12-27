# li-crm · 陌拜记录

用于记录线下门店拜访、查看拜访分布、查找需要回访的客户。当前模块覆盖陌拜记录，订单和开发流程管理仍在规划中。

## 本地启动

建议使用 Node.js 22 或 24 和 PostgreSQL 18。前端使用 Next.js 16 App Router、React 19 和 Tailwind CSS 4，后端使用 Prisma 6、Zod 和 Sharp。

1. 安装依赖，运行 `npm ci`。
2. 第一次运行时，把 `.env.example` 复制为 `.env`，将 `DATABASE_URL` 指向准备好的 PostgreSQL 数据库。已有配置可以直接沿用。
3. 新数据库运行 `npm run db:deploy` 应用已提交的迁移。已有初始表的环境无需为界面和照片更新执行新迁移。
4. 运行 `npm run dev`，打开 [本地首页](http://localhost:3000)。

手机和电脑接入同一局域网后，可以在手机上打开 `http://<电脑内网IP>:3000`。浏览器定位一般要求 HTTPS 或 localhost。无法定位时仍可点地图、手填地址或手填坐标。

## 外网访问与访问口令

本系统没有账号体系，记录里含商户联系人电话和门头照片。**对外暴露前必须设置访问口令**，否则任何拿到链接的人都能查看、修改和删除全部记录。

在 `.env` 中设置后重启服务：

```dotenv
# 留空则不启用鉴权（本地开发、端到端测试）
ACCESS_PASSWORD="替换为你自己的口令"
```

启用后，未登录访问页面会跳到 `/login`，访问接口返回 401；登录成功下发 HttpOnly 签名 Cookie，有效期 30 天。口令变更后旧 Cookie 自动失效。`/api/photos` 和 `/api/tmap-service`（携带腾讯地图 key）同样受保护。

**临时让外网访问**（电脑关机或进程退出即失效，域名会变）：

```bash
cloudflared tunnel --url http://localhost:3000
```

也可以用 `ssh -R 80:localhost:3000 nokey@localhost.run`。两者都给 HTTPS，因此浏览器定位在外网访问时可用。免费隧道有带宽和稳定性限制，长期使用请改用 Cloudflare 托管隧道绑定自己的域名，或部署到云服务器。

### 固定域名（Cloudflare 托管隧道）

当前已配置：`https://crm.yangliomg.bond` → 本机 `localhost:3000`。域名固定、带宽不受免费隧道限速，浏览器定位可用（已是 HTTPS）。

**配置文件** `C:\Users\56279\.cloudflared\config.yml`：

```yaml
tunnel: li-crm
credentials-file: C:/Users/56279/.cloudflared/<隧道ID>.json

# 不写 hostname 的 catch-all：任何指向本隧道的域名都转发到本地 3000。
# 换子域只需在控制台加一条 CNAME，不用改配置也不用重启隧道。
ingress:
  - service: http://localhost:3000
```

**日常启动**（电脑重启后需要重新拉起）：

```bash
npm run start                                        # 本地服务
cloudflared tunnel run li-crm                        # 隧道
```

**换子域**（如 `visit.yangliomg.bond`），在 Cloudflare 控制台加一条 CNAME 指向 `<隧道ID>.cfargotunnel.com`，开启「已代理」即可，无需改配置。

**注意**：`*.workers.dev` 子域不能用于绑定隧道——它是 Cloudflare 托管的 zone，无权往里添加 CNAME 记录。命名隧道的固定域名必须挂在自己接入 Cloudflare 的域名下。

**开机自启**（可选，需要管理员权限）：

```bash
cloudflared service install
```

## 使用说明

- 顶部概览显示全部记录的统计。点击「累计拜访」「今日拜访」「近 7 天」或「高意向」，会直接切换到对应的记录集。高意向包括第 4 档「比较有意向」和第 5 档「明确接受」。
- 拜访时间按北京时间（UTC+8）录入、显示和统计。「近 7 天」包含今天和此前 6 个自然日，日期筛选包含结束日全天。
- 列表按店名、地址、联系人或电话搜索，可多选意愿档位、筛选起止日期，按拜访时间正序或倒序排列。每页显示 20 条。搜索条件、排序、页码和手机上的视图选择保存在链接里，从详情返回时可继续查看。
- 桌面同时展示列表和地图。手机点「地图」切换视图。地图包含所有符合当前筛选且有坐标的记录，不受分页影响。单个图钉按意愿着色，同一坐标的复访合并为一个点位，点击图钉可选择具体记录。
- 新增或编辑时可填写行业、联系人、电话、业务员和跟进备注。详情页可以拨号、浏览照片、编辑和删除。若他人已更新记录，旧页面保存或删除时会提示先查看最新内容。

## 腾讯地图配置

在 [腾讯位置服务](https://lbs.qq.com/) 创建应用并添加 key，同时启用 **JavaScript API GL** 和 **WebService API**。在 `.env` 中设置服务端变量后重启服务。

```dotenv
TMAP_KEY="替换为申请到的值"
NEXT_PUBLIC_TMAP_MODE="proxy"
```

默认使用 [腾讯地图的代理方案](https://lbs.qq.com/webApi/javascriptGL/glGuide/glKeyDelegate)，由服务端向腾讯请求补充 key。未配置时，页面跳过 SDK 加载，录入页会显示手填经纬度的入口。无地址、无坐标也可以保存记录。

如选择 `NEXT_PUBLIC_TMAP_MODE="key"`，还需配置 `NEXT_PUBLIC_TMAP_KEY` 并限制允许使用它的 Referer。该变量会进入浏览器构建产物。周边搜索、逆地理编码和坐标转换仍通过后端请求，需要保留 `TMAP_KEY`。更改 `NEXT_PUBLIC_*` 变量后需要重新构建生产包。

### 定位和选点

1. 新增记录会尝试定位。蓝点表示设备的参考位置，编辑时保留已有门店坐标。浏览器的 WGS-84 坐标经腾讯服务转换为 GCJ-02，转换失败时原始坐标仅用于辅助找店。
2. 输入至少两个字的店名，停顿 700 毫秒后搜索周边 2 公里内的门店。可点击「按店名搜周边」重新搜索。定位未成功时使用地图中心作为搜索中心。
3. 点击地图或搜索结果选定门店，红色图钉对应保存的位置。地址自动回填后仍可修改。手填坐标时请使用 GCJ-02，并同时填写或清空经纬度。

### 常见问题

底图可用时，搜索和自动地址仍需单独的 WebService API 授权。打开浏览器网络面板，检查 `/api/tmap-service/checkKey` 和 `/api/tmap-service/service/*` 的响应。

| 返回结果 | 处理建议 |
| --- | --- |
| HTTP 503，提示未配置 | 检查 `.env` 中的 `TMAP_KEY` 并重启服务 |
| `error: -202` 或 `status: 311` | 核对 key 的拼写、空格和产品授权 |
| `status: 199` | 给该 key 开启 WebService API |
| `status: 120` 或 `121` | 检查每秒或每日调用配额 |
| `status: 110` | 核对 Referer 白名单 |

## 照片与存储

- 支持拍照或选择 JPG、PNG、WebP、GIF。每条记录最多 12 张，每张最多 8 MB。第一张为主图，保存前可以切换或移除。
- 选中的照片先在浏览器本地预览。点击保存后，新照片随记录一起提交。图片损坏、版本冲突或记录已删除时，服务端清理本批未引用的文件。页面保留未提交的内容，可在当前页面修正后重试。
- 原图默认写入 `data/uploads/`，缩略图在其下的 `thumbs/` 目录。可用 `UPLOAD_DIR` 更改根目录。缩略图为最长边不超过 360 像素的 WebP。旧照片没有缩略图时自动读取原图。
- 删除或替换照片时，服务端在数据库提交后清理不再被引用的原图及缩略图。生产环境请使用持久化目录，同时备份数据库和文件。当前版本没有账号权限管理，部署时请限制访问范围。

## 接口与代码

| 入口 | 用途 |
| --- | --- |
| `src/app/page.tsx`、`src/components/VisitWorkspace.tsx` | 首页统计、筛选、分页和视图切换 |
| `src/components/VisitForm.tsx`、`MapPicker.tsx`、`PhotoUploader.tsx` | 共用新增和编辑表单 |
| `src/lib/visit-filters.ts`、`visit-query.ts`、`visit-time.ts` | 查询参数、数据库查询、时间处理 |
| `src/lib/visit-input.ts`、`visit-request.ts` | 统一校验，处理 JSON 和带照片的请求 |
| `src/lib/photo-upload.ts`、`visit-photos.ts`、`uploads.ts` | 图片校验、缩略图、记录关联和文件清理 |
| `src/lib/tmap-client.ts`、`tmap-proxy.ts` | 地图加载、搜索和代理 |
| `prisma/schema.prisma` | Visit 和 Photo 数据模型 |

`GET /api/visits` 支持 `q`、`intent=4,5`、`from`、`to`、`sort=asc`、`page` 和 `pageSize`。加上 `view=map` 仅返回地图所需字段。单条记录使用 `GET /api/visits/{id}`。

`POST /api/visits` 和 `PATCH /api/visits/{id}` 均接受 JSON。附带新照片时可用 `multipart/form-data`，其中 `visit` 是记录的 JSON 字符串，`photos` 数组中的每个 `null` 依次对应一个 `files` 文件，已有照片使用原文件描述。独立上传接口 `POST /api/photos` 仍可使用，调用方负责随后关联记录。

编辑时在请求体传入读取到的 `expectedUpdatedAt`，删除时在 `DELETE /api/visits/{id}` 的查询参数中传入该值。版本不一致返回 HTTP 409，记录已删除返回 HTTP 404。

## 构建与测试

```bash
npm run typecheck   # 生成 Next.js 路由类型并执行 TypeScript 检查
npm test            # 单元测试，无需数据库或浏览器
npm run build       # 生成 Prisma 客户端并构建生产包
npm run start       # 启动生产包
npm run db:studio   # 在本机查看数据库
```

端到端测试使用 Playwright。先运行 `npm run build`，再准备一个空的本机 PostgreSQL 测试库，库名必须以 `_test` 结尾。**请勿使用业务库**。下面是 PowerShell 示例。

```powershell
$env:TEST_DATABASE_URL = 'postgresql://USER:PASSWORD@127.0.0.1:5432/li_crm_test?schema=public'
$env:PLAYWRIGHT_CHANNEL = 'chrome'
npm run test:e2e
```

使用本机 Chrome 时按示例设置通道。也可以不设置 `PLAYWRIGHT_CHANNEL`，先执行 `npx playwright install chromium`。测试自动对指定测试库应用迁移，启动 `127.0.0.1:3177` 上的临时服务，照片写入 `test-results/uploads/`。地图交互测试使用模拟的 SDK 和服务响应，无需真实地图 key。设置 `CRM_SCREENSHOTS=1` 可保留各屏幕宽度的布局截图。
