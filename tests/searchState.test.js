// [INPUT]: 在隔离上下文运行首页搜索，并注入受控请求。
// [OUTPUT]: 验证搜索、续页、过期响应和错误状态。
// [POS]: 首页请求编排的回归测试。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {test} from 'node:test';
import {loadSearchPage} from '../src/lib/searchResults.js';

// Execute the search orchestration with controlled requests, without mounting unrelated UI.
const source = readFileSync(new URL('../src/App.vue', import.meta.url), 'utf8');
const search = source.slice(source.indexOf('async function runSearch('), source.indexOf('\nasync function onCacheScopeChange('));
const oldResult = {items: [{title: 'Previous gallery'}], pages: {}, total: 1};
function setup() {
  const requests = [];
  const state = {
    searchVersion: 0, disposed: false, preferences: {useEx: false, searchPageSize: 25}, searchHandoff: {value: null},
    visitedSearchPages: [], scrollIntentUntil: 0, loadSearchPage, reactive: page => page,
    sourceUrl: url => url, URL,
    searchLoader: {load: () => new Promise((resolve, reject) => requests.push({resolve, reject}))},
    enrichPostedTimes() {},
  };
  for (const [key, value] of Object.entries({result: oldResult, loading: false,
    error: '', rawResponse: '', searchErrorKind: '', requestUrl: '', cookieConfigured: true, pageIndex: 0, firstPageIndex: 0,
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
