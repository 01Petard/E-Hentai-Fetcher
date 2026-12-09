// [INPUT]: 使用合成查询链接、分页响应与 ntfy HTTP 响应。
// [OUTPUT]: 验证订阅基准、封面补齐、去重、清理、暂停和通知请求。
// [POS]: 本机订阅数据层回归测试。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {addSubscriptions, applySubscriptionScans, readSubscriptionInbox, removeSubscriptionEntries, scanSubscription, subscriptionUrl} from '../src/lib/subscriptionInbox.js';
import {publishNtfy, validateNtfySettings} from '../src/lib/ntfyNotifications.js';

const first = 'https://e-hentai.org/?f_search=fixture';
const second = 'https://exhentai.org/uploader/fixture';
const empty = () => readSubscriptionInbox({getItem: () => null});
const gallery = (id, host = 'e-hentai.org') => ({id: `/g/${id}/abc/`, url: `https://${host}/g/${id}/abc/`, title: `Fixture ${id}`});
const batch = (...galleries) => ({galleries, limited: false});

test('only source result URLs are accepted and pagination does not create duplicate subscriptions', () => {
  const inbox = addSubscriptions(empty(), [first, `${first}&next=21`, `${second}/`, 'https://e-hentai.org/tag/fixture']);
  assert.deepEqual(inbox.subscriptions.map(item => item.url), [first, second, 'https://e-hentai.org/tag/fixture']);
  assert.equal(subscriptionUrl(`${first}&f_cats=5`), 'https://e-hentai.org/?f_cats=5&f_search=fixture');
  for (const url of ['https://example.com/?f_search=fixture', 'https://e-hentai.org/g/12/abc/', 'https://user@e-hentai.org/', 'http://e-hentai.org/']) {
    assert.throws(() => addSubscriptions(inbox, [url]), /链接无效/);
  }
});

test('scans follow matching result pages and report the bounded window', async () => {
  const page2 = `${first}&next=20`;
  const page3 = `${first}&next=30`;
  const calls = [];
  const scanned = await scanSubscription(first, async url => {
    calls.push(url);
    return url === first
      ? {items: [{...gallery(1), published: '2026-12-03 09:45'}], pages: {next: page2}}
      : {items: [gallery(1), {...gallery(2), published: '2026-12-05 07:30'}], pages: {next: page3}};
  }, 2);
  assert.deepEqual(calls, [first, page2]);
  assert.deepEqual(scanned.galleries, [gallery(1), gallery(2)]);
  assert.equal(scanned.limited, true);
  assert.equal(scanned.latestPublished, '2026-12-05 07:30');
  const seeded = applySubscriptionScans(addSubscriptions(empty(), [first]), new Map([[first, scanned]]), 10);
  assert.equal(seeded.added, 0);
  assert.equal(seeded.inbox.subscriptions[0].latestPublished, scanned.latestPublished);
  await assert.rejects(scanSubscription(first, async () => ({items: [], pages: {next: `${second}?next=1`}})), /改变了订阅条件/);
  await assert.rejects(scanSubscription(first, async () => ({items: [], pages: {next: first}})), /重复/);
});

test('first scans set baselines and subsequent scans merge results across subscriptions', () => {
  const initial = addSubscriptions(empty(), [first, second]);
  const seeded = applySubscriptionScans(initial, new Map([[first, batch(gallery(1))], [second, batch(gallery(2))]]), 10);
  assert.equal(seeded.added, 0);
  const result = applySubscriptionScans(seeded.inbox, new Map([[first, batch(gallery(3), gallery(1))], [second, batch(gallery(3, 'exhentai.org'), gallery(2))]]), 20);
  assert.equal(result.added, 1);
  assert.deepEqual(result.inbox.entries[0].sources, [first, second]);
  const entry = result.inbox.entries[0];
  entry.read = true;
  entry.later = true;
  const repeated = applySubscriptionScans(result.inbox, new Map([[first, batch(gallery(1), gallery(3))]]), 30);
  assert.equal(repeated.added, 0);
  assert.equal(repeated.inbox.entries[0].read, true);
  assert.equal(repeated.inbox.entries[0].later, true);
  assert.equal(repeated.inbox.subscriptions[1].checkedAt, 20);
  const paused = {...repeated.inbox, subscriptions: [{...repeated.inbox.subscriptions[0], paused: true}, repeated.inbox.subscriptions[1]]};
  const skipped = applySubscriptionScans(paused, new Map([[first, batch(gallery(4))]]), 40);
  assert.equal(skipped.added, 0);
  assert.equal(skipped.inbox.subscriptions[0].checkedAt, 30);
});

