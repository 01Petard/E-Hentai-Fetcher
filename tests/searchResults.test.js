import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createSearchResultsLoader, loadSearchPage} from '../src/lib/searchResults.js';
import {buildTagSearchIndex} from '../src/lib/tagSearchIndex.js';

const url = 'https://e-hentai.org/?f_search=test';
const parsed = () => ({hasTable: true, items: [{title: 'Gallery', published: '2026-10-01', tagGroups: []}], pages: {}, total: 1});
function setup(options = {}) {
  const values = new Map();
  const storage = options.storage || {getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, value)};
  const calls = [];
  const loader = createSearchResultsLoader({storage, scope: options.scope || (() => ''), now: options.now || (() => 0), fetchPage: async target => {
    calls.push(target);
    return options.fetchPage ? options.fetchPage(target) : parsed();
  }});
  return {loader, calls, storage};
}

function cursorSearch(count, approximate = false) {
  const ids = Array.from({length: count}, (_, index) => count - index + 2);
  const target = (direction, id) => `${url}&${direction}=${id}`;
  const {loader, calls} = setup({fetchPage: address => {
    const params = new URL(address).searchParams;
    const low = params.get('next');
    const high = params.get('prev');
    const matches = ids.filter(id => (low === null || id < Number(low)) && (high === null || id > Number(high)));
    const items = high === null ? matches.slice(0, 25) : matches.slice(-25);
    const prev = items[0] < ids[0];
    const next = items.at(-1) > ids.at(-1);
    return {hasTable: true, total: count, approximate, items: items.map(id => ({id, url: `https://e-hentai.org/g/${id}/aaaaaaaaaa/`})),
      pages: {first: prev ? url : '', prev: prev ? target('prev', items[0]) : '', next: next ? target('next', items.at(-1)) : '', last: next ? target('prev', 1) : ''}};
  }});
  return {calls, ids, load: (address, size, direction = 'next', options) =>
    loadSearchPage(loader, address, {size, direction, isCurrent: () => true, ...options})};
}

test('logical pages fetch up to four ordered source pages and keep both cursor boundaries', async () => {
  for (const size of [25, 50, 100]) {
    const {load, calls, ids} = cursorSearch(137);
    const first = await load(url, size);
    assert.equal(calls.length, size / 25);
    assert.deepEqual(first.items.map(item => item.id), ids.slice(0, size));
    const second = await load(first.pages.next, size);
    assert.deepEqual(second.items.map(item => item.id), ids.slice(size, size * 2));
    const previous = await load(second.pages.prev, size, 'prev');
    assert.deepEqual(previous.items.map(item => item.id), ids.slice(0, size));
    assert.equal(previous.pages.prev, '');
    assert.equal(previous.pages.next, first.pages.next);
  }
});

test('direct last and forward last keep the same partial page and previous boundary for exact totals', async () => {
  const {load, ids} = cursorSearch(103);
  const first = await load(url, 50);
  const second = await load(first.pages.next, 50);
  const forwardLast = await load(second.pages.next, 50);
  const directLast = await load(first.pages.last, 50, 'last');
  assert.deepEqual(forwardLast.items.map(item => item.id), ids.slice(100));
  assert.deepEqual(directLast.items, forwardLast.items);
  assert.equal(directLast.pages.next, '');
  const previous = await load(directLast.pages.prev, 50, 'prev');
  assert.deepEqual(previous.items, second.items);
});

test('an estimated total does not truncate the last group and repeated cursors terminate', async () => {
  const {load} = cursorSearch(103, true);
  const first = await load(url, 50);
  assert.equal((await load(first.pages.last, 50, 'last')).items.length, 50);
  const {loader, calls} = setup({fetchPage: () => ({...parsed(), pages: {next: url}})});
  const batch = await loadSearchPage(loader, url, {size: 100, isCurrent: () => true});
  assert.equal(batch.pages.next, '');
  assert.equal(calls.length, 1);
});

test('repeat searches, cursor pages and return navigation reuse cached results', async () => {
  const {loader, calls, storage} = setup();
  await loader.load(url);
  await loader.load(`${url}&next=100`);
  assert.equal((await loader.load(url)).fromCache, true);
  assert.equal(calls.length, 2);
  const returnedDocument = setup({storage});
  assert.equal((await returnedDocument.loader.load(`${url}&next=100`)).fromCache, true);
  assert.equal(returnedDocument.calls.length, 0);
});

