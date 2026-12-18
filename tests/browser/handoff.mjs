// [INPUT]: 加载 Bridger 构建、Gallery Lens 构建和合成源站响应。
// [OUTPUT]: 验证点击扩展后恢复搜索、目录页和单图。
// [POS]: 两个仓库共用的浏览器转交验收流程。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {preview} from 'vite';

const {chromium} = await import(process.env.GALLERY_PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.GALLERY_PLAYWRIGHT_MODULE).href : 'playwright');
const extension = process.env.GALLERY_BRIDGER_DIST;
assert.ok(extension, '请指定 Bridger 构建后的 GALLERY_BRIDGER_DIST 绝对路径');
const server = await preview({preview: {host: '127.0.0.1', port: 0}});
const app = `http://127.0.0.1:${server.httpServer.address().port}`;
const profile = await mkdtemp(join(tmpdir(), 'gallery-lens-handoff-'));
const sourcePattern = /^https:\/\/(?:e-hentai|exhentai)\.org\//;
const query = 'other:"ai generated$"';
const requests = [];
let context;

function listing(target) {
  const cursor = Number(target.searchParams.get('next')) || 0;
  const links = ['next', 'prev', 'first'].flatMap(key => {
    if (!cursor && key !== 'next') return [];
    const destination = new URL(target);
    destination.searchParams.delete('next');
    if (key === 'next') destination.searchParams.set('next', String(cursor + 25));
    return `<a id="u${key}" href="${destination.href.replaceAll('&', '&amp;')}">${key}</a>`;
  });
  const rows = [1, 2, 3].map(index => `<tr><td></td><td><div class="gl3e"><div>45 pages</div></div><div class="gl4e"><a href="${target.origin}/g/${cursor + index}/abc/"><span class="glink">Fixture ${cursor + index}</span></a></div></td></tr>`);
  const searchText = target.searchParams.get('f_search') ??
    (target.pathname.startsWith('/tag/') ? query : target.pathname.startsWith('/uploader/') ? 'uploader:Fixture' : '');
  const searchField = `<input id="f_search" name="f_search" value="${searchText.replaceAll('&', '&amp;').replaceAll('"', '&quot;')}">`;
  return `${searchField}<div class="searchnav">${links.join('')}</div><table class="itg glte">${rows.join('')}</table>`;
}

function gallery(target) {
  const id = target.pathname.split('/')[2];
  const first = target.searchParams.get('p') === '1' ? 26 : 1;
  const last = first === 1 ? 25 : 45;
  const images = Array.from({length: last - first + 1}, (_, index) => `<a href="${target.origin}/s/abc/${id}-${first + index}"><div title="Page ${first + index}: fixture" style="width:80px;height:120px;background-image:url(https://ehgt.org/fixture.svg)"></div></a>`);
  return `<h1 id="gn">Fixture ${id}</h1><table id="gdd"></table><p class="gpc">Showing ${first} - ${last} of 45 images</p><div id="gdt">${images.join('')}</div>`;
}

