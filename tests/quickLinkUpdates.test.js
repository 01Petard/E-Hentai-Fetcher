// [INPUT]: 合成的双站画廊编号和发布时间。
// [OUTPUT]: 验证新增编号与计数、跨站去重与频率排序。
// [POS]: 快捷导航本机统计的回归测试。
// [PROTOCOL]: Update this header on change, then check AGENTS.md
import test from 'node:test';
import assert from 'node:assert/strict';
import {activityScore, updateActivity} from '../src/lib/quickLinkUpdates.js';

const gallery = (id, published, host = 'e-hentai.org') => ({url: `https://${host}/g/${id}/abc/`, published});
const today = '2026-12-31 12:00';
const old = '2026-06-01 12:00';

test('首次不报新增，融合按编号去重，重复检查累计至打开', () => {
  const baseline = updateActivity(null, [gallery(1, today)], false);
  assert.equal(baseline.count, 0);
  const items = [gallery(2, today), gallery(2, today, 'exhentai.org'), gallery(3, old), gallery(4, '')];
  const changed = updateActivity(baseline, items, false);
  assert.equal(changed.count, 1);
  const next = updateActivity(changed, [...items, gallery(5, today)], false);
  assert.equal(next.count, 2);
  assert.deepEqual(next.newIds, [2, 5]);
  const opened = updateActivity(next, items, true);
  assert.equal(opened.count, 0);
  assert.deepEqual(opened.newIds, []);
  assert.deepEqual(opened.dates, next.dates);
  assert.equal(updateActivity(opened, items, false).count, 0);
});

test('近期多次更新优先，历史发布随时间减权', () => {
  const score = (...dates) => activityScore(updateActivity(null, dates.map((date, i) => gallery(i + 1, date)), false), Date.parse('2027-01-01T00:00Z'));
  assert.ok(score(today, today) > score(today));
  assert.ok(score(today) > score(old, old, old));
  assert.ok(score(old) > score());
});
