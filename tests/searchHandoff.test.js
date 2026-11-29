// [INPUT]: 使用合成源站查询链接和一页搜索结果。
// [OUTPUT]: 验证 Bridger 转交后的关键词、扩展筛选和源站页。
// [POS]: Gallery Lens 搜索接收协议的回归测试。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {buildSearchUrl} from '../src/lib/search.js';
import {parseSearchHandoff} from '../src/lib/searchHandoff.js';
import {loadSearchPage} from '../src/lib/searchResults.js';

test('Bridger search restores punctuation, filters, origin and the cursor', () => {
  const source = 'https://exhentai.org/?f_search=other%3A%22ai+generated%24%22&f_cats=2&advsearch=1&f_sto=on&f_srdd=4&next=45&inline_set=dm_l#ignored';
  const handoff = parseSearchHandoff(source);
  assert.equal(handoff.searchText, 'other:"ai generated$"');
  assert.equal(handoff.hostname, 'exhentai.org');
  assert.equal(handoff.filters.advanced, true);
  assert.equal(handoff.filters.f_sto, true);
  assert.equal(handoff.filters.f_srdd, '4');
  assert.equal(handoff.pageIndex, null);
  assert.deepEqual(handoff.extras, [['f_cats', '2']]);
  assert.equal(new URL(handoff.url).searchParams.get('next'), '45');
  assert.equal(new URL(handoff.url).searchParams.has('inline_set'), false);
  assert.equal(new URL(handoff.url).hash, '');
  const edited = new URL(buildSearchUrl(handoff.searchText, handoff.filters, true, handoff.extras));
  assert.equal(edited.searchParams.get('f_search'), handoff.searchText);
  assert.equal(edited.searchParams.get('f_cats'), '2');
  assert.equal(edited.searchParams.has('next'), false);
});

test('Bridger accepts source listing paths and excludes unrelated destinations', () => {
  assert.equal(parseSearchHandoff('https://e-hentai.org/uploader/Example').pathname, '/uploader/Example');
  assert.equal(parseSearchHandoff('https://exhentai.org/tag/test/').hostname, 'exhentai.org');
  assert.equal(parseSearchHandoff('https://exhentai.org/?prev=15').direction, 'prev');
  for (const url of ['http://e-hentai.org/?f_search=example', 'https://evil.example/?f_search=example',
    'https://e-hentai.org:8443/?f_search=example', 'https://user@e-hentai.org/?f_search=example', 'https://e-hentai.org/g/2/abc/']) {
    assert.equal(parseSearchHandoff(url), null);
  }
});

test('transferred results return the full source page regardless of the local result size', async () => {
  const url = 'https://exhentai.org/?f_search=fixture&next=25';
  const next = 'https://exhentai.org/?f_search=fixture&next=50';
  const items = [{title: 'A'}, {title: 'B'}, {title: 'C'}];
  const calls = [];
  const loader = {load: async target => {
    calls.push(target);
    return {result: {items, pages: {next}}};
  }};
  for (const size of [2, 100]) {
    const result = await loadSearchPage(loader, url, {size, sourcePageOnly: true, isCurrent: () => true});
    assert.deepEqual(result.items, items);
    assert.equal(result.pages.next, next);
  }
  assert.deepEqual(calls, [url, url]);
});
