# src/components/

> L2 | Parent: [src/AGENTS.md](../AGENTS.md)

- `CatalogImagePreview.vue` 显示目录图片的悬浮预览。
- `DebugPage.vue` 支持网址与搜索两种调试入口，固定 Extended 布局并按 EH/EX/融合填充固定并排的原始响应占位槽位；融合模式复用 `fusionSearch.js` 的渐进式双源加载，先到先展示、双方完成后合并，单侧失败时回退到单站结果与分页，并用搜索页四种视图分页预览解析结果。
- `DetailPage.vue` 按传入站点打开画廊详情，编排目录分页、无缝续载、评论跳转、收藏、图库与种子下载、原站入口、目录显示设置、续读、订阅返回和相似画廊搜索；加载骨架复用真实头部、元数据、标签、目录卡与评论的容器和槽位，只替换叶子内容。
- `GalleryCompare.vue` 读取两个画廊的详情，并并排比较标签。
- `GalleryDownloadDialog.vue` 收集下载选项并显示成功比例、剩余页数和失败页。
- `GalleryTracking.vue` 展示首页画廊跟踪索引带与空状态，编辑入口指向系统配置。
- `ImmersiveReader.vue` 先显示目录缩略图，再加载低保真图。提供翻页、预载和进度。
- `InboxNavLink.vue` 提供订阅中心入口和未查看计数，返回时恢复来源与滚动位置。
- `LinkManager.vue` 在系统配置中提供快捷导航与画廊跟踪的拖拽排序、增删和保存。
- `LoadingIndicator.vue` 渲染加载动画。
- `NtfySettings.vue` 提示未保存的修改，在系统配置保存主题和凭据，并发送测试通知。
- `OnboardingTour.vue` 展示五步引导的欢迎卡和蒙版，第一步可进入连接配置。
- `PageMessage.vue` 在页面上方展示带可选操作的短时反馈。
- `QuickNavigation.vue` 展示首页快捷导航入口、保存搜索链接与订阅搜索链接操作。
- `SearchBox.vue` 提供画廊分类位掩码过滤、搜索输入、标签联想、高级筛选和地址生成，供首页搜索与调试页搜索调试复用。
- `SearchResults.vue` 展示搜索结果标题、分页、视图切换、四种画廊布局、标签详情、画廊对比与续载状态；加载时固定渲染结果头与进度条槽位，避免数据到达后头部高度突变。
- `SearchSkeleton.vue` 按搜索视图和手机列数渲染加载占位，复用四种真实视图的网格、卡片与行结构类名，只把叶子内容换成占位色块。
- `SettingsDialog.vue` 全局系统配置浮层，统一承载站点连接、Cookie、外观、搜索与阅读偏好、个人配置迁移、标签数据库、导航与链接管理；可由首页或 settingsOverlay 独立挂载。
- `SettingsSelect.vue` 提供系统配置和订阅中心的下拉选择，支持字符串、布尔值和数值。
- `SiteHeader.vue` 统一展示主页、订阅中心和系统配置。
- `SubscriptionInbox.vue` 提供首条订阅入口，并行刷新订阅，按日期和查看状态展示更新，并提供搜索跳转与浮层取消确认。
- `TorrentDropdown.vue` 为首页和详情页提供种子下载按钮。按画廊标题保存种子。详情页显示种子数量，用 actionFirst 前置下载按钮，列表按内容定宽，并在空闲时静默预取列表。
- `UiIcon.vue` 提供界面图标。

[PROTOCOL]: Update this header on change, then check AGENTS.md
