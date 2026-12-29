// [INPUT]: 画廊分类位掩码模型、搜索地址构造与 Bridger 转交地址。
// [OUTPUT]: 验证分类掩码累加、全过滤重置、f_cats 编码和转交恢复。
// [POS]: E-Hentai 分类过滤的回归测试。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {allCategoryMask, galleryCategories, invertCategoryMask, normalizeCategoryMask, toggleCategoryMask} from '../src/lib/categoryFilter.js';
import {buildSearchUrl} from '../src/lib/search.js';
import {parseSearchHandoff} from '../src/lib/searchHandoff.js';

test('category masks cover all ten bits exactly once', () => {
  assert.equal(galleryCategories.length, 10);
  assert.equal(galleryCategories.reduce((sum, category) => sum + category.mask, 0), allCategoryMask);
  assert.equal(new Set(galleryCategories.map(category => category.mask)).size, 10);
  assert.deepEqual(galleryCategories.map(category => category.name), [
    'Doujinshi', 'Manga', 'Artist CG', 'Game CG', 'Western',
    'Non-H', 'Image Set', 'Cosplay', 'Asian Porn', 'Misc',
  ]);
});

test('toggling all categories resets the mask to zero', () => {
  let mask = 0;
  for (const category of galleryCategories) {
    mask = toggleCategoryMask(mask, category.mask);
    if (mask) assert.equal(mask, galleryCategories.slice(0, galleryCategories.indexOf(category) + 1)
      .reduce((sum, item) => sum | item.mask, 0));
  }
  assert.equal(mask, 0);
  assert.equal(toggleCategoryMask(1021, 2), 0);
  assert.equal(toggleCategoryMask(1022, 1), 0);
  assert.equal(toggleCategoryMask(6, 4), 2);
});

test('bitwise combination matches the documented example without carry', () => {
  let mask = 0;
  for (const bit of [512, 256, 1]) mask = toggleCategoryMask(mask, bit);
  assert.equal(mask, 769);
  assert.equal(mask, 512 | 256 | 1);
  assert.equal(toggleCategoryMask(mask, 256), 513);
  assert.equal(toggleCategoryMask(toggleCategoryMask(mask, 256), 256), 769);
});

test('inverting category masks swaps excluded and kept types', () => {
  assert.equal(invertCategoryMask(0), 0);
  assert.equal(invertCategoryMask(1023), 0);
  assert.equal(invertCategoryMask(3), 1020);
  assert.equal(invertCategoryMask(1020), 3);
  assert.equal(invertCategoryMask(invertCategoryMask(769)), 769);
});

test('invalid or saturated category masks normalize to no filter', () => {
  assert.equal(normalizeCategoryMask(0), 0);
  assert.equal(normalizeCategoryMask(1023), 0);
  assert.equal(normalizeCategoryMask(1024), 0);
  assert.equal(normalizeCategoryMask(-2), 0);
  assert.equal(normalizeCategoryMask('2.5'), 0);
  assert.equal(normalizeCategoryMask('2'), 2);
});

test('buildSearchUrl encodes excluded categories and deduplicates handoff extras', () => {
  assert.equal(new URL(buildSearchUrl('oni', {})).searchParams.has('f_cats'), false);
  assert.equal(new URL(buildSearchUrl('oni', {f_cats: 2})).searchParams.get('f_cats'), '2');
  assert.equal(new URL(buildSearchUrl('oni', {f_cats: 1023})).searchParams.has('f_cats'), false);
  assert.equal(new URL(buildSearchUrl('', {f_cats: 6})).searchParams.get('f_cats'), '6');
  assert.throws(() => buildSearchUrl('', {}), /请输入搜索内容/);
  const extras = [['f_cats', '2'], ['custom', '1']];
  const edited = new URL(buildSearchUrl('oni', {f_cats: 4}, false, extras));
  assert.equal(edited.searchParams.get('f_cats'), '4');
  assert.equal(edited.searchParams.get('custom'), '1');
  assert.equal(edited.searchParams.getAll('f_cats').length, 1);
  const kept = new URL(buildSearchUrl('oni', {}, false, extras));
  assert.equal(kept.searchParams.get('f_cats'), '2');
});

test('search handoff restores the category mask while keeping extras intact', () => {
  const handoff = parseSearchHandoff('https://exhentai.org/?f_search=oni&f_cats=2');
  assert.equal(handoff.categoryMask, 2);
  assert.deepEqual(handoff.extras, [['f_cats', '2']]);
  assert.equal(parseSearchHandoff('https://exhentai.org/?f_cats=1023').categoryMask, 0);
});
