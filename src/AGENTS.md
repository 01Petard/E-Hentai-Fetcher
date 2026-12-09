# src/

> L2 | Parent: [AGENTS.md](../AGENTS.md)

- `App.vue` 编排首页搜索、源站转交、结果续页和返回、本机书库、系统配置、连接验证、一键订阅和个人配置迁移。系统配置的「导航与链接」集中编辑快捷导航和画廊跟踪。源站个人设置入口跟随访问站点。
- `main.js` 初始化配置、液态背景和触屏隐私交互，并按地址挂载首页、详情页或订阅中心。
- `settingsOverlay.js` 按需加载系统配置，在当前页面打开配置浮层。
- `components/` 提供图库阅读与配置控件。
- `lib/` 提供搜索聚合、配置持久化和源站解析。
- `styles/` 提供页面、隐私和主题样式。系统样式统一首页、详情和订阅中心的正文边距。主题入口统一字阶与文字语义色，并提供液态材质配色。

[PROTOCOL]: Update this header on change, then check AGENTS.md
