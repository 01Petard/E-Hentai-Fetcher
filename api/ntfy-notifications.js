// [INPUT]: 使用服务端的 ntfy 摘要路由。
// [OUTPUT]: 提供 Vercel 的同源通知入口。
// [POS]: /api/ntfy-notifications 部署适配。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import {apiHandler} from './_handler.js';

export default apiHandler('/api/ntfy-notifications');
