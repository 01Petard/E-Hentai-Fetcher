# src/lib/

> L2 | Parent: [src/AGENTS.md](../AGENTS.md)

- `configuration.js` 初始化、验证及导入导出浏览器配置，包含搜索分页与教程状态。
- `galleryDetails.js` 聚合详情图片页，保留源站目录范围并按会话缓存响应。
- `galleryDownload.js` 计算下载范围，收集图库图片并命名归档文件。
- `galleryLibrary.js` 保存本机收藏和最近阅读记录。
- `immersiveCache.js` 预载阅读图片并维护内存缓存。
- `immersiveProgress.js` 读写及清除本机阅读进度。
- `loadingStyle.js` 定义各页面共用的加载动画偏好。
- `ntfyNotifications.js` 校验通知设置并向 ntfy.sh 发布摘要。
- `palettes.js` 定义主题色板及默认色板。
- `parseDetails.js` 解析画廊详情和单图详情，生成本地阅读链接。
- `parseGallery.js` 解析源站搜索结果、标签和分页游标。
- `parseTorrents.js` 从源站页面提取种子列表。
- `privacyMode.js` 提供共享隐私状态和触屏按住显示。
- `search.js` 验证高级筛选并生成源站查询地址。
- `searchConnection.js` 调用搜索代理，区分会话、连接和页面格式错误。
- `searchHandoff.js` 恢复 Bridger 的源站查询、关键词和筛选。
- `searchResults.js` 缓存源页并沿游标聚合首页分页。
- `searchReturn.js` 按标签页和会话范围保存结果快照及返回位置。
- `sourceSite.js` 验证源站地址，保留或切换域名。
- `subscriptionInbox.js` 检查订阅链接、分页结果与本机收件箱状态。
- `tagSearchIndex.js` 分批构建标签联想索引。
- `tagTranslations.js` 读取缓存并同步标签翻译。
- `theme.js` 解析系统主题并同步主题偏好。

[PROTOCOL]: Update this header on change, then check AGENTS.md
