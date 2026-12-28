// [INPUT]: 用内存加载器模拟 EH/EX 搜索页。
// [OUTPUT]: 验证融合游标的编解码、EH 优先去重与双源分页推进。
// [POS]: 融合模式搜索聚合的回归测试。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  createFusionCursor, decodeFusionCursor, firstSearchTarget, fusionBaseUrl,
  galleryId, isFusionCursor, loadFusionPage, mergeFusionItems, normalizeSiteMode,
} from '../src/lib/fusionSearch.js';

const eh = 'https://e-hentai.org/?f_search=test';
const ex = 'https://exhentai.org/?f_search=test';
const item = (gid, host = 'e-hentai.org') => ({title: `G${gid}`, url: `https://${host}/g/${gid}/abcdef0123/`, tagGroups: []});
const page = (items, pages, total = items.length) => ({hasTable: true, items, pages, total, approximate: false});

function loaderFor(pages) {
  const calls = [];
  return {
    calls,
    async load(url) {
      calls.push(url);
      const result = pages[url];
      if (!result) throw new Error(`Unexpected search page: ${url}`);
      return {result: structuredClone(result), fromCache: false};
    },
    update() {},
  };
}

test('fusion cursor encodes both origins and validates hosts', () => {
  const cursor = createFusionCursor(eh);
  assert.equal(isFusionCursor(cursor), true);
  assert.equal(isFusionCursor(eh), false);
  assert.deepEqual(decodeFusionCursor(cursor), {eh, ex, ehDone: false, exDone: false});
  assert.equal(fusionBaseUrl(cursor), eh);
  assert.equal(fusionBaseUrl(ex), ex);
  assert.equal(decodeFusionCursor(`${cursor}tampered`), null);
  assert.equal(createFusionCursor('https://evil.example/'), '');
  const advanced = decodeFusionCursor(`${firstSearchTarget(cursor)}`);
  assert.equal(advanced.eh, eh);
  assert.equal(advanced.ex, ex);
  assert.equal(normalizeSiteMode('fusion'), 'fusion');
  assert.equal(normalizeSiteMode(undefined, true), 'ex');
  assert.equal(normalizeSiteMode('unknown'), 'eh');
});

test('merge keeps EH version first and marks only EX-exclusive galleries with exclusive flag', () => {
  const {items, seen} = mergeFusionItems(
    [item(10), item(9), item(8, 'exhentai.org')],
    [item(10, 'exhentai.org'), item(91, 'exhentai.org'), item(9, 'exhentai.org'), item(92, 'exhentai.org')],
    [item(99).url],
  );
  assert.deepEqual(items.map(entry => [galleryId(entry.url), Boolean(entry.exclusive)]),
    [[10, false], [9, false], [8, false], [91, true], [92, true]]);
  assert.deepEqual(seen.sort((a, b) => a - b), [8, 9, 10, 91, 92, 99]);
});

test('fusion pagination advances both sources and skips exhausted EH side', async () => {
  const eh1 = `${eh}&next=8`;
  const ehLast = `${eh}&prev=1`;
  const ex1 = `${ex}&next=91`;
  const ex2 = `${ex}&next=92`;
  const ex3 = `${ex}&next=95`;
  const exLast = `${ex}&prev=1`;
  const loader = loaderFor({
    [eh]: page([item(10), item(9), item(8)], {first: '', prev: '', next: eh1, last: ehLast}, 6),
    [eh1]: page([item(7), item(6), item(5)], {first: eh, prev: eh, next: '', last: ''}, 6),
    [ex]: page([item(10, 'exhentai.org'), item(9, 'exhentai.org'), item(91, 'exhentai.org')],
      {first: '', prev: '', next: ex1, last: exLast}, 12),
    [ex1]: page([item(8, 'exhentai.org'), item(7, 'exhentai.org'), item(92, 'exhentai.org')],
      {first: ex, prev: ex, next: ex2, last: exLast}, 12),
    [ex2]: page([item(6, 'exhentai.org'), item(93, 'exhentai.org'), item(94, 'exhentai.org')],
      {first: ex, prev: ex1, next: ex3, last: exLast}, 12),
    [ex3]: page([item(95, 'exhentai.org'), item(96, 'exhentai.org'), item(97, 'exhentai.org')],
      {first: ex, prev: ex2, next: '', last: ''}, 12),
  });
  const options = {loader, url: createFusionCursor(eh), size: 3, isCurrent: () => true};

  const first = await loadFusionPage(options);
  assert.deepEqual(first.items.map(entry => [galleryId(entry.url), Boolean(entry.exclusive)]),
    [[10, false], [9, false], [8, false], [91, true]]);
  assert.equal(first.total, 12);
  assert.equal(first.pages.prev, '');
  assert.ok(first.pages.next);

  const second = await loadFusionPage({...options, url: first.pages.next, seen: first.seen});
  assert.deepEqual(second.items.map(entry => [galleryId(entry.url), Boolean(entry.exclusive)]),
    [[7, false], [6, false], [5, false], [92, true]]);
  assert.ok(second.pages.next);
  assert.ok(second.pages.prev);
  assert.equal(decodeFusionCursor(second.pages.next).ehDone, true);

  const third = await loadFusionPage({...options, url: second.pages.next, seen: second.seen});
  assert.deepEqual(third.items.map(entry => [galleryId(entry.url), Boolean(entry.exclusive)]),
    [[93, true], [94, true]]);
  assert.equal(third.sources.length, 1);
  assert.ok(third.pages.next);

  const fourth = await loadFusionPage({...options, url: third.pages.next, seen: third.seen});
  assert.deepEqual(fourth.items.map(entry => [galleryId(entry.url), Boolean(entry.exclusive)]),
    [[95, true], [96, true], [97, true]]);
  assert.equal(fourth.pages.next, '');
  assert.equal(fourth.pages.last, '');
  assert.equal(fourth.sources.length, 1);

  const back = await loadFusionPage({...options, url: fourth.pages.prev, direction: 'prev'});
  assert.equal(decodeFusionCursor(fourth.pages.prev).ehDone, true);
  assert.deepEqual(back.items.map(entry => galleryId(entry.url)), [6, 93, 94]);
  assert.deepEqual(back.items.map(entry => Boolean(entry.exclusive)), [true, true, true]);
});

