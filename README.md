<div align="center">
  <img src="public/gallery-lens-gl.svg" width="80" height="80" alt="Gallery Lens 标志">
  <h1>Gallery Lens</h1>
  <p><strong>让搜索更顺手，让阅读更沉浸。</strong></p>
  <p>面向 E-Hentai / ExHentai 的第三方图库客户端：重新组织源站内容，提供标签增强、搜索与沉浸式阅读。</p>
  <p>
    <img src="https://img.shields.io/badge/Vue-3-42b883" alt="Vue 3">
    <img src="https://img.shields.io/badge/Vite-7-646cff" alt="Vite 7">
    <img src="https://img.shields.io/badge/deploy-Docker-2496ed" alt="Docker 部署">
    <img src="https://img.shields.io/badge/deploy-Vercel-111111" alt="Vercel 部署">
  </p>
  <p>
    <a href="#你可以用它做什么">功能</a> ·
    <a href="#开始使用">开始使用</a> ·
    <a href="#本地运行">本地运行</a> ·
    <a href="#部署与更新">部署</a>
  </p>
  <p>
    <a href="https://e-gallery.bugstack.top">在线访问</a> ·
    <a href="https://github.com/01Petard/E-Hentai-Fetcher">GitHub</a> ·
    <a href="https://github.com/01Petard/E-Hentai-Bridger">配套扩展</a>
  </p>
</div>

Gallery Lens 与 E-Hentai / ExHentai 官方无关，不托管图库内容。源站继续提供内容并决定账号的访问权限，本项目负责代理请求、解析与浏览交互。

## 你可以用它做什么

| 能力 | 使用体验 |
| --- | --- |
| 搜索与筛选 | 源站搜索语法、标签联想，以及页数、评分、种子等高级筛选 |
| 融合搜索 | EH / EX / 融合三态切换：融合模式并行检索两站，先到先展示，两站完成后按 EH 优先合并去重并补充仅 ExHentai 收录的画廊 |
| 结果展示 | 缩略图、瀑布流、扩展（单行大卡片）、最小化，每页 25／50／100 条、滚动续页及从详情返回原位 |
| 标签增强 | EhTagTranslation 中文译名、标签介绍、搜索建议及缓存更新 |
| 画廊详情 | 封面、上传者、标签、评分、目录分页与无缝浏览、评论和 Torrent |
| 沉浸式阅读 | 双页、手机单页和点按翻页、全屏、失败页重试、进度跳转、图片预载 |
| 画廊跟踪 | 从结果或详情收藏画廊，开启「保存浏览进度」后可从首页继续阅读 |
| 图片下载 | 单页浏览，预览图与原图下载 |
| 快捷导航 | 一键保存当前搜索与筛选、手动查看首屏更新、排序和编辑，随系统配置迁移 |
| 订阅 | 从快速导航导入或粘贴源站结果链接，手动刷新并筛选「未查看」或「稍后看」 |
| 隐私模式 | 图片默认模糊，桌面悬停或触屏按住后临时显示 |
| 调试 | `/debug` 支持网址调试与搜索调试（含高级搜索），可切换 EH / EX / 融合，并排查看原始响应与解析结果 |

在配置中心「访问站点」或搜索结果旁的按钮可切换 **EH / EX / 融合**。融合模式并行检索两站，任一侧先返回即先渲染，两站都完成后再按画廊编号去重合并（EH 结果优先，仅 ExHentai 收录的画廊补充在末尾）；单侧失败或超时不会阻塞另一侧：先到先展示，若最终仅有一侧成功则回退到该站的单站结果与单站分页，并给出轻量提示，不再继续请求失效站点。需要 Cookie 同时具备两站访问权限。切换站点时，快捷导航按当前模式选择源站（融合模式按 EH 基础地址解析），保留保存链接中的路径和查询参数。ExHentai 返回的新 `igneous` 会话令牌会由服务端接续。

配套 Bridger 扩展可以从源站打开同一条搜索、画廊详情或单图。搜索会恢复关键词和筛选，保留源站分页地址。Gallery Lens 使用自己的 Cookie 请求链接所属站点。

## 开始使用

首次打开首页会显示欢迎卡，点击「开始教程」进入五步引导。完成或跳过后，当前浏览器会记住教程状态。要重看，打开 **系统配置 → 站点与连接 → 上手教程**。教程状态保留在当前浏览器。

### 1. 配置自己的 Cookie

点击页面右上角的 **系统配置**，保存从正常登录源站的浏览器获取的 Cookie。系统配置会在搜索、订阅中心、画廊详情、单图和调试页上直接打开。

教程第一步可直接打开「站点与连接」。保存 Cookie 后会验证当前站点，成功后可点「试一次搜索」。也可用「测试当前站点」重新检查连接。

