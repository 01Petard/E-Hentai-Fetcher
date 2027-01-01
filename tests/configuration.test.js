// [INPUT]: 用内存存储验证系统配置。
// [OUTPUT]: 覆盖偏好默认值、旧配置兼容和导入导出。
// [POS]: 系统配置与教程状态的回归测试。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import test from 'node:test';
import assert from 'node:assert/strict';
import {initializeConfiguration, readConfiguration, writeConfiguration, normalizeConfiguration, normalizeSearchView, defaultPreferences, defaultSearchDisplay, preferencesKey} from '../src/lib/configuration.js';
import {paletteOptions} from '../src/lib/palettes.js';

function storage() {
  const data = new Map();
  return {getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key)};
}
function snapshot(store) { return readConfiguration(store, JSON.parse(store.getItem('gallery-lens.quick-links') || '[]'), structuredClone(defaultSearchDisplay)); }

test('new installation creates complete defaults and fills older preferences without resetting choices', () => {
  const store = storage();
  initializeConfiguration(store);
  assert.deepEqual(snapshot(store).preferences, defaultPreferences);
  const legacy = snapshot(store);
  delete legacy.preferences.quickLinkSmartSort;
  assert.equal(normalizeConfiguration(legacy).preferences.quickLinkSmartSort, false);
  assert.deepEqual(snapshot(store).gallery, {pageSize: 20, columns: 10, commentsCollapsed: false});
  store.setItem(preferencesKey, JSON.stringify({useEx: true, translateTags: false}));
  store.setItem('gallery-lens.gallery-page-size', '80');
  initializeConfiguration(store);
  assert.equal(snapshot(store).preferences.useEx, true);
  assert.equal(snapshot(store).preferences.translateTags, false);
  assert.equal(snapshot(store).preferences.privacyMode, false);
  assert.equal(snapshot(store).gallery.pageSize, 80);
});

test('complete configuration round trips across computers, excluding credentials, caches and progress', () => {
  const source = storage();
  initializeConfiguration(source);
  source.setItem(preferencesKey, JSON.stringify({...defaultPreferences, theme: 'dark', quickLinkSmartSort: true, searchPageSize: 100, searchAutoLoad: false, immersiveImageSnap: true, immersiveSaveProgress: true, useLowFidelityPreview: true, cookie: 'excluded'}));
  source.setItem('gallery-lens.gallery-page-size', '60');
  source.setItem('gallery-lens.gallery-columns', '4');
  source.setItem('gallery-lens.comments-collapsed', '1');
  source.setItem('gallery-lens.quick-links', JSON.stringify([{label: 'Second', url: 'https://exhentai.org/?f_search=test', sortOrder: 2}, {label: 'First', url: '/uploader/test', sortOrder: 1}]));
  const exported = snapshot(source);
  assert.equal(exported.preferences.quickLinkSmartSort, true);
  assert.equal(exported.preferences.searchPageSize, 100);
  assert.equal(exported.preferences.searchAutoLoad, false);
  assert.equal(JSON.stringify(exported).includes('cookie'), false);
  const target = storage();
  target.setItem('gallery-lens.immersive-progress:/g/1/a', 'keep progress');
  target.setItem('gallery-lens.cache-scope', 'keep cache');
  writeConfiguration(target, {...exported, cookie: 'ignore', cache: 'ignore', history: 'ignore'});
  assert.deepEqual(snapshot(target), exported);
  assert.equal(target.getItem('gallery-lens.immersive-progress:/g/1/a'), 'keep progress');
  assert.equal(target.getItem('gallery-lens.cache-scope'), 'keep cache');
  assert.equal(target.getItem('cookie'), null);
  assert.equal(exported.quickLinks[1].url, '/?f_search=test');
});

test('older search preferences get defaults and invalid pagination options fail validation', () => {
  const store = storage();
  initializeConfiguration(store);
  const old = snapshot(store);
  delete old.preferences.searchPageSize;
  delete old.preferences.searchAutoLoad;
  delete old.preferences.searchColumns;
  const restored = writeConfiguration(store, old);
  assert.equal(restored.preferences.searchPageSize, 25);
  assert.equal(restored.preferences.searchAutoLoad, true);
  assert.equal(restored.preferences.searchColumns, 5);
  assert.throws(() => normalizeConfiguration({...old, preferences: {...old.preferences, searchPageSize: 75}}));
  assert.throws(() => normalizeConfiguration({...old, preferences: {...old.preferences, searchColumns: 4}}));
  assert.throws(() => normalizeConfiguration({...old, preferences: {...old.preferences, searchAutoLoad: 'false'}}));
});

test('onboarding defaults to unseen for legacy files and survives configuration round trips', () => {
  const store = storage();
  initializeConfiguration(store);
  const config = snapshot(store);
  assert.equal(config.preferences.onboardingSeen, false);
  delete config.preferences.onboardingSeen;
  assert.equal(normalizeConfiguration(config).preferences.onboardingSeen, false);
  config.preferences.onboardingSeen = true;
  writeConfiguration(store, config);
  initializeConfiguration(store);
  assert.equal(snapshot(store).preferences.onboardingSeen, true);
  config.preferences.onboardingSeen = 'true';
  assert.throws(() => writeConfiguration(store, config));
  assert.equal(snapshot(store).preferences.onboardingSeen, true);
});

