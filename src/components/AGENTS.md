# src/components/

> L2 | Parent: [src/AGENTS.md](../AGENTS.md)

- `CatalogImagePreview.vue` 显示目录图片的悬浮预览。
- `DebugPage.vue` 发送代理请求，展示响应和画廊解析结果。
- `DetailPage.vue` 按传入站点打开画廊详情，编排目录分页、无缝续载、评论跳转、收藏、图库与种子下载、原站入口、目录显示设置、续读、订阅返回和相似画廊搜索。
- `GalleryCompare.vue` 读取两个画廊的详情，并并排比较标签。
- `GalleryDownloadDialog.vue` 收集下载选项并显示成功比例、剩余页数和失败页。
- `ImmersiveReader.vue` 先显示目录缩略图，再加载低保真图。提供翻页、预载和进度。
- `InboxNavLink.vue` 提供订阅中心入口和未查看计数，返回时恢复来源与滚动位置。
- `LoadingIndicator.vue` 渲染加载动画。
- `NtfySettings.vue` 提示未保存的修改，在系统配置保存主题和凭据，并发送测试通知。
- `OnboardingTour.vue` 展示五步引导的欢迎卡和蒙版，第一步可进入连接配置。
- `PageMessage.vue` 在页面上方展示带可选操作的短时反馈。
- `SearchSkeleton.vue` 按搜索视图和手机列数渲染加载占位。
- `SettingsSelect.vue` 提供系统配置和订阅中心的下拉选择，支持字符串、布尔值和数值。
- `SiteHeader.vue` 统一展示主页、订阅中心和系统配置。
- `SubscriptionInbox.vue` 提供首条订阅入口，并行刷新订阅，按日期和查看状态展示更新，并提供搜索跳转与浮层取消确认。
- `TorrentDropdown.vue` 为首页和详情页提供种子下载按钮。按画廊标题保存种子。详情页显示种子数量，用 actionFirst 前置下载按钮，列表按内容定宽，并在空闲时静默预取列表。
- `UiIcon.vue` 提供界面图标。

[PROTOCOL]: Update this header on change, then check AGENTS.md
