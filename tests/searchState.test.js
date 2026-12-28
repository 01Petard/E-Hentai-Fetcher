// [INPUT]: 在隔离上下文运行首页搜索，并注入受控请求。
// [OUTPUT]: 验证搜索、续页、过期响应和错误状态。
// [POS]: 首页请求编排的回归测试。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {test} from 'node:test';
import {loadSearchPage} from '../src/lib/searchResults.js';
import {createFusionCursor, isFusionCursor, loadFusionPage, normalizeSiteMode, siteLabels} from '../src/lib/fusionSearch.js';

// Execute the search orchestration with controlled requests, without mounting unrelated UI.
const source = readFileSync(new URL('../src/App.vue', import.meta.url), 'utf8');
const search = source.slice(source.indexOf('async function runSearch('), source.indexOf('\nasync function onCacheScopeChange('));
const oldResult = {items: [{title: 'Previous gallery'}], pages: {}, total: 1};
function setup() {
  const requests = [];
  const state = {
    searchVersion: 0, disposed: false, preferences: {siteMode: 'eh', useEx: false, searchPageSize: 25}, searchHandoff: {value: null},
    visitedSearchPages: [], scrollIntentUntil: 0, loadSearchPage, loadFusionPage, reactive: page => page,
    normalizeSiteMode, isFusionCursor, createFusionCursor, siteLabels,
    sourceUrl: url => url, URL,
    searchLoader: {load: url => new Promise((resolve, reject) => requests.push({url, resolve, reject}))},
    enrichPostedTimes() {},
  };
  for (const [key, value] of Object.entries({result: oldResult, loading: false,
    error: '', rawResponse: '', searchErrorKind: '', requestUrl: '', fusionNotice: '',
    cookieConfigured: true, pageIndex: 0, firstPageIndex: 0,
    appendLoading: false, appendError: '', appended: false, pageDirection: 'next'})) {
    state[key] = {value};
  }
  return {state, requests, runSearch: runInNewContext(`${search}\nrunSearch`, state)};
}

test('a pending new search clears previous results immediately and stays clear on failure', async () => {
  const {state, requests, runSearch} = setup();
  const pending = runSearch('https://e-hentai.org/?f_search=new', 0);
  const cleared = state.result.value;
  const loading = state.loading.value;
  requests[0].reject(new Error('offline'));
  await pending;
  assert.equal(cleared, null);
  assert.equal(loading, true);
  assert.equal(state.result.value, null);
  assert.equal(state.error.value, 'offline');
  assert.equal(state.loading.value, false);
});

test('an older search response cannot replace the latest empty search result', async () => {
  const {state, requests, runSearch} = setup();
  const first = runSearch('https://e-hentai.org/?f_search=first', 0);
  const second = runSearch('https://e-hentai.org/?f_search=empty', 0);
  const empty = {items: [], pages: {}, total: 0};
  requests[1].resolve({result: empty});
  await second;
  requests[0].resolve({result: oldResult});
  await first;
  assert.equal(state.result.value.items.length, 0);
  assert.equal(state.result.value.total, 0);
  assert.equal(state.error.value, '');
  assert.equal(state.loading.value, false);
});

test('failed or stale append leaves existing cards intact and never joins a new search', async () => {
  const {state, requests, runSearch} = setup();
  const firstUrl = 'https://e-hentai.org/?f_search=first';
  const nextUrl = firstUrl + '&next=100';
  const first = runSearch(firstUrl, 0);
  const items = Array.from({length: 25}, () => ({title: 'First'}));
  requests[0].resolve({result: {items, pages: {next: nextUrl}, total: 26}});
  await first;
  const pending = runSearch(nextUrl, 1, {append: true});
  await runSearch(nextUrl, 1, {append: true});
  assert.equal(requests.length, 2);
  requests[1].reject(new Error('offline'));
  await pending;
  assert.equal(state.result.value.items[0].title, 'First');
  assert.equal(state.appendError.value, 'offline');
  assert.equal(state.result.value.pages.next, nextUrl);
  const retry = runSearch(nextUrl, 1, {append: true});
  const replacement = runSearch('https://e-hentai.org/?f_search=new', 0);
  requests[3].resolve({result: {items: [{title: 'New'}], pages: {}, total: 1}});
  await replacement;
  requests[2].resolve({result: {items: [{title: 'Stale'}], pages: {}, total: 26}});
  await retry;
  assert.equal(state.result.value.items[0].title, 'New');
  assert.equal(state.result.value.items.length, 1);
});