Cookie 保存在当前站点的 HttpOnly `eh_cookie` 中，前端不会直接读取或回显；服务端会使用它请求源站。**使用公共实例意味着信任实例运营者**，长期使用建议自行部署。不要把 Cookie 放进 Git、日志或问题反馈。

<details open>
<summary>查看原有配置示意</summary>

<img src="https://cdn.jsdelivr.net/gh/01Petard/imageURL@main/img/202609281017332.jpg" width="1280" alt="Gallery Lens Cookie 配置示意">

</details>

### 2. 将源站展示模式设为 Extended

当前搜索结果解析依赖源站的 **Extended** 模式。若提示“响应中没有 Extended 结果表格”，请在 E-Hentai / ExHentai 用户设置中切换列表展示模式。

在 **系统配置 → 搜索与结果 → 结果分页** 中设置每次搜索数量和自动续页。默认每页 25 条，滚到结果底部继续向下滚动时自动追加下一页。两项设置随系统配置导入和导出。

<details open>
<summary>查看 Extended 设置位置</summary>

<img src="https://cdn.jsdelivr.net/gh/01Petard/imageURL@main/img/202609290859512.png" width="500" alt="源站 Extended 展示模式设置">

</details>

若你觉得 **Extended** 模式 影响了原本网站的使用（比如你之前更偏爱 **缩略图** 这种模式），这里我提供了一种通过浏览器扩展来弥补的方法，可以调整画廊查询结果的展示：<a href="https://github.com/01Petard/E-Hentai-Bridger">配套扩展</a>

### 3. 按需开启隐私模式

在 **系统配置 → 浏览体验** 中开启，默认关闭。该偏好保存在当前浏览器。

搜索、详情、单页浏览与沉浸阅读中的内容图片会模糊。悬停或按住 **500ms** 后显示，移开或松手立即恢复。搜索标题和详情目录的悬浮预览会额外等待 **500ms** 再解除模糊。

### 4. 滚动浏览画廊目录

画廊详情页默认开启 **无缝浏览**。滚动接近图片目录底部时，后续缩略图会接着当前网格加载，不打断浏览节奏。可在目录标题旁取消勾选，或在 **系统配置 → 阅读与预载入** 中关闭。关闭后恢复分页，只显示当前页。

## 本地运行

使用 Node.js **`≥24`**，推荐 pnpm。

```sh
pnpm install
pnpm dev
```

