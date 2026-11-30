// [INPUT]: 使用包含浏览痕迹的旧版备份。
// [OUTPUT]: 验证仅迁移收藏和订阅规则，并保留本机状态。
// [POS]: 个人配置迁移回归测试。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {normalizePersonalData, readPersonalData, importPersonalData} from '../src/lib/personalData.js';
import {inboxKey} from '../src/lib/subscriptionInbox.js';

test('old backup traces are ignored while current local history remains intact', async () => {
  const source = {url: 'https://e-hentai.org/?f_search=fixture', label: 'Fixture', paused: true};
  const progressKey = 'gallery-lens.immersive-progress:/g/1/abc/';
  const values = new Map([[progressKey, '4'], [inboxKey, JSON.stringify({version: 1, subscriptions: [], entries: [{id: '/g/1/abc/'}]})]]);
  const storage = {getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key)};
  const incoming = normalizePersonalData({format: 'gallery-lens.personal-data', version: 1, favorites: [],
    subscriptions: [{...source, checkedAt: 12, known: ['/g/2/abc/']}], progress: [{id: '/g/2/abc/', page: 2}], entries: []});
  await assert.rejects(importPersonalData(storage, incoming, () => Promise.reject(new Error('配置失败'))), /配置失败/);
  assert.deepEqual(JSON.parse(storage.getItem(inboxKey)).subscriptions, []);
  await importPersonalData(storage, incoming);
  assert.equal(storage.getItem(progressKey), '4');
  const inbox = JSON.parse(storage.getItem(inboxKey));
  assert.deepEqual(inbox.entries, [{id: '/g/1/abc/'}]);
  assert.deepEqual(inbox.subscriptions, [{...source, checkedAt: null, known: [], limited: false}]);
  assert.deepEqual(readPersonalData(storage), incoming);
});
