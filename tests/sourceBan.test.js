import assert from 'node:assert/strict';
import {test} from 'node:test';
import {detectSourceBan} from '../src/lib/parseGallery.js';

const banHtml = 'This IP address has been temporarily banned due to an excessive request rate. '
  + 'This probably means you are using automated mirroring/investing software or share the IP address with someone who does. '
  + 'The ban expires in 23 hours and 13 minutes';

test('识别源站 IP 临时封禁页并提取剩余时长', () => {
  const message = detectSourceBan(banHtml);
  assert.match(message, /IP 被源站临时封禁/);
  assert.match(message, /剩余约 23 小时 13 分钟/);
  assert.match(message, /请暂停请求后再试/);
});

test('封禁页仅给出分钟时长时仍可识别', () => {
  assert.match(detectSourceBan('The ban expires in 13 minutes'), /剩余约 13 分钟/);
});

test('普通搜索页与含 banned 字样的标签不会误判为封禁', () => {
  assert.equal(detectSourceBan('<table class="itg glte"></table>'), null);
  assert.equal(detectSourceBan('<span class="gt">banned</span>'), null);
  assert.equal(detectSourceBan(''), null);
});