try {
  context = await chromium.launchPersistentContext(profile, {
    ...(process.env.GALLERY_BROWSER_BIN ? {executablePath: process.env.GALLERY_BROWSER_BIN} : {channel: 'chromium'}),
    headless: true, ignoreDefaultArgs: ['--disable-extensions'], args: ['--enable-unsafe-extension-debugging'],
    viewport: {width: 1280, height: 800},
  });
  const session = await context.browser().newBrowserCDPSession();
  await session.send('Extensions.loadUnpacked', {path: extension});
  await session.detach();
  await context.route('**/*', route => {
    const address = new URL(route.request().url());
    if (sourcePattern.test(address.href)) return route.fulfill({contentType: 'text/html', body: '<!doctype html><title>Source fixture</title><main>Source fixture</main>'});
    if (address.hostname === 'e-gallery.bugstack.top') return route.fulfill({status: 302, headers: {location: app + address.pathname + address.search}});
    if (address.hostname === 'ehgt.org') return route.fulfill({contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="120"/>'});
    if (address.origin !== app) return route.abort();
    if (address.pathname === '/api/config') return route.fulfill({json: {configured: true}});
    if (address.pathname === '/api/tag-translations') return route.fulfill({json: {sha: 'fixture', translations: {}, details: {}}});
    if (address.pathname !== '/fetch') return route.continue();
    const target = new URL(route.request().postDataJSON().url);
    requests.push(target);
    const body = target.pathname.startsWith('/g/') ? gallery(target) : target.pathname.startsWith('/s/')
      ? '<div id="i1"><h1>Fixture image</h1></div><img id="img" src="https://ehgt.org/fixture.svg">' : listing(target);
    return route.fulfill({json: {status: 200, body}});
  });
  await context.addInitScript(origin => {
    if (location.origin === origin && !localStorage.getItem('gallery-lens.preferences')) {
      localStorage.setItem('gallery-lens.preferences', JSON.stringify({useEx: false, onboardingSeen: false, searchPageSize: 100, immersivePreload: false}));
    }
  }, app);

  const sourcePage = context.pages()[0] || await context.newPage();
  async function transfer(source, path) {
    await sourcePage.goto(source);
    const opened = context.waitForEvent('page');
    await sourcePage.getByRole('button', {name: '在 Gallery Lens 中打开'}).click();
    const lens = await opened;
    lens.setDefaultTimeout(6000);
    await lens.waitForURL(url => url.origin === app && url.pathname === path);
    assert.equal(sourcePage.url(), source);
    assert.equal(new URL(lens.url()).searchParams.get('url'), source);
    return lens;
  }

  const search = new URL('https://exhentai.org/');
  for (const [key, value] of Object.entries({f_search: query, f_cats: '2', advsearch: '1', f_sto: 'on', f_srdd: '4', next: '25'})) search.searchParams.set(key, value);
  const lens = await transfer(search.href, '/');
  await lens.getByRole('heading', {name: 'Fixture 26', exact: true}).waitFor();
  assert.equal(await lens.getByRole('combobox', {name: '搜索内容'}).inputValue(), query);
  await lens.getByRole('status').getByText('已从 ExHentai 打开搜索结果').waitFor();
  assert.equal(await lens.getByLabel('只显示有种子的图库').isChecked(), true);
  assert.equal(await lens.getByLabel('最低评分').locator('[aria-pressed=true]').textContent(), '4★');
  assert.equal(await lens.getByRole('dialog', {name: '上手教程'}).count(), 0);
  assert.equal(await lens.locator('.gallery-item').count(), 3);
  assert.equal(requests.length, 1);
  assert.deepEqual([...requests[0].searchParams], [...search.searchParams]);
  assert.equal(requests[0].hostname, search.hostname);
  await lens.getByRole('button', {name: '下一页', exact: true}).first().click();
  await lens.getByRole('heading', {name: 'Fixture 51', exact: true}).waitFor();
  assert.equal(requests.at(-1).searchParams.get('next'), '50');
  await lens.getByRole('link', {name: 'Fixture 51', exact: true}).click();
  await lens.getByRole('heading', {name: 'Fixture 51', exact: true}).waitFor();
  assert.equal(requests.at(-1).hostname, 'exhentai.org');
  await lens.goBack();
  await lens.locator('.gallery-item').filter({hasText: 'Fixture 51'}).waitFor();
  await lens.close();

  const details = await transfer('https://exhentai.org/g/72/abc/?p=1', '/gallery');
  await details.getByRole('heading', {name: 'Fixture 72', exact: true}).waitFor();
  await details.getByText('第 26 张到第 45 张 · 共 45 张', {exact: false}).waitFor();
  assert.equal(await details.getByRole('navigation', {name: '页面导航'}).getByText('返回源站').count(), 0);
  assert.equal(requests.at(-1).href, 'https://exhentai.org/g/72/abc/?p=1');
  await details.close();

  const image = await transfer('https://e-hentai.org/s/abc/72-26', '/image');
  await image.getByRole('heading', {name: 'Fixture image', exact: true}).waitFor();
  assert.equal(requests.at(-1).href, 'https://e-hentai.org/s/abc/72-26');
  await image.close();

  const tag = await transfer('https://e-hentai.org/tag/other:ai+generated', '/');
  await tag.getByRole('heading', {name: 'Fixture 1', exact: true}).waitFor();
  assert.equal(await tag.getByRole('combobox', {name: '搜索内容'}).inputValue(), query);
  assert.equal(requests.at(-1).href, 'https://e-hentai.org/tag/other:ai+generated');
  const message = tag.getByRole('status').getByText('已从 E-Hentai 打开搜索结果');
  await message.waitFor();
  assert.equal(await tag.locator('.filter-hint').getByText('已从 E-Hentai 打开搜索结果').count(), 0);
  await message.waitFor({state: 'hidden'});
  assert.equal(await tag.getByRole('combobox', {name: '搜索内容'}).inputValue(), query);
  await tag.close();

  const uploader = await transfer('https://e-hentai.org/uploader/Fixture', '/');
  await uploader.getByRole('heading', {name: 'Fixture 1', exact: true}).waitFor();
  assert.equal(requests.at(-1).href, 'https://e-hentai.org/uploader/Fixture');
  assert.equal(await uploader.getByRole('combobox', {name: '搜索内容'}).inputValue(), 'uploader:Fixture');
  await uploader.close();
  console.log('PASS installed Bridger to Gallery Lens: exact search and filters, cursor, browser back, original catalog page, image and uploader');
} finally {
  try { await context?.close(); }
  finally {
    await new Promise(resolve => server.httpServer.close(resolve));
    await rm(profile, {recursive: true, force: true});
  }
}