test('fusion mode merges EH and EX results through the search orchestration', async () => {
  const {state, requests, runSearch} = setup();
  state.preferences.siteMode = 'fusion';
  const pending = runSearch('https://e-hentai.org/?f_search=test', 0);
  assert.equal(requests.length, 2);
  const eh = requests.find(request => request.url.includes('e-hentai.org'));
  const ex = requests.find(request => request.url.includes('exhentai.org'));
  assert.ok(eh && ex);
  const ehItem = {url: 'https://e-hentai.org/g/10/aaa/', title: 'EH', image: '', published: '2026-01-01 00:00', pages: '10', tagGroups: []};
  const exItem = {url: 'https://exhentai.org/g/20/bbb/', title: 'EX', image: '', published: '2026-01-01 00:00', pages: '20', tagGroups: []};
  eh.resolve({result: {hasTable: true, items: [ehItem], pages: {first: '', prev: '', next: '', last: ''}, total: 1}});
  ex.resolve({result: {hasTable: true, items: [ehItem, exItem], pages: {first: '', prev: '', next: '', last: ''}, total: 2}});
  await pending;
  assert.equal(state.error.value, '');
  assert.deepEqual(state.result.value.items.map(item => [item.title, Boolean(item.exclusive)]), [['EH', false], ['EX', true]]);
  assert.equal(state.requestUrl.value.startsWith('fusion:v1:'), true);
});

test('fusion mode shows EH results while EX is still loading, then merges EX results', async () => {
  const {state, requests, runSearch} = setup();
  state.preferences.siteMode = 'fusion';
  const pending = runSearch('https://e-hentai.org/?f_search=test', 0);
  const eh = requests.find(request => request.url.includes('e-hentai.org'));
  const ex = requests.find(request => request.url.includes('exhentai.org'));
  const ehItem = {url: 'https://e-hentai.org/g/10/aaa/', title: 'EH', image: '', published: '2026-01-01 00:00', pages: '10', tagGroups: []};
  const exItem = {url: 'https://exhentai.org/g/20/bbb/', title: 'EX', image: '', published: '2026-01-01 00:00', pages: '20', tagGroups: []};
  eh.resolve({result: {hasTable: true, items: [ehItem], pages: {first: '', prev: '', next: '', last: ''}, total: 1}});
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(state.result.value.items.map(item => item.title), ['EH']);
  assert.equal(state.loading.value, true);
  ex.resolve({result: {hasTable: true, items: [ehItem, exItem], pages: {first: '', prev: '', next: '', last: ''}, total: 2}});
  await pending;
  assert.equal(state.loading.value, false);
  assert.deepEqual(state.result.value.items.map(item => [item.title, Boolean(item.exclusive)]), [['EH', false], ['EX', true]]);
});

test('fusion falls back to single-site mode when one side fails', async () => {
  const {state, requests, runSearch} = setup();
  state.preferences.siteMode = 'fusion';
  const pending = runSearch('https://e-hentai.org/?f_search=test', 0);
  const eh = requests.find(request => request.url.includes('e-hentai.org'));
  const ex = requests.find(request => request.url.includes('exhentai.org'));
  const ehItem = {url: 'https://e-hentai.org/g/10/aaa/', title: 'EH', image: '', published: '2026-01-01 00:00', pages: '10', tagGroups: []};
  eh.resolve({result: {hasTable: true, items: [ehItem], pages: {first: '', prev: '', next: '', last: ''}, total: 1}});
  ex.reject(new Error('503'));
  await pending;
  assert.deepEqual(state.result.value.items.map(item => item.title), ['EH']);
  assert.equal(state.error.value, '');
  assert.equal(state.loading.value, false);
  assert.equal(state.preferences.siteMode, 'fusion');
  assert.equal(state.requestUrl.value, 'https://e-hentai.org/?f_search=test');
  assert.match(state.fusionNotice.value, /ExHentai.*E-Hentai/);
});
