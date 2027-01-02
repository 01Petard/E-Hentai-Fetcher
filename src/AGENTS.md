# src/

> L2 | Parent: [AGENTS.md](../AGENTS.md)

- `App.vue` 首页查询编排层，引用全站共享状态和 `SettingsDialog`，组合 `SearchBox`、`QuickNavigation`、`GalleryTracking`、`ReadingShelf`、`SearchResults`，恢复历史并将导航新增编号传给搜索结果，处理源站转交、EH/EX/融合搜索与结果续页和返回、本机书库与一键订阅。
- `main.js` 初始化主题、全站共享状态、液态背景和触屏隐私交互，挂载控件提示与全站通知，并按地址挂载首页、详情页、订阅中心或调试台。
- `settingsOverlay.js` 按需加载全局 `SettingsDialog`，在详情、订阅和调试页独立打开配置浮层，不依赖首页编排。
- `components/` 提供图库阅读与配置控件。
- `lib/` 提供搜索聚合、配置持久化和源站解析。
- `styles/` 提供页面、隐私和主题样式。系统样式统一首页、详情和订阅中心的正文边距。主题入口统一字阶与文字语义色，并提供液态材质配色。

[PROTOCOL]: Update this header on change, then check AGENTS.md
