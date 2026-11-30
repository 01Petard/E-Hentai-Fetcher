// [INPUT]: 使用带订阅基准和阅读记录的合成备份。
// [OUTPUT]: 验证迁移的合并策略和失败回滚。
// [POS]: 个人数据迁移回归测试。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {favoritesKey} from '../src/lib/galleryLibrary.js';
import {progressPrefix} from '../src/lib/immersiveProgress.js';
import {importPersonalData, mergePersonalData, normalizePersonalData, readPersonalData} from '../src/lib/personalData.js';
import {inboxKey} from '../src/lib/subscriptionInbox.js';

const source = 'https://e-hentai.org/?f_search=fixture';
const gallery = id => ({id: `/g/${id}/abc/`, url: `https://e-hentai.org/g/${id}/abc/`, title: `Gallery ${id}`});
const entry = id => ({...gallery(id), sources: [source], receivedAt: 20, read: true, later: true});
const backup = fields => normalizePersonalData({format: 'gallery-lens.personal-data', version: 1, favorites: [], recent: [],
  progress: [], subscriptions: [], entries: [], removedIds: [], ...fields});
const subscription = (checkedAt, ...known) => ({url: source, label: 'Fixture', checkedAt, known, paused: false});

function storage(initial = []) {
  const values = new Map(initial);
  return {get length() { return values.size; }, key: index => [...values.keys()][index],
    getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key)};
}

test('preview counts local duplicates and excludes previously removed updates', () => {
  const existing = backup({favorites: [gallery(1)], progress: [{id: gallery(1).id, page: 2}], removedIds: [gallery(2).id],
    subscriptions: [subscription(11, gallery(1).id)]});
  const incoming = backup({favorites: [gallery(1), gallery(3)], progress: [{id: gallery(1).id, page: 4}],
    subscriptions: [subscription(21, gallery(3).id)], entries: [entry(2), entry(3)]});
  const {merged, counts} = mergePersonalData(existing, incoming);
  assert.deepEqual(counts.favorites, {added: 1, duplicate: 1});
  assert.deepEqual(counts.entries, {added: 1, duplicate: 1});
  assert.deepEqual(merged.entries, [entry(3)]);
  assert.equal(merged.progress[0].page, 2);
  assert.equal(merged.subscriptions[0].checkedAt, 21);
  assert.deepEqual(merged.subscriptions[0].known, [gallery(1).id, gallery(3).id]);
});

test('valid backups can round-trip and a failed import rolls back previous writes', async () => {
  const k = progressPrefix + gallery(2).id;
  const store = storage([[favoritesKey, '[]'], ['gallery-lens.ntfy-notifications', 'sensitive-fixture']]);
  const incoming = backup({favorites: [gallery(1)], progress: [{id: gallery(2).id, page: 3}],
    subscriptions: [subscription(null)], entries: [entry(3)], removedIds: [gallery(1).id]});
  const originalWrite = store.setItem;
  store.setItem = (key, value) => {
    if (key === k) throw new Error('Storage is full');
    originalWrite(key, value);
  };
  await assert.rejects(importPersonalData(store, incoming), /Storage is full/);
  assert.equal(store.getItem(favoritesKey), '[]');
  assert.equal(store.getItem(inboxKey), null);
  store.setItem = originalWrite;
  await assert.rejects(importPersonalData(store, incoming, () => Promise.reject(new Error('Configuration failed'))), /Configuration failed/);
  assert.equal(store.getItem(favoritesKey), '[]');
  assert.equal(store.getItem(inboxKey), null);
  assert.equal(store.getItem(k), null);
  await importPersonalData(store, incoming);
  assert.deepEqual(readPersonalData(store), incoming);
  assert.equal(JSON.stringify(readPersonalData(store)).includes('sensitive-fixture'), false);
  assert.throws(() => backup({subscriptions: [{...subscription(null), url: 'https://example.org/'}]}), /格式无效/);
});
