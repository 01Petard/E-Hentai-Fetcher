// [INPUT]: 调用搜索返回状态，使用内存存储。
// [OUTPUT]: 验证保存范围、清除行为和存储失败回退。
// [POS]: 搜索与阅读流程的状态回归测试。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readSearchReturn, saveSearchReturn} from '../src/lib/searchReturn.js';

function memoryStorage() {
  const entries = new Map();
  return {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key),
  };
}

test('search return is bound to the query and active account cache scope', () => {
  const storage = memoryStorage();
  const requestUrl = 'https://e-hentai.org/?f_search=fixture&next=25';
  const anchor = 'https://e-hentai.org/g/42/abc/';
  const snapshot = {scope: 'a', requestUrl, anchor, offset: -100, visited: [requestUrl], result: {items: [{url: anchor}]}};
  assert.equal(saveSearchReturn(storage, snapshot), true);
  assert.deepEqual(readSearchReturn(storage, 'a', requestUrl), snapshot);
  assert.equal(readSearchReturn(storage, 'b', requestUrl), null);
  assert.equal(readSearchReturn(storage, 'a', 'https://exhentai.org/'), null);
  storage.setItem = () => { throw new Error('quota'); };
  assert.equal(saveSearchReturn(storage, {...snapshot, offset: 12}), false);
  assert.equal(readSearchReturn(storage, 'a', requestUrl), null);
});
