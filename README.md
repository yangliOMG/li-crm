# li-crm · 拜访与订单管理

从线下门店拜访开始，记录客户意愿、确认订单、按产品安排生产日期，并在交付后跟进售后服务。

## 本地启动

建议使用 Node.js 22 或 24 和 PostgreSQL 18。前端使用 Next.js 16 App Router、React 19 和 Tailwind CSS 4，后端使用 Prisma 6、Zod 和 Sharp。

1. 安装依赖，运行 `npm ci`。
2. 第一次运行时，把 `.env.example` 复制为 `.env`，将 `DATABASE_URL` 指向准备好的 PostgreSQL 数据库。已有配置可以直接沿用。
3. 新旧环境都要运行 `npm run db:deploy`。更新已有环境前请备份数据库与上传目录。订单迁移新增 `SalesOrder` 和 `OrderProduct` 两张表，保留已有拜访和照片。不会为历史拜访自动生成订单。
4. 运行 `npm run db:generate` 更新 Prisma 客户端。Windows 上如 Prisma 引擎文件被占用，请先关闭本项目的旧服务。
5. 在项目根目录创建或编辑 `.env.local`，按下方「在线模型配置」填写 `AI_API_KEY`。尚未配置时，首页提供两个手动录入入口，其他菜单可正常使用。
6. 开发时运行 `npm run dev`，打开 [本地首页](http://localhost:3000)。生产环境使用 `npm run build` 和 `npm run start`，构建过程会自动更新 Prisma 客户端。

手机和电脑接入同一局域网后，可以在手机上打开 `http://<电脑内网IP>:3000`。浏览器定位一般要求 HTTPS 或 localhost。无法定位时仍可点地图、手填地址或手填坐标。

## 在线模型配置

默认进站和正常登录后会进入 [AI 助手](http://localhost:3000/assistant)。从指定业务页面登录后仍回到该页面。原 [拜访总览](http://localhost:3000/visits) 迁到 `/visits`。旧版已收藏的 `/?q=...`、`/?view=map` 等链接会保留筛选条件。

在项目根目录的 `.env.local` 中填写两把独立的密钥。文字识别用 Zkee 的 `AI_API_KEY`，语音转写用 [MiniMax 接口密钥](https://platform.minimax.cn/user-center/basic-information/interface-key) `AI_SPEECH_API_KEY`。未配置语音密钥时仍可打字。密钥只由服务器读取，请勿添加 `NEXT_PUBLIC_` 前缀，也不要把真实密钥写入 `.env.example` 或发送到聊天框。

```dotenv
AI_API_KEY=""
AI_BASE_URL="https://zkee.ai/v1"
AI_MODEL="gpt-6.2-sol"
AI_API_MODE="chat"
AI_SPEECH_PROVIDER="minimax"
AI_SPEECH_BASE_URL="https://api.minimax.cn/v1"
AI_SPEECH_MODEL="asr-1.0"
AI_SPEECH_API_KEY=""
```

修改配置后重启 Next.js 服务即可，无需重新构建。使用一键启动脚本时，先关闭原 CRM 服务再运行脚本，脚本会跳过已被占用的端口。`.env.local` 的值优先于 `.env`，已设置的进程环境变量优先于两者。

- 文字默认使用 `POST /v1/chat/completions`。若当前模型只开放 Responses 协议，请将 `AI_API_MODE` 改为 `responses`，对应 `POST /v1/responses`。两种模式都要求模型返回 JSON 对象。为避免重复计费，失败时不会自动换模型、换站点或重发请求。
- MiniMax 语音识别使用 `POST /v1/speech_to_text`。服务端把录音封装成 16 kHz 单声道 WAV，将中文提示 `language: zh` 放入请求头，上传 `asr-1.0` 所需的文件和参数。只取一次性 JSON 响应中的 `text`。服务地址填到 `/v1` 即可。
- 如需沿用兼容 OpenAI 的转写服务，将 `AI_SPEECH_PROVIDER` 设为 `openai`，同时填写该服务的语音地址、密钥和可用模型。它需要支持 `POST /v1/audio/transcriptions`。只有在此模式下，语音地址和语音密钥都留空才会共用文字服务的地址和密钥。请先确认账号已开通转写模型。遇到 `model_not_found` 时应核对模型权限，重复录音无法解决。
- 参考 [Zkee 接入说明](https://zkee.ai/docs/api) 和 [模型与可用范围](https://zkee.ai/docs/api/models) 核对当前 Key 的模型、端点和额度。地址应包含一个版本前缀 `/v1`，请只填写可信的 HTTPS 中转站地址。
- 录音完成或满 60 秒时，CRM 只将音频交给选定的语音服务转写。点「发送」才会把输入框中的文字交给文字模型。失败时不会自动重发、切换服务或启用本地模型。请确认有权提交所涉及的客户资料，并了解两家平台的计费及数据保留政策。CRM 不向模型提交历史聊天、业务库、照片或登录口令，服务端不保存录音和对话原文。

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

- 屏幕宽度小于 850px 时，五个业务菜单占据第一行。打开「拜访总览」，点击绿色概览卡片右上角的「新增陌拜」。在更宽的屏幕上，新增入口仍在页头右侧。
- 顶部概览显示全部记录的统计。点击「累计拜访」「今日拜访」「近 7 天」或「高意向」，会直接切换到对应的记录集。高意向包括第 4 档「比较有意向」和第 5 档「明确接受」。
- 拜访时间按北京时间（UTC+8）录入、显示和统计。「近 7 天」包含今天和此前 6 个自然日，日期筛选包含结束日全天。
- 列表按店名、地址、联系人或电话搜索，可多选意愿档位、筛选起止日期，按拜访时间正序或倒序排列。每页显示 20 条。搜索条件、排序、页码和手机上的视图选择保存在链接里，从详情返回时可继续查看。
- 桌面同时展示列表和地图。手机点「地图」切换视图。地图包含所有符合当前筛选且有坐标的记录，不受分页影响。单个图钉按意愿着色，同一坐标的复访合并为一个点位，点击图钉可选择具体记录。
- 新增或编辑时可填写行业、联系人、电话、业务员和跟进备注。详情页可以拨号、浏览照片、编辑和删除。若他人已更新记录，旧页面保存或删除时会提示先查看最新内容。

### AI 助手

配置完成后，打开首页或点击业务菜单第一项「AI 助手」。可以直接打字，也可先点示例再改成实际情况。按 Enter 或点「发送」提交，Shift+Enter 换行。每条消息独立识别，最多 2000 字。

GPT 娘会在录音时侧耳倾听，转写时拿出便签。发送后先显示思考气泡，如果 1.5 秒后仍在等待回复，就切换到书写动画。收到草稿时会显示「草稿待核对」。动画在浏览器内播放，不发起额外的模型请求。系统启用「减少动态效果」后，角色保留静态图示和状态文字。

- **新增陌拜记录**。例如「今天拜访了星河咖啡，联系人陈店长，地址人民路 18 号，比较有意向」。
- **新增订单**。例如「给青柠书店开一单，总金额三千二百元，预付八百元，两件产品，第一件明天生产，第二件后天生产」。也可以一起说出销售、生产和售后备注。
- **语音输入**。请使用 HTTPS 或 localhost，并允许麦克风权限。点「语音输入」，说完点「完成」，最长 60 秒。转写文字会追加到输入框，核对后手动发送。点叉可取消录音，原有文字保留。浏览器需要支持 Web Audio 和 AudioWorklet。
- **核对和保存**。消息只生成草稿，点「核对陌拜记录」或「核对订单」进入原表单。核实店名、电话、意愿、金额、数量和逐件生产日期，补齐缺项后保存。意愿为「明确接受」时需填写订单。新增订单会一并创建关联的拜访记录。点「返回对话」可以放弃本次表单修改。
- **范围**。仅处理这两种新增请求，查询、编辑、删除、交付、售后修改和其他任务不在助手范围内。需要办理这些业务时请使用原菜单。点「新对话」清空当前对话。

点「发送」后，每条格式和长度合规的消息都会提交给在线文字模型，包括模型最终判定为「暂不支持」的请求，也可能产生费用。CRM 只去除首尾空白，不改写转写用词、不按关键词拦截或复判意图。请确认有权向模型服务商提交消息中的信息。

在线模型根据整句话判断意图并提取字段。例如「今天拜访了星河球馆，客户问多少钱，说如果价格合适就合作」是一次拜访中的客户反馈。CRM 校验返回结构、金额、数量和日期，未识别的内容留给用户核对补充。只有模型明确返回 `unsupported` 时才提示「暂不支持」。模型调用失败或回复格式无效时保留原文供重试。对话只保留在当前页面内存，刷新后会清空。

### 从拜访到售后

1. **确认订单**。新增或编辑拜访时选择「明确接受」，在同一张表单填写订单。也可以在「订单信息查询」中点「新增订单」，页面会自动选中「明确接受」并创建关联拜访。历史记录可从拜访详情点「补录订单信息」。一条拜访只能关联一张订单，关联后会锁定意愿。
2. **填写金额和排期**。总金额必须大于零，预付金额可以为零，不能超过总金额。两项均以元为单位，最多两位小数，表单自动计算尾款。销售数量为 1 至 1000 件，每件必填生产日期，可填写开发内容。输入第 1 件的日期后可用「同一天」或「逐日顺排」补全空日期，已填日期保留。销售、生产、售后三类备注均可选填。
3. **订单信息查询**（`/orders`）。按订单号、门店、联系人、电话、业务员或开发内容查询，也可以按交付状态筛选。汇总金额覆盖全部匹配订单。进入详情可查看逐件排期、三类备注和关联拜访。交付前可以编辑订单和排期。
4. **开发日期表**（`/schedule`）。默认显示北京时间今天起连续 7 天的生产安排。可前后翻 7 天或指定起始日，点日期定位当天任务，点产品查看订单。生产备注和交付状态随订单显示。
5. **确认交付**。全部产品实际交付后，在订单详情点「标记已交付」并确认。系统记录实际交付时间并锁定金额和排期。生产日期到期不会自动确认交付。
6. **售后服务**（`/after-sales`）。仅展示已交付的订单。可在列表或订单详情编辑、清空售后备注。保存冲突时先保留本地内容并核对最新订单。

删除有关联订单的拜访需要再次确认，删除范围包括订单、产品排期、售后备注和拜访照片。删除后无法在应用内恢复。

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
3. 点击地图或搜索结果选定门店，红色图钉对应保存的位置。系统回填详细地址和店名，优先使用选中的地点名称。点击空白处时参考附近的地点，商场内或相邻门店请核对店名。两项均可手改。手填坐标时请使用 GCJ-02，并同时填写或清空经纬度。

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
| `src/components/AssistantChat.tsx`、`useVoiceInput.ts`、`public/assistant-recorder.js` | 助手对话、录音和草稿核对 |
| `src/components/AssistantPortrait.tsx`、`AssistantPortrait.module.css`、`src/assets/gpt-girl.png` | GPT 娘的原图、动作和状态图示 |
| `src/lib/assistant/`、`src/app/api/assistant/` | 在线意图识别与字段提取、草稿格式校验和语音转写 |
| `src/app/visits/page.tsx`、`src/components/VisitWorkspace.tsx` | 拜访统计、筛选、分页和视图切换 |
| `src/components/VisitForm.tsx`、`MapPicker.tsx`、`PhotoUploader.tsx` | 共用新增和编辑表单 |
| `src/lib/visit-filters.ts`、`visit-query.ts`、`visit-time.ts` | 查询参数、数据库查询、时间处理 |
| `src/lib/visit-input.ts`、`visit-request.ts` | 统一校验，处理 JSON 和带照片的请求 |
| `src/lib/photo-upload.ts`、`visit-photos.ts`、`uploads.ts` | 图片校验、缩略图、记录关联和文件清理 |
| `src/lib/tmap-client.ts`、`tmap-proxy.ts` | 地图加载、搜索和代理 |
| `src/components/OrderFields.tsx`、`OrderList.tsx`、`OrderAction.tsx` | 录单、查询、交付和售后 |
| `src/lib/order.ts`、`order-input.ts`、`order-store.ts`、`order-query.ts` | 金额和日期、校验、订单写入和查询 |
| `prisma/schema.prisma` | Visit、Photo、SalesOrder 和 OrderProduct 数据模型 |

`POST /api/assistant` 仅接受 `{ "message": "新增陌拜记录，店名星河咖啡" }`。返回 `intent` 为 `visit` 或 `order` 时会附带 `draft`，其他任务返回 `unsupported`。`POST /api/assistant/speech` 接受 `application/octet-stream` 的单声道 16 kHz PCM（16 位小端），返回 `text`。两个接口均受现有访问口令保护，均不写入业务表。

`GET /api/visits` 支持 `q`、`intent=4,5`、`from`、`to`、`sort=asc`、`page` 和 `pageSize`。加上 `view=map` 仅返回地图所需字段。单条记录使用 `GET /api/visits/{id}`。

`POST /api/visits` 和 `PATCH /api/visits/{id}` 均接受 JSON。附带新照片时可用 `multipart/form-data`，其中 `visit` 是记录的 JSON 字符串，`photos` 数组中的每个 `null` 依次对应一个 `files` 文件，已有照片使用原文件描述。独立上传接口 `POST /api/photos` 仍可使用，调用方负责随后关联记录。

编辑时在请求体传入读取到的 `expectedUpdatedAt`，删除时在 `DELETE /api/visits/{id}` 的查询参数中传入该值。有关联订单时还必须提供 `confirmOrderId`，值为关联订单的数字 ID。版本不一致返回 HTTP 409，记录已删除返回 HTTP 404。

新增「明确接受」拜访的最小请求示例

```json
{
  "shopName": "星河书店",
  "intentLevel": 5,
  "order": {
    "totalAmount": "2500.00",
    "prepaidAmount": "500.00",
    "quantity": 2,
    "products": [
      { "name": "门店主页", "productionDate": "2027-01-06" },
      { "name": "预约页面", "productionDate": "2027-01-08" }
    ]
  }
}
```

订单可选字段为 `salesNotes`、`productionNotes` 和 `afterSalesNotes`。创建后仅能通过售后接口调整售后备注。数量由产品行数确定，提交的 `quantity` 必须与 `products` 长度一致。

- `GET /api/orders` 支持 `q`、`status=all|pending|delivered`、`page`。列表返回首个排期 `firstProduct` 和完整数量 `quantity`。
- `GET /api/orders/{id}` 返回订单、全部产品和关联拜访信息。订单与拜访共用版本，取 `item.visit.updatedAt`。
- `PATCH /api/orders/{id}` 传入 `expectedUpdatedAt` 和 `action`。使用 `deliver` 确认整单交付，使用 `afterSales` 更新已交付订单的 `afterSalesNotes`，传空字符串可清空。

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
# 可选，使用至少 5 秒的非静音 WAV 测试浏览器录音、上传和取消
# $env:CRM_VOICE_FIXTURE = 'D:\test\voice.wav'
npm run test:e2e
```

使用本机 Chrome 时按示例设置通道。也可以不设置 `PLAYWRIGHT_CHANNEL`，先执行 `npx playwright install chromium`。测试自动对指定测试库应用迁移，启动 `127.0.0.1:3177` 上的临时服务，仅在该进程内关闭访问口令，照片写入 `test-results/uploads/`。地图交互测试使用模拟的 SDK 和服务响应，无需真实地图 key。设置 `CRM_SCREENSHOTS=1` 可保留各屏幕宽度的布局截图。设置 `CRM_TEST_DEV=1` 可改用开发服务，无需先构建生产包。

端到端测试仅用本机 `127.0.0.1:3178` 模拟 Zkee 和 MiniMax，强制使用两把不同的测试密钥，验证请求格式、转写接入和核对流程。测试不会访问真实模型或产生推理费用。要单独测试未配置密钥的首页，可在设置 `TEST_DATABASE_URL` 后运行下列命令。

```powershell
$env:CRM_TEST_NO_KEY = '1'
npm run test:e2e -- -g '助手首页未配置密钥'
Remove-Item Env:CRM_TEST_NO_KEY
$env:CRM_TEST_NO_VOICE_KEY = '1'
npm run test:e2e -- -g '只有语音密钥缺失'
Remove-Item Env:CRM_TEST_NO_VOICE_KEY
```
