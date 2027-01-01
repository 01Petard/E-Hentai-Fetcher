// [INPUT]: 搜索历史与本机存储样本。
// [OUTPUT]: 检查历史容量、查询条件、站点隔离和异常数据。
// [POS]: 首页搜索历史的回归测试。
// [PROTOCOL]: Update this header on change, then check AGENTS.md
import test from 'node:test';
import assert from 'node:assert/strict';
import {addSearchHistory, readSearchHistory} from '../src/lib/searchHistory.js';

test('同站相同条件置顶去重，融合搜索单独保存', () => {
  const first = 'https://e-hentai.org/?f_search=example&f_cats=2&f_srdd=4&advsearch=1';
  const reordered = 'https://e-hentai.org/?advsearch=1&f_srdd=4&f_search=example&f_cats=2';
  const history = addSearchHistory(addSearchHistory([],first,'eh'),first,'fusion');
  const next = addSearchHistory(history,reordered,'eh');
  assert.deepEqual(next.map(row => row.mode), ['eh','fusion']);
  assert.equal(new URL(next[0].url).searchParams.get('f_cats'),'2');
  assert.equal(new URL(next[0].url).searchParams.get('f_srdd'),'4');
});

test('历史只保留最近 30 条有效源站搜索', () => {
  let history = [];
  for (let i = 0; i < 35; i++) history = addSearchHistory(history,'https://exhentai.org/?f_search=' + i,'ex');
  assert.equal(history.length,30);
  assert.equal(history[0].url,'https://exhentai.org/?f_search=34');
  const invalid = [{url:'https://example.org/',mode:'eh'}, {url:'https://e-hentai.org/?next=2',mode:'eh'},null];
  assert.deepEqual(readSearchHistory({getItem:() => JSON.stringify([...invalid,...history])}),history);
  assert.deepEqual(readSearchHistory({getItem:() => '{'}),[]);
});
