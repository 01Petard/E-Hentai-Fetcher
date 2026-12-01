// [INPUT]: 调用本机书库和搜索返回状态，使用内存存储。
// [OUTPUT]: 验证保存范围、清除行为和存储失败回退。
// [POS]: 搜索与阅读流程的状态回归测试。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {favoritesKey, readGalleryLibrary, recentReadingKey, recordRecentReading, saveGalleryFavorites, toggleGalleryFavorite} from '../src/lib/galleryLibrary.js';
import {readSearchReturn, saveSearchReturn} from '../src/lib/searchReturn.js';

function memoryStorage() {
  const entries = new Map();
  return {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key),
  };
}

test('favorites normalize catalog pages and preserve the originating site', () => {
  const storage = memoryStorage();
  const url = 'https://e-hentai.org/g/42/abc/';
  const exUrl = 'https://exhentai.org/g/42/abc/';
  toggleGalleryFavorite(storage, {title: 'A', url});
  toggleGalleryFavorite(storage, {title: 'B', source: `${exUrl}?p=1`});
  assert.throws(() => toggleGalleryFavorite(storage, {title: '', url: 'https://other.example/g/42/abc/'}), /画廊地址无效/);
  assert.deepEqual(readGalleryLibrary(storage, favoritesKey), [{url: exUrl, title: 'B'}, {url, title: 'A'}]);
  toggleGalleryFavorite(storage, {source: url.replace(/\/$/, '')});
  assert.deepEqual(readGalleryLibrary(storage, favoritesKey), [{url: exUrl, title: 'B'}]);
});

test('manual favorites save keeps order and rejects half-valid input', () => {
  const storage = memoryStorage();
  const entries = saveGalleryFavorites(storage, [
    {title: ' 首个 ', url: 'https://e-hentai.org/g/7/aaa/'},
    {title: '第二个', url: 'https://exhentai.org/g/8/bbb/?p=2'},
  ]);
  assert.deepEqual(entries, [{url: 'https://e-hentai.org/g/7/aaa/', title: '首个'}, {url: 'https://exhentai.org/g/8/bbb/', title: '第二个'}]);
  assert.deepEqual(JSON.parse(storage.getItem(favoritesKey)), entries);
  const before = storage.getItem(favoritesKey);
  assert.throws(() => saveGalleryFavorites(storage, [{title: '', url: 'https://e-hentai.org/g/7/aaa/'}]), /需要填写标题/);
  assert.throws(() => saveGalleryFavorites(storage, [{title: '无效', url: 'https://e-hentai.org/g/7/zzz/'}]), /画廊地址无效/);
  assert.throws(() => saveGalleryFavorites(storage, [{title: '重复', url: 'https://e-hentai.org/g/7/aaa/'}, {title: '重复2', url: 'https://e-hentai.org/g/7/aaa/'}]), /地址重复/);
  assert.equal(storage.getItem(favoritesKey), before);
  assert.deepEqual(saveGalleryFavorites(storage, []), []);
  assert.equal(storage.getItem(favoritesKey), '[]');
});

test('recent reading updates in place, bounds history, and ignores invalid positions', () => {
  const storage = memoryStorage();
  for (let id = 1; id <= 9; id++) recordRecentReading(storage, {title: `Fixture ${id}`, source: `https://e-hentai.org/g/${id}/abc/`, totalImages: 10}, 4);
  const source = 'https://e-hentai.org/g/3/abc/';
  recordRecentReading(storage, {title: 'Fixture 3', source, totalImages: 10}, 5);
  recordRecentReading(storage, {title: 'Fixture 3', source, totalImages: 10}, 11);
  const items = readGalleryLibrary(storage, recentReadingKey);
  assert.equal(items.length, 8);
  assert.equal(items.filter(item => item.url === source).length, 1);
  assert.deepEqual(items[0], {title: 'Fixture 3', url: source, page: 5, total: 10});
});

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
