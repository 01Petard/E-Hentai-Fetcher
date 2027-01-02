# styles/

> L2 | Parent: [AGENTS.md](../AGENTS.md)

- `index.css` 固定全局样式的层叠顺序。
- `palettes.css` 将皮肤色板映射为语义色。
- `theme.css` 定义界面字体和画廊标题的多语言回退顺序，定义明暗主题、圆角和液态背景变量。
- `style.css` 提供首页、设置和共享控件的基础布局；首页组件样式按 `SearchBox`、`QuickNavigation`、`GalleryTracking`、`SearchResults` 的边界在 `system.css` 与 `refinements.css` 中分层组织，组件私有规则置于对应 Vue 文件的 scoped 样式中；搜索骨架与真实结果共用布局容器，只用占位色块替换叶子内容。
- `loadingIndicator.css` 定义加载指示器及其动画。
- `details.css` 布局画廊目录、详情与阅读器；详情骨架沿用真实容器与槽位，尺寸与加载后内容对齐。
- `privacyMode.css` 控制图片模糊、临时显示、标题模糊与订阅封面隐藏。
- `system.css` 将主题变量应用到各页面和浮层。
- `refinements.css` 调整搜索、阅读、订阅和配置的交互状态及窄屏布局。
- `controls.css` 统一控件尺寸、开关、弹窗、说明、进度、状态标记和键盘焦点。
- `motion.css` 定义页面入场、控件反馈和减弱动效规则。

[PROTOCOL]: Update this header on change, then check AGENTS.md