test('fusion pagination stops when current search is superseded', async () => {
  const loader = loaderFor({
    [eh]: page([item(10)], {first: '', prev: '', next: '', last: ''}, 1),
    [ex]: page([item(10, 'exhentai.org'), item(11, 'exhentai.org')], {first: '', prev: '', next: '', last: ''}, 2),
  });
  const result = await loadFusionPage({loader, url: createFusionCursor(eh), size: 25, isCurrent: () => false});
  assert.equal(result, null);
});

test('progressive fusion shows the first side before the other settles, then refines the merged page', async () => {
  const deferred = {};
  const loader = {
    load(url) {
      return new Promise((resolve, reject) => { deferred[url] = {resolve, reject}; });
    },
    update() {},
  };
  const events = [];
  const pending = loadFusionPage({
    loader, url: createFusionCursor(eh), size: 3, isCurrent: () => true,
    onProgress: batch => events.push({arrived: batch.arrived, titles: batch.items.map(entry => entry.title), pending: batch.pending}),
  });
  while (!deferred[eh] || !deferred[ex]) await new Promise(resolve => setTimeout(resolve, 1));
  deferred[eh].resolve({result: page([item(10), item(9)], {first: '', prev: '', next: '', last: ''}, 2), fromCache: false});
  while (!events.length) await new Promise(resolve => setTimeout(resolve, 1));
  assert.equal(events[0].arrived, 'eh');
  assert.deepEqual(events[0].titles, ['G10', 'G9']);
  assert.deepEqual(events[0].pending, ['ex']);
  deferred[ex].resolve({result: page([item(9, 'exhentai.org'), item(91, 'exhentai.org')], {first: '', prev: '', next: '', last: ''}, 3), fromCache: false});
  const final = await pending;
  assert.deepEqual(final.items.map(entry => [entry.title, Boolean(entry.exclusive)]),
    [['G10', false], ['G9', false], ['G91', true]]);
  assert.equal(events.length, 1);
});

test('a failing side falls back to the surviving side with single-site pagination', async () => {
  const ehNext = `${eh}&next=10`;
  const loader = loaderFor({
    [eh]: page([item(10)], {first: '', prev: '', next: ehNext, last: ''}, 5),
  });
  const progress = [];
  const final = await loadFusionPage({
    loader, url: createFusionCursor(eh), size: 1, isCurrent: () => true,
    onProgress: batch => progress.push(batch),
  });
  assert.deepEqual(final.items.map(entry => entry.title), ['G10']);
  assert.equal(final.failures.length, 1);
  assert.match(final.failures[0], /ExHentai/);
  assert.equal(final.fallback, true);
  assert.equal(final.fallbackSite, 'eh');
  assert.equal(final.fallbackFrom, 'ex');
  assert.equal(final.fallbackUrl, eh);
  assert.equal(final.pages.next, ehNext);
  assert.equal(isFusionCursor(final.pages.next), false);
  assert.equal(final.total, 5);
  assert.ok(progress.some(batch => batch.items.length === 1 && !batch.fallback));
});

test('fallback keeps EX pagination when EH fails', async () => {
  const exNext = `${ex}&next=91`;
  const loader = loaderFor({
    [ex]: page([item(91, 'exhentai.org')], {first: '', prev: '', next: exNext, last: ''}, 8),
  });
  const final = await loadFusionPage({loader, url: createFusionCursor(eh), size: 1, isCurrent: () => true});
  assert.deepEqual(final.items.map(entry => [entry.title, Boolean(entry.exclusive)]), [['G91', true]]);
  assert.equal(final.fallback, true);
  assert.equal(final.fallbackSite, 'ex');
  assert.equal(final.fallbackFrom, 'eh');
  assert.equal(final.fallbackUrl, ex);
  assert.equal(final.pages.next, exNext);
  assert.equal(isFusionCursor(final.pages.next), false);
});

test('a stalled side is aborted on timeout while the fast side still renders', async () => {
  let aborted = false;
  const loader = {
    load(url, {signal} = {}) {
      if (url === eh) return Promise.resolve({result: page([item(10)], {first: '', prev: '', next: '', last: ''}, 1), fromCache: false});
      return new Promise((_, reject) => {
        signal?.addEventListener('abort', () => { aborted = true; reject(new Error('aborted')); });
      });
    },
    update() {},
  };
  const final = await loadFusionPage({loader, url: createFusionCursor(eh), size: 3, isCurrent: () => true, timeout: 30});
  assert.equal(aborted, true);
  assert.deepEqual(final.items.map(entry => entry.title), ['G10']);
  assert.equal(final.failures.length, 1);
  assert.match(final.failures[0], /超时/);
  assert.equal(final.fallback, true);
  assert.equal(final.fallbackSite, 'eh');
  assert.equal(isFusionCursor(final.pages.next), false);
});
