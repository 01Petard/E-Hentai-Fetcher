# tests/

> L2 | Parent: [AGENTS.md](../AGENTS.md)

- `personalData.test.js` 验证迁移合并、重复预览和失败回滚。
- `browser/` 在真实浏览器中验证核心使用流程。
- `configuration.test.js` 验证偏好、配置兼容与导入导出。
- `configurationQuickLinks.test.js` 验证服务端快捷导航持久化。
- `galleryDetails.test.js` 验证详情分页、图片范围续载和请求缓存。
- `galleryDownload.test.js` 验证下载范围、重试和归档。
- `galleryFetch.test.js` 验证搜索代理的连接复用、响应契约和会话错误码。
- `galleryJourney.test.js` 验证本机书库和搜索返回状态。
- `imageDownload.test.js` 验证图片代理与下载响应。
- `immersiveCache.test.js` 验证阅读器的预载缓存。
- `immersiveProgress.test.js` 验证阅读进度和重置。
- `quickLinkUpdates.test.js` 验证导航新增编号与数量累计、融合去重和发布时间权重。
- `searchHistory.test.js` 验证查询条件恢复、历史去重、容量与异常存储。
- `searchHandoff.test.js` 验证转交地址、筛选和源站分页。
- `searchResults.test.js` 验证搜索分页、缓存和标签索引。
- `searchState.test.js` 验证并发搜索、续页及错误状态。
- `sourceBan.test.js` 验证源站 IP 临时封禁页识别与剩余时长提取。
- `sessionCookies.test.js` 验证源站会话隔离与更新。
- `sourceSite.test.js` 验证站点切换和代理地址规则。
- `subscriptionInbox.test.js` 验证订阅链接、刷新基准、封面补齐、去重、暂停及 ntfy 请求。
- `theme.test.js` 验证主题和色板同步。

[PROTOCOL]: Update this header on change, then check AGENTS.md
