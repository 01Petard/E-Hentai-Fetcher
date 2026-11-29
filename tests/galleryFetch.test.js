// [INPUT]: 用本地 HTTP 服务和合成的源站 HTTPS 响应调用搜索代理。
// [OUTPUT]: 验证连接复用、响应字段与会话诊断错误码。
// [POS]: 搜索代理的接口回归测试。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createServer} from 'node:http';
import https from 'node:https';
import {syncBuiltinESMExports} from 'node:module';
import {PassThrough} from 'node:stream';
import {test} from 'node:test';
import {handleApiRequest} from '../server/api.js';
import ntfyVercelHandler from '../api/ntfy-notifications.js';

test('gallery fetch reuses a bounded proxy agent and adds timings without changing its JSON contract', async () => {
  const originalRequest = https.request;
  const originalProxy = process.env.HTTPS_PROXY;
  process.env.HTTPS_PROXY = 'http://127.0.0.1:12345';
  const agents = [];
  https.request = (url, options, callback) => {
    agents.push(options.agent);
    const request = new EventEmitter();
    request.end = () => {
      const response = new PassThrough();
      response.statusCode = 200;
      response.statusMessage = 'OK';
      response.headers = {'content-type': 'text/html; charset=utf-8'};
      callback(response);
      response.end(url.hostname === 'exhentai.org' ? '' : '<html>Gallery</html>');
    };
    return request;
  };
  syncBuiltinESMExports();
  const server = createServer((request, response) => handleApiRequest(request, response));
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    for (let i = 0; i < 2; i++) {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/fetch`, {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({url:'https://e-hentai.org/g/123/abc/', cookie:'test=1', userAgent:'Gallery-Test', extended:true}),
      });
      assert.equal(response.status, 200);
      assert.match(response.headers.get('server-timing'), /^upstream_headers;dur=\d+\.\d, upstream_body;dur=\d+\.\d$/);
      assert.deepEqual(await response.json(), {status:200, reason:'OK', headers:{'content-type':'text/html; charset=utf-8'}, body:'<html>Gallery</html>'});
    }
    assert.equal(agents[0], agents[1]);
    assert.equal(agents[0].keepAlive, true);
    assert.equal(agents[0].maxSockets, 8);
    const endpoint = `http://127.0.0.1:${server.address().port}/fetch`;
    const send = (url, {headers = {}, cookie} = {}) => fetch(endpoint, {
      method: 'POST', headers: {'Content-Type': 'application/json', ...headers},
      body: JSON.stringify({url, cookie, userAgent: 'Gallery-Test', extended: true}),
    });
    const rejected = await send('https://exhentai.org/', {cookie: 'test=1'});
    assert.equal(rejected.status, 400);
    assert.equal((await rejected.json()).code, 'EX_SESSION_REJECTED');
    const missing = await send('https://e-hentai.org/', {headers: {Cookie: 'eh_cookie=%'}});
    assert.equal(missing.status, 400);
    assert.equal((await missing.json()).code, 'COOKIE_REQUIRED');
  } finally {
    await new Promise(resolve => server.close(resolve));
    https.request = originalRequest;
    syncBuiltinESMExports();
    if (originalProxy === undefined) delete process.env.HTTPS_PROXY;
    else process.env.HTTPS_PROXY = originalProxy;
    agents[0]?.destroy();
  }
});

test('ntfy proxy validates origin and forwards a fixed summary without source credentials', async () => {
  const originalRequest = https.request;
  const outgoing = [];
  let upstreamStatus = 200;
  https.request = (url, options, callback) => {
    const request = new EventEmitter();
    request.end = body => {
      outgoing.push({url: url.href, headers: options.headers, body: JSON.parse(body)});
      const response = new PassThrough();
      response.statusCode = upstreamStatus;
      response.headers = {'content-type': 'application/json'};
      callback(response);
      response.end('{}');
    };
    return request;
  };
  syncBuiltinESMExports();
  const server = createServer(ntfyVercelHandler);
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const app = `http://127.0.0.1:${server.address().port}`;
    const send = (origin, token = 'Bearer tk_fixture', count = 2) => fetch(`${app}/api/ntfy-notifications`, {
      method: 'POST', headers: {'Content-Type': 'application/json', Origin: origin, Authorization: token, Cookie: 'eh_cookie=test'},
      body: JSON.stringify({topic: 'fixture', count, click: 'https://example.org/', message: 'ignored'}),
    });
    assert.equal((await send('https://example.org')).status, 403);
    assert.equal((await send(app, '')).status, 401);
    assert.equal(outgoing.length, 0);
    assert.deepEqual(await (await send(app)).json(), {sent: true});
    assert.equal(outgoing[0].url, 'https://ntfy.sh/');
    assert.equal(outgoing[0].headers.Authorization, 'Bearer tk_fixture');
    assert.equal(outgoing[0].headers.Cookie, undefined);
    assert.deepEqual(outgoing[0].body, {topic: 'fixture', title: 'Gallery Lens', message: '订阅发现 2 个新画廊。', click: `${app}/subscriptions`});
    assert.deepEqual(await (await send(app, undefined, 0)).json(), {sent: true});
    assert.deepEqual(outgoing[1].body, {topic: 'fixture', title: 'Gallery Lens', message: '订阅测试通知。', click: `${app}/subscriptions`});
    upstreamStatus = 429;
    assert.equal((await send(app)).status, 429);
  } finally {
    await new Promise(resolve => server.close(resolve));
    https.request = originalRequest;
    syncBuiltinESMExports();
  }
});