打开 **[http://127.0.0.1:8765](http://127.0.0.1:8765)**；调试页为 `/debug`。

```sh
node --test tests/*.test.js # 现有 Node 测试
pnpm build                 # 构建前端
pnpm start                 # 本地预览，包含 API 中间件
```

桌面和触屏回归脚本使用生成的测试图库与响应。测试环境安装 Playwright 和 Chromium 后，先运行 `pnpm build`，再运行 `node tests/browser/flows.mjs`。若 Playwright 安装在项目外，可通过 `GALLERY_PLAYWRIGHT_MODULE` 指定其 `index.mjs` 绝对路径。也可通过 `GALLERY_BROWSER_BIN` 指定本机 Chromium 内核浏览器的可执行文件。

联测 Bridger 时先构建两个项目。将 `GALLERY_BRIDGER_DIST` 指向扩展的 `dist` 绝对路径，再运行 `node tests/browser/handoff.mjs`。脚本加载真实扩展，使用合成源站页面和本地 Gallery Lens 验证完整跳转。

仅个人本地调试时，可在 `.env.local` 中设置 `EH_COOKIE`，供浏览器尚未配置 Cookie 时使用：

```dotenv
EH_COOKIE=your-cookie
```

公共或多用户部署不要配置共享 `EH_COOKIE`，否则未配置 Cookie 的访问者可能使用同一账号会话。

## 部署与更新

### Docker

在项目根目录执行：

```sh
./deploy-docker.sh
```

脚本构建镜像、替换同名容器，并复用快捷链接数据卷。默认只监听本机 **`127.0.0.1:8765`**，无需额外数据库。

```sh
./deploy-docker.sh 20261016       # 指定 YYYYMMDD 格式镜像标签
PORT=9000 ./deploy-docker.sh     # 自定义宿主机端口

docker logs --tail 100 -f e-hentai-fetcher
```

更新源码后重新执行脚本即可。构建失败会在替换前停止；替换容器时会短暂中断，脚本没有自动健康检查或回滚。需要远程访问时，按自己的部署环境配置反向代理与 HTTPS。

命名卷 **`e-hentai-fetcher-data`** 保存快捷链接，由该实例的访问者共享；Cookie 不写入此卷。更新时保留数据卷，快捷链接还可通过界面导出 JSON 备份。

### Vercel

导入**整个仓库**，使用 `pnpm build`，前端输出目录为 `dist`。`api/` 中的 Serverless Functions 提供代理、下载与数据增强接口，[vercel.json](vercel.json) 配置相关重写。

只上传 `dist` 到静态托管无法提供完整功能。线上环境不要配置个人调试用的共享 Cookie。

## 数据保存在哪里

| 数据 | 保存位置 |
| --- | --- |
| 用户 Cookie | 当前站点的 HttpOnly Cookie |
| 搜索状态 | 当前标签页会话 |
| 画廊跟踪、最近阅读、搜索更新基准 | 浏览器本地存储 |
| 订阅、画廊更新记录和 ntfy 配置 | 浏览器本地存储，随当前浏览器保存 |
| 浏览偏好与隐私模式 | 浏览器本地存储 |
| 标签数据库 | 服务端缓存 + IndexedDB |
| 沉浸阅读图片缓存 | 浏览器缓存 |
| Docker 快捷链接 | `e-hentai-fetcher-data` 数据卷 |

点击「保存搜索链接」后，搜索条件会加入快捷导航。Docker 实例的快捷导航由实例访问者共享。

## 订阅

从页面顶部打开「订阅中心」，进入 `/subscriptions`。旧地址 `/inbox` 和 `/?inbox=1` 会转到订阅中心。

在首页「画廊跟踪」末尾点击「订阅搜索链接」，可沿用站点、查询词和筛选条件。也可选择「新建订阅」，从快速导航导入已保存的查询，或粘贴 E-Hentai / ExHentai 的搜索、标签和上传者结果页链接，每行一个。首次「刷新订阅」建立基准。之后刷新时，最多同时检查两条订阅，每条检查前五个源站结果页，新增画廊去重后显示在「画廊更新」里。暂停订阅会保留基准和历史。从订阅打开一个画廊会将其标为已查看，「查看最新画廊」打开当前来源中最新的未查看画廊。从详情返回时恢复订阅来源和滚动位置。点击订阅名称可打开该订阅的画廊搜索结果，刷新和重试也支持单条订阅。删除单条更新后可在 5 秒内撤销。

可在系统配置的「订阅通知」下配置 `ntfy.sh` 主题和可选访问令牌，并在 ntfy 网页订阅同一主题、允许桌面通知。有新增的手动刷新会发送一条摘要。访问令牌保存在当前浏览器，系统配置导出不包含令牌。通知包含新增数量和订阅中心链接。跨设备打开链接时，页面会显示接收设备本机的订阅记录。

## 个人配置迁移与相似画廊

在「系统配置 → 数据与备份 → 个人配置迁移」用一个文件备份偏好、快捷导航、画廊跟踪和订阅规则。当前筛选、教程状态、浏览记录、阅读进度、订阅更新与刷新基准留在本机。导入预览会说明要替换的设置，以及个人记录的新增和重复数量。也可导入此前单独导出的系统配置或个人数据文件。Cookie 和 ntfy 令牌仍单独配置。

在画廊详情的标签区选择「找相似画廊」，选择搜索方向，勾选或排除标签，也可直接编辑搜索条件，再打开当前源站的搜索结果。

## 常见问题

**Cookie 正确，为什么 ExHentai 仍然拒绝？** 源站会综合账号权限、会话、`igneous` 和网络出口决定是否允许访问。可从正常登录的浏览器重新复制完整 Cookie，检查网络后再试；项目不会绕过源站权限。

**为什么提示源站已临时封禁当前 IP？** 短时间内请求过多会触发源站的 IP 临时封禁。页面会显示封禁提示与剩余时长，等待解封后再试；期间可减少搜索续页和调试请求。

**封面能显示，目录缩略图却不行？** 不同图片可能来自不同节点，封面正常不能证明目录图片节点可达。查看具体失败资源和 `/debug`，区分网络、源站响应与解析问题。

**为什么搜索数量或浏览位置不完全准确？** 部分数据来自 HTML 解析和估算，不能等同于源站完整统计。

**源站更新后某项功能失效了？** 页面结构变化可能使解析逻辑需要调整。反馈时提供脱敏的请求信息和复现步骤，不提交 Cookie 或私人内容。

## 鸣谢与反馈

标签翻译、介绍与联想来自 [EhTagTranslation Database](https://github.com/EhTagTranslation/Database)，并参考 [EhSyringe](https://github.com/EhTagTranslation/EhSyringe) 与 [E-Hentai-Downloader](https://github.com/ccloli/E-Hentai-Downloader)。

欢迎通过 [Issues](https://github.com/01Petard/E-Hentai-Fetcher/issues) 反馈。当前仓库未提供 `LICENSE` 文件；源站内容和第三方数据的使用权限分别遵循其原有约定。