test('seamless catalog browsing defaults to enabled and a disabled preference survives import', () => {
  const store = storage();
  initializeConfiguration(store);
  const config = snapshot(store);
  assert.equal(config.preferences.gallerySeamlessBrowse, true);
  delete config.preferences.gallerySeamlessBrowse;
  assert.equal(normalizeConfiguration(config).preferences.gallerySeamlessBrowse, true);
  config.preferences.gallerySeamlessBrowse = false;
  writeConfiguration(store, config);
  initializeConfiguration(store);
  assert.equal(snapshot(store).preferences.gallerySeamlessBrowse, false);
  config.preferences.gallerySeamlessBrowse = 'false';
  assert.throws(() => writeConfiguration(store, config));
});

test('invalid files are rejected before any settings are written', () => {
  const store = storage();
  initializeConfiguration(store);
  const original = snapshot(store);
  for (const mutate of [c => c.version = 99, c => c.gallery.pageSize = 21, c => c.gallery.columns = 0, c => c.preferences.privacyMode = 'true', c => c.preferences.loadingStyle = 'unknown', c => c.preferences.theme = 'unknown', c => c.quickLinks = [{label: 'Bad', url: 'https://evil.example/'}], c => c.search.filters.f_sh = 'false']) {
    const config = structuredClone(original);
    mutate(config);
    assert.throws(() => writeConfiguration(store, config));
    assert.deepEqual(snapshot(store), original);
  }
  assert.throws(() => normalizeConfiguration(null));
});

test('legacy extended view migrates to waterfall and new display modes round trip', () => {
  const store = storage();
  initializeConfiguration(store);
  const config = snapshot(store);
  assert.equal(normalizeSearchView('extended'), 'waterfall');
  for (const view of ['thumbnail', 'waterfall', 'expanded', 'minimal']) {
    config.search.view = view;
    const written = writeConfiguration(store, config);
    assert.equal(written.search.view, view);
    assert.equal(JSON.parse(store.getItem('gallery-lens.search-display')).view, view);
  }
  config.search.view = 'extended';
  const migrated = writeConfiguration(store, config);
  assert.equal(migrated.search.view, 'waterfall');
  assert.equal(JSON.parse(store.getItem('gallery-lens.search-display')).view, 'waterfall');
  assert.throws(() => normalizeConfiguration({...config, search: {...config.search, view: 'unknown'}}));
});

test('configuration files exported before themes remain importable with the system default', () => {
  const store = storage();
  initializeConfiguration(store);
  const old = snapshot(store);
  delete old.preferences.theme;
  old.preferences.useEx = true;
  writeConfiguration(store, old);
  assert.equal(snapshot(store).preferences.theme, 'system');
  assert.equal(snapshot(store).preferences.useEx, true);
});

test('storage failure rolls back settings rather than leaving a partially restored configuration', () => {
  const store = storage();
  initializeConfiguration(store);
  const original = snapshot(store);
  const config = structuredClone(original);
  config.preferences.useEx = true;
  const set = store.setItem;
  let fail = true;
  store.setItem = (key, value) => {
    if (key === 'gallery-lens.gallery-columns' && fail) { fail = false; throw new Error('storage full'); }
    set(key, value);
  };
  assert.throws(() => writeConfiguration(store, config), /storage full/);
  assert.deepEqual(snapshot(store), original);
});

test('every palette round trips with light, dark, immersive and system appearance', () => {
  for (const palette of paletteOptions.map(option => option.value)) {
    for (const theme of ['light', 'dark', 'immersive', 'system']) {
      const source = storage();
      initializeConfiguration(source);
      source.setItem(preferencesKey, JSON.stringify({...defaultPreferences, palette, theme, ambientStrength: 40, useEx: true}));
      const exported = JSON.parse(JSON.stringify(snapshot(source)));
      assert.equal(exported.preferences.palette, palette);
      assert.equal(exported.preferences.ambientStrength, 40);
      const target = storage();
      writeConfiguration(target, exported);
      assert.deepEqual(snapshot(target), exported);
    }
  }
});

test('older configuration files restore the graphite default without resetting other preferences', () => {
  const store = storage();
  initializeConfiguration(store);
  const old = snapshot(store);
  delete old.preferences.palette;
  old.preferences.theme = 'dark';
  old.preferences.useEx = true;
  const restored = writeConfiguration(store, old);
  assert.equal(restored.preferences.palette, 'graphite');
  assert.equal(restored.preferences.ambientStrength, defaultPreferences.ambientStrength);
  assert.equal(restored.preferences.theme, 'dark');
  assert.equal(restored.preferences.useEx, true);
});

test('invalid palettes reject the import without changing stored settings', () => {
  const store = storage();
  initializeConfiguration(store);
  const original = snapshot(store);
  for (const palette of ['unknown', null, true, {}]) {
    const invalid = structuredClone(original);
    invalid.preferences.palette = palette;
    assert.throws(() => writeConfiguration(store, invalid));
    assert.deepEqual(snapshot(store), original);
  }
});

test('site mode migrates legacy EX preference and round trips fusion mode', () => {
  const store = storage();
  store.setItem(preferencesKey, JSON.stringify({useEx: true}));
  initializeConfiguration(store);
  assert.equal(snapshot(store).preferences.siteMode, 'ex');
  assert.equal(snapshot(store).preferences.useEx, true);

  const config = snapshot(store);
  config.preferences.siteMode = 'fusion';
  writeConfiguration(store, config);
  initializeConfiguration(store);
  assert.equal(snapshot(store).preferences.siteMode, 'fusion');
  assert.equal(snapshot(store).preferences.useEx, false);

  const invalid = structuredClone(config);
  invalid.preferences.siteMode = 'unknown';
  assert.throws(() => writeConfiguration(store, invalid));
  assert.equal(snapshot(store).preferences.siteMode, 'fusion');
});
