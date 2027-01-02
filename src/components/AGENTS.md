# src/components/

> L2 | Parent: [src/AGENTS.md](../AGENTS.md)

- `CatalogImagePreview.vue` 显示目录图片的悬浮预览。
- `ConfirmDialog.vue` 统一危险操作、草稿和任务中断确认。支持倒计时、备选操作与异步提交。
- `DebugPage.vue` 支持网址与搜索两种调试入口，固定 Extended 布局并按 EH/EX/融合填充固定并排的原始响应占位槽位；融合模式复用 `fusionSearch.js` 的渐进式双源加载，先到先展示、双方完成后合并，单侧失败时回退到单站结果与分页，并用搜索页四种视图分页预览解析结果。
- `DetailPage.vue` 按传入站点打开画廊详情，常显滚动标签列表，提供悬浮阅读。恢复目录位置，编排目录分页、无缝续载、评论跳转、收藏、画廊与种子下载、原站入口、常显目录设置、续读、订阅返回和相似画廊搜索；加载骨架复用真实头部、元数据、标签、目录卡与评论的容器和槽位，只替换叶子内容。
- `GalleryCompare.vue` 读取两个画廊的详情，比较元数据和标签，支持仅看差异。
- `GalleryDownloadDialog.vue` 收集下载选项，预检所选首图，按任务确认回退策略，关闭时确认任务去留，支持最小化及离页提醒，汇总原图、回退与缺页。
- `GalleryTracking.vue` 展示首页我的收藏索引带与空状态，编辑入口指向系统配置。
- `ImmersiveReader.vue` 先显示目录缩略图，再加载低保真图。提供阅读方向、双页逐页翻动、缩放、预载方案、进度预览和读完操作。
- `InboxNavLink.vue` 提供订阅中心入口和未查看计数，返回时恢复来源、未查看筛选与滚动位置。
- `LinkManager.vue` 在系统配置中切换快捷导航智能排序，提供快捷导航与我的收藏的拖拽排序、增删和保存。由配置浮层反馈保存结果。
- `LoadingIndicator.vue` 渲染加载动画。
- `NtfySettings.vue` 提示未保存的修改，在系统配置保存主题和凭据，并发送测试通知。
- `OnboardingTour.vue` 展示五步引导的欢迎卡和蒙版，第一步可进入连接配置。
- `PageMessage.vue` 在页面、原生弹窗和全屏阅读器顶部展示三色通知，支持撤销与重试。
- `PreloadSettings.vue` 为系统配置和阅读器提供同一组预载开关、方案与前后张数。
- `QuickNavigation.vue` 展示首页快捷导航智能排序开关、链接新增数、保存搜索链接与订阅搜索链接操作。
- `ReadingShelf.vue` 展示近期进度卡片。移除前确认同时删除进度。
- `ResultControls.vue` 为首页和调试台提供分页和视图选择。页码槽由宿主填充。
- `SearchBox.vue` 恢复本机搜索历史，支持单条撤销和批量清空确认。提供分类排除与仅看、搜索输入、标签联想、高级筛选和地址生成，供首页搜索与调试页搜索调试复用。
- `SearchCover.vue` 为结果卡片懒加载封面。失败后自动退避重试，卸载时取消计时。
- `SearchResults.vue` 展示搜索结果标题、分页、视图切换、四种画廊布局与新增角标、位置恢复、封面自动重试、标签搜索、画廊对比与续载状态；加载时固定渲染结果头与进度条槽位，避免数据到达后头部高度突变。
- `SearchSkeleton.vue` 按搜索视图和手机列数渲染加载占位，复用四种真实视图的网格、卡片与行结构类名，只把叶子内容换成占位色块。
- `SettingsDialog.vue` 全局系统配置浮层，统一承载分站连接检测、历史与隐私偏好、Cookie、外观、搜索与阅读偏好、个人配置迁移、标签数据库、导航与链接管理；可由首页或 settingsOverlay 独立挂载。
- `SettingsSelect.vue` 为配置、订阅、目录和阅读器提供键盘下拉选择。弹层按视口空间定位。
- `SiteChoice.vue` 统一首页、配置和调试台的 EH、EX 与融合模式选择。
- `SiteHeader.vue` 统一展示主页、订阅中心和系统配置，监听隐私模式快捷键。
- `SubscriptionInbox.vue` 提供首条订阅入口，支持停止并行刷新、保留检查摘要和仅重试失败项，按日期和查看状态展示更新，并提供搜索跳转与浮层取消确认。
- `TorrentDropdown.vue` 为首页和详情页提供种子下载按钮。按画廊标题保存种子。详情页显示种子数量，用 actionFirst 前置下载按钮，列表按内容定宽，并在空闲时静默预取列表。
- `UiIcon.vue` 统一导航、阅读、删除、刷新和结果状态图标。

[PROTOCOL]: Update this header on change, then check AGENTS.md
