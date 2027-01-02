# src/lib/

> L2 | Parent: [src/AGENTS.md](../AGENTS.md)

- `appState.js` 全站单例状态与持久化编排，共享偏好、快捷导航、我的收藏、本机书库、展示视图与 Cookie 配置。
- `categoryFilter.js` 定义 E-Hentai 分类位掩码、分类清单与点击切换规则，1023 回落为全不过滤。
- `configuration.js` 初始化、验证及导入导出浏览器配置，包含搜索历史、智能排序、隐私与阅读偏好。
- `galleryDetails.js` 按图片范围加载目录，保留源站分页并按会话缓存响应。
- `galleryDownload.js` 计算下载范围，复用首图链接，按原图回退策略下载图片并命名归档文件。
- `fusionSearch.js` 定义 EH/EX/融合站点模式与标签、融合游标编解码、EH 优先的 EX 独占合并，以及首页与调试页共用的渐进式双源加载（先到先展示、单侧超时中断不阻塞另一侧、单侧最终失败回退到存活侧单站游标）。
- `galleryLibrary.js` 保存本机收藏、续读封面和最近阅读记录。
- `immersiveCache.js` 预载阅读图片并维护内存缓存。
- `immersiveProgress.js` 读写及清除本机阅读进度。
- `liquidBackground.js` 采样主题色，绘制连续色流。
- `loadingStyle.js` 定义各页面共用的加载动画偏好。
- `ntfyNotifications.js` 读取和校验通知设置并向 ntfy.sh 发布摘要。
- `pageMessages.js` 共享全站通知队列，按操作标识替换和清除通知。
- `palettes.js` 定义主题色板及默认色板。
- `personalData.js` 校验并合并本机收藏和订阅规则。
- `parseDetails.js` 解析画廊详情和种子数量、星级图和单图详情，生成本地阅读链接。
- `parseGallery.js` 解析源站搜索词、搜索结果、标签和分页游标。
- `parseTorrents.js` 从源站页面提取种子列表。
- `plainText.js` 将可能含 HTML 的标签译名与介绍折叠为纯文本。
- `privacyMode.js` 提供共享隐私状态和触屏按住显示。
- `quickLinkUpdates.js` 复用搜索首屏，按站点模式缓存发布时间与新增画廊编号，打开时交给搜索结果。仅对首页展示排序。
- `quickLinks.js` 从系统配置或容器接口读取并校验快捷导航。
- `search.js` 验证高级筛选并生成源站查询地址。
- `searchConnection.js` 调用搜索代理，区分会话、连接和页面格式错误。
- `searchHistory.js` 按站点和查询条件去重，保留最近 30 条本机搜索。提供清空确认文案。
- `searchHandoff.js` 恢复 Bridger 的源站查询、关键词和筛选。
- `searchResults.js` 缓存源页并沿游标聚合首页分页。
- `searchReturn.js` 按标签页和会话范围保存结果快照及返回位置。
- `sourceSite.js` 验证源站地址，保留或切换域名。
- `subscriptionInbox.js` 合并订阅结果、封面摘要与最新发布时间，删除更新并生成保留未查看筛选的返回地址。
- `tagSearchIndex.js` 分批构建标签联想索引。
- `tagTranslations.js` 读取缓存并同步标签翻译。
- `theme.js` 解析系统主题并同步主题偏好。
- `tooltips.js` 通过事件委托展示按钮、设置说明和图标的悬停与焦点提示。

[PROTOCOL]: Update this header on change, then check AGENTS.md