test('same pending searches share one request and failures are retryable', async () => {
  let resolve;
  const pending = new Promise(ok => {resolve = ok;});
  const {loader, calls} = setup({fetchPage: () => pending});
  const first = loader.load(url);
  const second = loader.load(url);
  assert.equal(calls.length, 1);
  resolve(parsed());
  assert.deepEqual(await first, await second);
  let fail = true;
  const retry = setup({fetchPage: () => {if (fail) throw new Error('offline'); return parsed();}});
  await assert.rejects(retry.loader.load(url), /offline/);
  fail = false;
  await retry.loader.load(url);
  assert.equal(retry.calls.length, 2);
});

test('expiry and explicit reload fetch fresh data without mixing source sites', async () => {
  let clock = 0;
  const {loader, calls} = setup({now: () => clock});
  await loader.load(url);
  await loader.load(url, {force: true});
  clock = 2 * 60 * 1000;
  await loader.load(url);
  await loader.load(url.replace('e-hentai.org', 'exhentai.org'));
  assert.equal(calls.length, 4);
});

test('Cookie changes invalidate persisted pages and prevent old requests from populating new caches', async () => {
  let scope = 'a';
  let resolve;
  const pending = new Promise(ok => {resolve = ok;});
  const first = setup({scope: () => scope, fetchPage: () => pending});
  const request = first.loader.load(url);
  scope = 'b';
  resolve(parsed());
  await request;
  const next = setup({storage: first.storage, scope: () => scope});
  await next.loader.load(url);
  assert.equal(next.calls.length, 1);
  scope = 'c';
  await next.loader.load(url);
  assert.equal(next.calls.length, 2);
});

test('view mutations are isolated and enriched dates survive return navigation', async () => {
  const {loader, storage} = setup();
  const first = await loader.load(url);
  first.result.items[0].title = 'Local mutation';
  assert.equal((await loader.load(url)).result.items[0].title, 'Gallery');
  const enriched = (await loader.load(url)).result;
  enriched.items[0].published = '2026-10-01 12:00:00';
  enriched.postedEnriched = true;
  loader.update(url, enriched);
  const next = setup({storage});
  const cached = await next.loader.load(url);
  assert.equal(cached.result.items[0].published, '2026-10-01 12:00:00');
  assert.equal(cached.result.postedEnriched, true);
});

test('disabled storage does not prevent cache hits or normal searching', async () => {
  const {loader, calls} = setup({storage: {getItem() {throw new Error('blocked');}, setItem() {throw new Error('full');}}});
  await loader.load(url);
  await loader.load(url);
  assert.equal(calls.length, 1);
});

test('empty search results survive persisted cache restoration without a result table', async () => {
  const empty = {hasTable: false, noResults: true, items: [], pages: {}, total: 0, approximate: false};
  const first = setup({fetchPage: () => empty});
  assert.deepEqual((await first.loader.load(url)).result, empty);
  const restored = setup({storage: first.storage});
  assert.deepEqual((await restored.loader.load(url)).result, empty);
  assert.equal(restored.calls.length, 0);
});

test('translation indexing yields before processing and between batches, retaining lookup semantics', async () => {
  const translations = Object.fromEntries(Array.from({length: 450}, (_, i) => [`F:TAG${i}`, `中文${i}`]));
  let processed = 0;
  const pauses = [];
  const index = await buildTagSearchIndex(translations, {plainText: value => {processed++; return value;}, yieldControl: async () => {pauses.push(processed);}});
  assert.equal(pauses[0], 0);
  assert.ok(pauses.length >= 3);
  assert.equal(index.length, 450);
  assert.deepEqual(index[0], {key: 'F:TAG0', keyLower: 'f:tag0', name: '中文0', nameLower: '中文0'});
});

test('superseded or disposed tag indexing stops without replacing the current index', async () => {
  let current = true;
  let processed = 0;
  let pauses = 0;
  const translations = Object.fromEntries(Array.from({length: 450}, (_, i) => [`tag${i}`, `name${i}`]));
  const index = await buildTagSearchIndex(translations, {plainText: value => {processed++; return value;}, isCurrent: () => current, yieldControl: async () => {if (++pauses === 2) current = false;}});
  assert.equal(index, null);
  assert.ok(processed > 0 && processed < 450);
});