test('removed updates stay removed even when another subscription finds them for the first time', () => {
  const seeded = applySubscriptionScans(addSubscriptions(empty(), [first, second]), new Map([[first, batch()], [second, batch()]]), 10);
  const found = applySubscriptionScans(seeded.inbox, new Map([[first, batch(gallery(3), gallery(4))]]), 20).inbox;
  const oneRemoved = removeSubscriptionEntries(found, gallery(3).id);
  assert.deepEqual(oneRemoved.entries.map(item => item.id), [gallery(4).id]);
  const cleared = removeSubscriptionEntries(oneRemoved);
  assert.deepEqual(cleared.entries, []);
  assert.deepEqual(cleared.subscriptions, found.subscriptions);
  const refreshed = applySubscriptionScans(cleared, new Map([[second, batch(gallery(3), gallery(4), gallery(5))]]), 30);
  assert.equal(refreshed.added, 1);
  assert.deepEqual(refreshed.inbox.entries.map(item => item.id), [gallery(5).id]);
});

test('ntfy receives one summary without gallery content and distinguishes auth and rate limits', async () => {
  const settings = {topic: 'fixture-topic', token: 'tk_synthetic_test', enabled: true};
  const click = 'https://gallery.example/subscriptions';
  await publishNtfy(settings, {count: 3, click}, async (url, options) => {
    assert.equal(url, '/api/ntfy-notifications');
    assert.equal(options.headers.Authorization, 'Bearer tk_synthetic_test');
    assert.deepEqual(JSON.parse(options.body), {topic: settings.topic, count: 3});
    return {ok: true};
  });
  await publishNtfy({...settings, token: ''}, {count: 3, click}, async (url, options) => {
    assert.equal(url, 'https://ntfy.sh/');
    assert.equal(options.headers.Authorization, undefined);
    assert.equal(options.credentials, 'omit');
    assert.deepEqual(JSON.parse(options.body), {topic: settings.topic, title: 'Gallery Lens', message: '订阅发现 3 个新画廊', click});
    return {ok: true};
  });
  await assert.rejects(publishNtfy(settings, {count: 0, click}, async () => ({status: 403})), /拒绝发送/);
  await assert.rejects(publishNtfy(settings, {count: 0, click}, async () => ({status: 429})), /限流/);
  assert.throws(() => validateNtfySettings({...settings, topic: '../another'}), /主题须为/);
});


test('扫描顺序与既有基准不影响更新的多订阅来源', () => {
  const seeded = applySubscriptionScans(addSubscriptions(empty(), [first, second]), new Map([[first, batch(gallery(3))], [second, batch()]]), 10).inbox;
  const result = applySubscriptionScans(seeded, new Map([[first, batch(gallery(3))], [second, batch(gallery(3))]]), 20);
  assert.equal(result.added, 1);
  assert.deepEqual(new Set(result.inbox.entries[0].sources), new Set([first, second]));
});

test('扫描保留标签和封面摘要，旧更新在再次命中时补齐封面', async () => {
  const image = 'https://ehgt.org/cover/8.jpg';
  const result = await scanSubscription(first, async () => ({
    items: [{...gallery(8), image, category: 'Manga', pages: '6 pages', tagGroups: [{values: [{original: 'landscape'}]}]}],
    pages: {next: null},
  }));
  assert.deepEqual(result.galleries[0].tags, ['landscape']);
  assert.equal(result.galleries[0].image, image);
  assert.equal(result.galleries[0].category, 'Manga');
  assert.equal(result.galleries[0].pages, '6 pages');
  const seeded = applySubscriptionScans(addSubscriptions(empty(), [first]), new Map([[first, batch()]]), 10).inbox;
  const scans = new Map([[first, result]]);
  assert.equal(applySubscriptionScans(seeded, scans, 20).inbox.entries[0].image, image);
  const old = applySubscriptionScans(seeded, new Map([[first, batch(gallery(8))]]), 20).inbox;
  old.entries[0].read = true;
  const refreshed = applySubscriptionScans(old, scans, 30);
  assert.equal(refreshed.added, 0);
  assert.equal(refreshed.inbox.entries[0].receivedAt, 20);
  assert.equal(refreshed.inbox.entries[0].read, true);
  assert.equal(refreshed.inbox.entries[0].image, image);
  assert.equal(applySubscriptionScans(refreshed.inbox, new Map([[first, batch(gallery(8))]]), 40).inbox.entries[0].image, image);
});
