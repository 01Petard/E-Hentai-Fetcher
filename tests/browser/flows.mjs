// [INPUT]: 加载 Vite 构建、Playwright 和合成的源站响应。
// [OUTPUT]: 验证三色通知、删除撤销、确认倒计时、草稿保护、预载选择及弹窗定位、封面自动退避重试、长标签列表、历史、快捷导航排序与新增角标、搜索后可见性、阅读方向、进度预览、统一导航、调试分页、原图预检与回退确认、种子下载下拉列表、目录续载、评论跳转、订阅边距、封面、查看状态和发布时间，以及配置、窄屏列数、筛选保留、搜索返回、书库与触屏阅读。
// [POS]: 桌面和手机的真实浏览器回归测试。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {preview} from 'vite';
import {defaultPreferences, defaultSearchDisplay} from '../../src/lib/configuration.js';

const {chromium} = await import(process.env.GALLERY_PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.GALLERY_PLAYWRIGHT_MODULE).href : 'playwright');
const server = await preview({preview: {host: '127.0.0.1', port: 0}});
const app = `http://127.0.0.1:${server.httpServer.address().port}`;
let browser;
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="120"><rect width="80" height="120" fill="teal"/></svg>';
const galleryUrl = (id, host = 'e-hentai.org') => `https://${host}/g/${id}/abc/`;
const results = (target, newResult) => {
  const ids = Array.from({length: 25}, (_, i) => (target.searchParams.has('next') ? 26 : 1) + i);
  if (newResult) ids.unshift(typeof newResult === 'number' ? newResult : 99);
  const nav = ['first', 'prev', 'next', 'last'].map(key => {
    const next = new URL(target);
    next.searchParams.delete('next');
    if (key === 'next' || key === 'last') next.searchParams.set('next', '25');
    return `<a id="u${key}" href="${next.href.replaceAll('&', '&amp;')}">${key}</a>`;
  });
  const rows = ids.map(id => {
    const published = id < 99 ? '2026-06-15 08:42' : '2026-12-01 16:20';
    const torrent = target.searchParams.get('f_search') === 'torrent fixture' && id === 1
      ? '<div class="gldown"><a href="/gallerytorrents.php?gid=1">Torrent</a></div>' : '';
    return `<tr><td><img src="https://ehgt.org/cover/${id}.svg"></td><td><div class="gl3e"><div id="posted_${id}">${published}</div><div>6 pages</div>${torrent}</div><div class="gl4e"><a href="${galleryUrl(id, target.hostname)}"><span class="glink">Fixture ${id}</span></a></div></td></tr>`;
  });
  return `<div class="searchtext"><p>Found 50 results</p></div><div class="searchnav">${(target.searchParams.has('next') ? nav.slice(0, 2) : nav.slice(2)).join('')}</div><table class="itg glte">${rows.join('')}</table>`;
};
const gallery = (target, total = 6) => {
  const id = target.pathname.split('/')[2];
  const start = Number(target.searchParams.get('p') || 0) * 20 + 1;
  const end = Math.min(total, start + 19);
  const pages = Array.from({length: end - start + 1}, (_, i) => `<a href="${target.origin}/s/abc/${id}-${start + i}"><div title="Page ${start + i}: test" style="width:80px;height:120px;background-image:url(https://ehgt.org/sprite.svg)"></div></a>`);
  const torrent = id === '801' ? '<div id="gd5"><a href="/gallerytorrents.php?gid=801">Torrent Download (1)</a></div>' : '';
  return `${torrent}<h1 id="gn">Fixture ${id}</h1><table id="gdd"></table><table id="taglist">${id === '812' ? ['female', 'male', 'character', 'parody', 'group'].map(name => `<tr><td class="tc">${name}:</td><td><div class="gt" id="td_${name}:sample"><a>sample</a></div></td></tr>`).join('') : ''}<tr><td class="tc">artist:</td><td><div class="gt" id="td_artist:fixture_artist"><a>fixture artist</a></div></td></tr><tr><td class="tc">other:</td><td><div class="gt" id="td_other:landscape"><a>landscape</a></div></td></tr></table><p class="gpc">Showing ${start} - ${end} of ${total} images</p><div id="gdt">${pages.join('')}</div>`;
};

async function fixture(options, {seen = true, configured = true} = {}) {
  const context = await browser.newContext(options);
  const state = {mode: 'success', newResult: false, pageFailures: new Set(), imageFailures: new Set(), requests: [], errors: []};
  state.pushes = [];
  state.pushStatus = 200;
  state.failedSearches = new Set();
  state.heldSearches = new Map();
  state.catalogFailures = new Set();
  state.catalogTotal = 6;
  state.heldImagePages = new Map();
  state.configured = configured;
  await context.addInitScript(({privacy, seen}) => {
    if (localStorage.getItem('gallery-lens.preferences')) return;
    localStorage.setItem('gallery-lens.preferences', JSON.stringify({privacyMode: privacy, immersiveSaveProgress: true, immersivePreload: false, onboardingSeen: seen}));
  }, {privacy: options?.hasTouch === true, seen});
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    const json = (body, status = 200) => route.fulfill({status, json: body});
    if (url.origin === app && url.pathname === '/api/ntfy-notifications') {
      state.pushes.push({body: route.request().postDataJSON(), authorization: route.request().headers().authorization});
      return json({sent: state.pushStatus === 200}, state.pushStatus);
    }
    if (url.origin === app) {
      if (url.pathname === '/api/config') return json({configured: state.configured});
      if (url.pathname === '/api/config/cookie') {
        state.configured = route.request().method() === 'PUT';
        return json({configured: state.configured});
      }
      if (url.pathname === '/api/tag-translations') return json({sha: 'synthetic', translations: {}, details: {}});
      if (url.pathname === '/api/gallery-posted') return json({items: []});
      if (url.pathname === '/api/torrent-download') {
        assert.equal(route.request().postDataJSON().url, 'https://ehtracker.org/get/fixture.torrent');
        return route.fulfill({contentType: 'application/x-bittorrent', body: 'fixture'});
      }
      if (url.pathname !== '/fetch') return route.continue();
      const target = new URL(route.request().postDataJSON().url);
      state.requests.push(target);
      if (target.pathname === '/gallerytorrents.php') {
        return json({status: 200, body: '<div id="torrentinfo"><form><a href="https://ehtracker.org/get/fixture.torrent">Fixture.zip</a><table><tr><td><span>Posted:</span> 2026-12-11 14:14</td><td><span>Size:</span> 87.17 MiB</td><td><span>Uploader:</span> Konazumi</td></tr></table></form></div>'});
      }
      if (target.pathname.startsWith('/g/')) {
        if (state.catalogFailures.delete(target.searchParams.get('p'))) return json({status: 503, body: ''});
        return json({status: 200, body: gallery(target, state.catalogTotal)});
      }
      if (target.pathname.startsWith('/s/')) {
        const number = Number(target.pathname.split('-').at(-1));
        if (state.heldImagePages.has(number)) await state.heldImagePages.get(number);
        if (state.pageFailures.delete(number)) return json({status: 503, body: ''});
        const original = state.originalPages?.has(number) ? `<div id="i6"><a href="/fullimg.php?page=${number}">Download original</a></div>` : '';
        return json({status: 200, body: `${original}<img id="img" src="https://ehgt.org/page/${number}.svg" style="width:80px;height:120px">`});
      }
      if (state.mode === 'auth') return json({code: 'EX_SESSION_REJECTED'}, 400);
      if (state.mode === 'cookie') return json({code: 'COOKIE_REQUIRED'}, 400);
      if (state.mode === 'offline') return json({status: 503, body: ''});
      if (state.heldSearches.has(target.searchParams.get('f_search'))) await state.heldSearches.get(target.searchParams.get('f_search'));
      if (state.failedSearches.has(target.searchParams.get('f_search'))) return json({status: 503, body: ''});
      if (state.mode === 'format') return json({status: 200, body: '<p>Unexpected fixture</p>'});
      if (state.mode === 'empty') return json({status: 200, body: '<div class="ido"><div><p>No hits found</p></div></div>'});
      return json({status: 200, body: results(target, state.newResult)});
    }
    if (url.hostname === 'ehgt.org') {
      const number = Number(url.pathname.match(/^\/page\/(\d+)\.svg$/)?.[1]);
      if (state.imageFailures.delete(number)) return route.fulfill({status: 503, body: ''});
      return route.fulfill({contentType: 'image/svg+xml', body: svg});
    }
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror', error => state.errors.push(error));
  return {context, page, state};
}

async function checkMessage(scope, type, text) {
  const message = scope.locator('.page-message.' + type).filter({hasText: text});
  await message.waitFor();
  const layout = await message.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return {
      centered: Math.abs(rect.left + rect.width / 2 - innerWidth / 2) < 1,
      top: rect.top, right: innerWidth - rect.right,
      color: getComputedStyle(element).borderLeftColor,
      icon: Boolean(element.querySelector('svg path')),
      visible: element.closest('.page-messages').matches(':popover-open'),
    };
  });
  assert.ok(layout.centered && layout.right >= 10 && layout.top >= 12 && layout.top < 100);
  assert.ok(layout.icon && layout.visible);
  assert.equal(layout.color, {success: 'rgb(79, 224, 138)', warning: 'rgb(250, 204, 21)', error: 'rgb(240, 68, 68)'}[type]);
  assert.equal(await message.getAttribute('role'), type === 'error' ? 'alert' : 'status');
}

try {
  browser = await chromium.launch({executablePath: process.env.GALLERY_BROWSER_BIN || undefined});
  {
    const {page, context, state} = await fixture({viewport: {width: 1300, height: 900}});
    const failures = [];
    let recovered = false;
    await page.route('https://ehgt.org/cover/3.svg', route => {
      failures.push(Date.now());
      return route.fulfill({status: 503, body: ''});
    });
    await page.route('https://ehgt.org/cover/2.svg', route => {
      if (recovered) return route.fulfill({contentType: 'image/svg+xml', body: svg});
      recovered = true;
      return route.abort();
    });
    await page.goto(app);
    const cards = page.locator('article.gallery-item');
    await cards.nth(1).getByText('封面加载中…').waitFor();
    assert.equal(await page.getByRole('button', {name: /重试.*封面|封面.*重试/}).count(), 0);
    await page.waitForFunction(() => document.querySelectorAll('article.gallery-item')[1]?.querySelector('.item-image img:not(.item-image-matte)')?.naturalWidth > 0);
    await cards.nth(2).getByText('封面加载失败').waitFor({timeout: 10000});
    assert.equal(failures.length, 4);
    for (const [i, delay] of [1000, 2000, 4000].entries()) assert.ok(failures[i+1] - failures[i] >= delay - 50);
    await page.goto(app + '/gallery?url=' + encodeURIComponent(galleryUrl(812)));
    await page.locator('.detail-tag-row').last().waitFor();
    assert.ok(await page.locator('.detail-tag-row').count() > 5);
    assert.equal(await page.getByRole('button', {name: /展开全部标签|收起标签/}).count(), 0);
    assert.equal(await page.locator('.detail-tag-groups').evaluate(node => getComputedStyle(node).overflowY), 'auto');
    assert.deepEqual(state.errors, []);
    await context.close();
    console.log('PASS automatic cover recovery, bounded backoff and scrollable tags');
  }
  {
    const {page, context, state} = await fixture({viewport: {width: 1300, height: 900}});
    await page.goto(app);
    await page.evaluate(() => localStorage.setItem('gallery-lens.quick-links', JSON.stringify([
      {label: 'Quiet', url: '/?f_search=quiet'}, {label: 'Active', url: '/?f_search=active'},
    ])));
    await page.reload();
    const nav = page.getByRole('navigation', {name: '快捷导航'});
    const sort = nav.getByRole('switch', {name: '按更新频率智能调整排序'});
    await sort.check();
    await page.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem('gallery-lens.quick-link-updates'))?.entries || {}).length === 2);
    assert.equal(await nav.locator('.update-count').count(), 0);
    await page.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem('gallery-lens.quick-link-updates'));
      Object.values(saved.entries).forEach(entry => { entry.checked = 0; });
      localStorage.setItem('gallery-lens.quick-link-updates', JSON.stringify(saved));
      sessionStorage.removeItem('gallery-lens.search-results');
    });
    state.newResult = true;
    state.failedSearches.add('quiet');
    await page.reload();
    await nav.locator('.update-count').waitFor();
    const first = nav.locator('.quick-search-list button').first();
    assert.match(await first.innerText(), /Active/);
    assert.equal(await first.locator('.update-count').innerText(), '1');
    await first.click();
    await nav.locator('.update-count').waitFor({state: 'detached'});
    const sticker = page.locator('article.gallery-item .new-sticker');
    await sticker.waitFor();
    const updated = page.locator('article.gallery-item').filter({has: page.locator('.new-sticker')});
    assert.equal(await updated.getAttribute('data-gallery'), galleryUrl(99));
    await updated.locator('.item-image').click();
    await page.waitForURL('**/gallery?*');
    await page.goBack();
    await sticker.waitFor();
    await first.click();
    await page.locator('article[data-gallery*="/g/99/"]').waitFor();
    await sticker.waitFor({state: 'detached'});
    await nav.getByRole('button', {name: '编辑'}).click();
    const setting = page.getByRole('form', {name: '快捷导航设置'}).getByRole('switch');
    assert.equal(await setting.isChecked(), true);
    await setting.uncheck();
    await page.getByRole('button', {name: '关闭配置'}).click();
    assert.equal(await sort.isChecked(), false);
    await page.setViewportSize({width: 390, height: 844});
    await nav.getByRole('button', {name: '快捷导航', exact: true}).click();
    await sort.check();
    await nav.locator('.quick-search-list button').first().filter({hasText: 'Active'}).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await sort.uncheck();
    assert.match(await first.innerText(), /Quiet/);
    assert.equal(await nav.getByRole('button', {name:'整理', exact:true}).count(), 0);
    const switchBox = await sort.boundingBox();
    assert.ok(switchBox.width > switchBox.height);
    console.log('PASS quick navigation activity sorting, counts, settings and mobile toggle');
    assert.deepEqual(state.errors, []);
    await context.close();
  }
  {
    const {page, context, state} = await fixture({viewport:{width:1280,height:800}});
    await page.goto(app);
    const input = page.locator('#search-input');
    await input.fill('fixture history');
    await page.getByRole('button',{name:'高级筛选'}).click();
    await page.getByRole('button',{name:'仅看 Manga', exact:true}).click();
    await page.getByLabel('最少页数').fill('100');
    await page.getByLabel('最多页数').fill('110');
    await page.getByRole('button',{name:'使用 125 页'}).click();
    await page.getByRole('button',{name:'开始搜索'}).click();
    await page.locator('.filter-chips').getByText('100–125 页').waitFor();
    await page.getByRole('button',{name:'清空关键词'}).click();
    const history = page.locator('.history-list');
    await history.getByText('保存',{exact:true}).click();
    await history.getByText('订阅',{exact:true}).click();
    await history.locator('.history-query').click();
    assert.equal(await input.inputValue(),'fixture history');
    assert.equal(await page.getByLabel('最多页数').inputValue(),'125');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('gallery-lens.quick-links'))[0].label),'fixture history');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('gallery-lens.subscription-inbox')).subscriptions.length),1);
    await page.getByRole('button',{name:'移除100–125 页'}).click();
    await page.waitForFunction(() => !document.querySelector('.search-form button[type=submit]').disabled);
    await page.getByRole('link', {name:'主页', exact:true}).focus();
    await page.keyboard.press('Alt+KeyP');
    await input.fill('private example');
    await page.getByRole('button',{name:'开始搜索'}).click();
    await page.getByRole('button',{name:'清空关键词'}).click();
    assert.equal(await history.count(),0);
    assert.equal(await page.evaluate(() => localStorage.getItem('gallery-lens.search-history').includes('private example')),false);
    await page.getByRole('link', {name:'主页', exact:true}).focus();
    await page.keyboard.press('Alt+KeyP');
    await input.focus();
    await history.getByRole('button', {name: '删除此条历史'}).first().click();
    await page.getByRole('button', {name: '撤销', exact: true}).click();
    await input.focus();
    await history.locator('.history-query').first().waitFor();
    await history.getByText('清空历史').click();
    await page.getByRole('dialog', {name:'清空搜索历史？'}).getByRole('button', {name:'确认清空'}).click();
    assert.equal(await history.count(),0);
    await page.goto(app + '/gallery?from=search&url=' + encodeURIComponent(galleryUrl(3)));
    await page.getByRole('button',{name:'开始阅读'}).click();
    const reader = page.locator('.immersive-reader');
    assert.equal(await page.locator('.detail-jumps').count(), 0);
    await reader.getByRole('button',{name:'下一页',exact:true}).locator('svg').click();
    await reader.getByRole('img',{name:'第 2 页'}).waitFor();
    await reader.getByRole('button',{name:'沉浸式浏览配置'}).click();
    await reader.getByLabel('从右向左阅读').check();
    const plan = reader.getByRole('combobox', {name:/预载方案/});
    await plan.click();
    await page.keyboard.press('Escape');
    assert.equal(await plan.getAttribute('aria-expanded'), 'false');
    await plan.press('Enter');
    await plan.press('ArrowDown');
    await plan.press('Enter');
    assert.equal(await plan.innerText(), '均衡');
    assert.equal(await reader.getByRole('switch', {name:'启用预载入'}).isChecked(), true);
    await reader.getByRole('combobox', {name:/向后预载入/}).click();
    await reader.getByRole('option', {name:'60 张'}).click();
    assert.equal(await plan.innerText(), '自定义');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('gallery-lens.preferences')).immersivePreloadCount), 60);
    await reader.getByRole('button',{name:'关闭配置'}).click();
    await reader.getByRole('button',{name:'向左翻页'}).click();
    await reader.getByRole('img',{name:'第 4 页'}).waitFor();
    const slider = reader.getByLabel('跳转到图片页');
    await slider.hover();
    await reader.locator('.jump-preview .detail-sprite').waitFor();
    await slider.fill('6');
    await reader.getByRole('img',{name:'第 6 页'}).waitFor();
    await reader.getByRole('button',{name:'向左翻页'}).click();
    await reader.getByRole('button',{name:'返回目录'}).click();
    await page.getByRole('button',{name:'定位第 6 页'}).click();
    await page.locator('.resume-tile').waitFor();
    assert.deepEqual(state.errors,[]);
    await context.close();
    console.log('PASS history, filter correction, privacy, reader pairing, direction, preview and end');
  }
  for (const viewport of [{width: 1300, height: 900}, {width: 390, height: 844}]) {
    const torrents = await fixture({viewport});
    const {page} = torrents;
    await page.goto(`${app}/gallery?url=${encodeURIComponent(galleryUrl(801))}`);
    await page.getByRole('button', {name: '画廊下载', exact: true}).waitFor();
    const trigger = page.getByRole('button', {name: '下载种子 1', exact: true});
    const dropdown = page.getByRole('region', {name: '种子列表'});
    assert.equal(await trigger.locator('.torrent-count').innerText(), '1');
    const torrentRequests = () => torrents.state.requests.filter(url => url.pathname === '/gallerytorrents.php').length;
    for (let i = 0; i < 60 && !torrentRequests(); i++) await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(torrentRequests(), 1);
    await trigger.click();
    await dropdown.getByText('Fixture.zip').waitFor();
    assert.equal(torrentRequests(), 1);
    assert.equal(await page.locator('dialog[open]').count(), 0);
    await page.waitForFunction(() => {
      const box = document.querySelector(".torrent-dropdown:popover-open")?.getBoundingClientRect();
      return box && box.left >= 0 && box.right <= innerWidth;
    });
    const bounds = await dropdown.boundingBox();
    const anchor = await trigger.boundingBox();
    assert.ok(bounds.y >= anchor.y + anchor.height);
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= viewport.width);
    const facts = dropdown.locator('.torrent-facts');
    const factsBounds = await facts.boundingBox();
    const actionBounds = await dropdown.getByRole('button', {name: '下载种子'}).boundingBox();
    const headingBounds = await dropdown.locator('.torrent-entry-heading').boundingBox();
    assert.equal(actionBounds.y, headingBounds.y);
    assert.equal(actionBounds.y + actionBounds.height, factsBounds.y + factsBounds.height);
    assert.ok(actionBounds.x + actionBounds.width <= headingBounds.x);
    assert.equal(await facts.evaluate(node => new Set([...node.children].map(item => item.offsetTop)).size), 1);
    assert.equal(await facts.evaluate(node => node.scrollWidth > node.clientWidth), viewport.width <= 600);
    if (viewport.width > 600) {
      await page.waitForFunction(() => {
        const trigger = document.querySelector('.detail-title-actions button[popovertarget]').getBoundingClientRect();
        const action = document.querySelector('.torrent-download').getBoundingClientRect();
        return Math.abs(trigger.x + trigger.width / 2 - action.x - action.width / 2) < 1;
      });
      await dropdown.locator('strong').evaluate(node => { node.dataset.original = node.textContent; node.textContent = 'Long title '.repeat(12); });
      assert.ok((await dropdown.boundingBox()).width > bounds.width);
      await dropdown.locator('strong').evaluate(node => { node.textContent = node.dataset.original; delete node.dataset.original; });
    }

    await trigger.click();
    await dropdown.waitFor({state: 'hidden'});
    await trigger.click();
    await dropdown.getByText('Fixture.zip').waitFor();
    await page.mouse.click(2, bounds.y + 2);
    await dropdown.waitFor({state: 'hidden'});
    await trigger.focus();
    await trigger.press('Enter');
    const downloadButton = dropdown.getByRole('button', {name: '下载种子'});
    const [download] = await Promise.all([page.waitForEvent('download'), downloadButton.click()]);
    assert.equal(download.suggestedFilename(), 'Fixture 801.torrent');
    assert.equal(await download.failure(), null);
    await page.keyboard.press('Escape');
    await dropdown.waitFor({state: 'hidden'});
    await page.goto(`${app}/gallery?url=${encodeURIComponent(galleryUrl(802))}`);
    const unavailable = page.getByRole('button', {name: '暂无种子', exact: true});
    await unavailable.waitFor();
    assert.ok(await unavailable.isDisabled());
    await page.getByRole('button', {name: '画廊下载', exact: true}).click();
    await page.getByRole('dialog').waitFor();
    await page.evaluate(() => { window.showSaveFilePicker = undefined; });
    const variants = [];
    await page.route('**/api/image-download?*', route => {
      const params = new URL(route.request().url()).searchParams;
      variants.push([params.get('page'), params.get('variant')]);
      return route.fulfill({status: params.get('page') === '2' ? 503 : 200, contentType: 'image/jpeg', body: 'fixture'});
    });
    const startDownload = page.getByRole('button', {name: '开始下载'});
    const warning = page.locator('.gallery-download-dialog [role="alert"]');
    const imageRequests = () => torrents.state.requests.filter(url => url.pathname.startsWith('/s/')).map(url => url.pathname);
    const before = imageRequests().length;
    await page.getByRole('radio', {name: '指定页码'}).check();
    await page.getByLabel('起始页码').fill('3');
    await startDownload.click();
    assert.match(await warning.innerText(), /第 3 页未提供原图/);
    assert.deepEqual(imageRequests().slice(before), ['/s/abc/802-3']);
    await page.keyboard.press('Escape');
    await page.getByRole('dialog', {name:'下载任务尚未结束'}).getByRole('button', {name:'继续下载'}).click();
    assert.match(await warning.innerText(), /第 3 页未提供原图/);
    await page.getByRole('button', {name: '取消下载'}).click();
    assert.deepEqual(variants, []);
    torrents.state.originalPages = new Set([1, 3, 5]);
    await page.getByRole('radio', {name: /整本/}).check();
    await startDownload.click();
    assert.match(await warning.innerText(), /第 [246] 页未提供原图/);
    assert.ok(variants.every(([,variant]) => variant === 'original'));
    await page.getByRole('button', {name: '允许回退到低保真图'}).click();
    await page.getByRole('button', {name: '重试失败页'}).waitFor();
    const progress = page.locator('.gallery-download-progress');
    assert.match(await progress.innerText(), /83%/);
    assert.match(await progress.innerText(), /1 页失败/);
    assert.equal(await progress.locator('progress').getAttribute('value'), '5');
    assert.deepEqual(variants.filter(([,variant]) => variant === 'original').map(([number]) => number).sort(), ['1','3','5']);
    assert.deepEqual([...new Set(variants.filter(([,variant]) => variant === 'preview').map(([number]) => number))].sort(), ['2','4','6']);
    assert.equal(imageRequests().slice(before + 1).length, 6);
    const minimize = page.getByRole('button', {name: '最小化', exact: true});
    const cancel = await page.getByRole('button', {name: '取消下载'}).boundingBox();
    assert.ok((await minimize.boundingBox()).y >= cancel.y + cancel.height);
    await minimize.click();
    await page.locator('.minimized-download').click();
    await page.locator('.gallery-download-dialog').getByText('查看页码').click();
    await page.getByText('缺页 2',{exact:true}).waitFor();
    await page.getByRole('button', {name: '取消下载'}).click();
    await page.getByRole('radio', {name: '仅下载原图'}).check();
    variants.length = 0;
    await startDownload.click();
    await page.getByRole('button', {name: '重试失败页'}).waitFor();
    assert.match(await progress.innerText(), /3 页失败/);
    assert.ok(variants.every(([,variant]) => variant === 'original'));
    await page.getByRole('button', {name: '取消下载'}).click();
    await page.getByRole('radio', {name: '自动使用低保真图'}).check();
    await startDownload.click();
    await page.getByRole('button', {name: '重试失败页'}).waitFor();
    assert.match(await progress.innerText(), /1 页失败/);
    assert.deepEqual(torrents.state.errors, []);
    await torrents.context.close();
  }
  const searchTorrents = await fixture({viewport: {width: 1300, height: 900}});
  await searchTorrents.page.goto(app);
  await searchTorrents.page.getByRole('combobox', {name: '搜索内容'}).fill('torrent fixture');
  await searchTorrents.page.getByRole('button', {name: '开始搜索'}).click();
  const searchTorrent = searchTorrents.page.getByRole('button', {name: '种子', exact: true});
  const searchDropdown = searchTorrents.page.getByRole('region', {name: '种子列表'});
  await searchTorrent.click();
  await searchDropdown.getByText('Fixture.zip').waitFor();
  await searchTorrent.click();
  await searchDropdown.waitFor({state: 'hidden'});
  await searchTorrents.context.close();
  console.log('PASS torrent dropdown, light dismiss, keyboard and download on desktop and mobile');

  const {context, page, state} = await fixture({viewport: {width: 1300, height: 900}});
  const reader = page.locator('.immersive-reader');
  await page.goto(app);
  for (const name of ['保存搜索链接', '订阅搜索链接']) {
    const button = page.getByRole('button', {name, exact: true});
    await button.waitFor();
    assert.equal(await button.isDisabled(), true);
  }
  await page.getByRole('combobox', {name: '搜索内容'}).fill('fixture manga');
  await page.getByRole('button', {name: '高级筛选'}).click();
  await page.getByLabel('只显示有种子的画廊').check();
  await page.getByRole('button', {name: '开始搜索'}).click();
  const firstCard = page.locator('article.gallery-item').nth(0);
  await firstCard.waitFor();
  assert.equal(await page.getByRole('navigation', {name:'快捷导航'}).isVisible(), true);
  await page.getByRole('button', {name: '保存搜索链接'}).waitFor();
  await page.waitForFunction(() => document.querySelector('.quick-search-subscribe:enabled'));
  await page.getByRole('button', {name: '开始搜索'}).click();
  await page.waitForFunction(() => document.querySelector('.quick-search-subscribe:enabled'));
  assert.equal(state.requests.at(-1).searchParams.get('f_sto'), 'on');
  await firstCard.focus();
  await page.keyboard.press('Enter');
  await firstCard.page().waitForFunction(() => document.querySelectorAll('article.gallery-item.compare-selected').length === 1);
  const secondCard = page.locator('article.gallery-item').nth(1);
  await secondCard.focus();
  await page.keyboard.press('Space');
  await secondCard.page().waitForFunction(() => document.querySelectorAll('article.gallery-item.compare-selected').length === 2);
  await page.getByRole('button', {name: '对比画廊', exact: true}).click();
  const comparison = page.getByRole('dialog', {name: '画廊对比'});
  await comparison.getByRole('table', {name: '画廊标签对比'}).waitFor();
  assert.equal(await comparison.getByText('fixture artist', {exact:true}).count(), 2);
  await comparison.getByLabel('仅看差异').check();
  assert.equal(await comparison.getByText('fixture artist', {exact:true}).count(), 0);
  await comparison.getByRole('button', {name: '关闭对比'}).click();
  await page.getByRole('button', {name: '清除选择'}).click();
  const quickNavigation = page.getByRole('navigation', {name: '快捷导航'});
  const saveSearch = quickNavigation.getByRole('button', {name: '保存搜索链接'});
  await quickNavigation.locator('button.quick-search-save:enabled').filter({hasText: '保存搜索链接'}).waitFor();
  assert.equal(await quickNavigation.locator('.quick-search-list > button').last().textContent().then(value => value.trim()), '保存搜索链接');
  assert.equal(await saveSearch.evaluate(button => getComputedStyle(button).borderTopStyle), 'dashed');
  const subscribeButton = quickNavigation.getByRole('button', {name: '订阅搜索链接'});
  await subscribeButton.waitFor();
  assert.equal(await subscribeButton.locator('svg').count(), 1);
  await page.setViewportSize({width: 320, height: 760});
  await page.waitForFunction(() => document.querySelector('article.gallery-item')?.getBoundingClientRect().top <= 320);
  assert.ok((await secondCard.boundingBox()).x > (await firstCard.boundingBox()).x);
  await page.getByRole('button', {name: '快捷导航', exact: true}).click();
  const narrowSubscribe = await subscribeButton.boundingBox();
  assert.ok(narrowSubscribe.x >= 0 && narrowSubscribe.x + narrowSubscribe.width <= 320);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth), true);
  await page.setViewportSize({width: 1300, height: 900});
  await saveSearch.click();
  await page.getByText('已保存到快捷导航').waitFor();
  await quickNavigation.getByRole('button', {name: 'fixture manga', exact: true}).waitFor();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('gallery-lens.quick-links'))[0]);
  assert.equal(new URL(saved.url, app).searchParams.get('f_sto'), 'on');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.mouse.wheel(0, 500);
  const card = page.locator('article.gallery-item').filter({hasText: 'Fixture 40'});
  await card.waitFor();
  assert.equal(await page.locator('article.gallery-item').count(), 50);
  await card.getByRole('button', {name: '收藏：Fixture 40'}).click();
  await card.evaluate(element => element.scrollIntoView({block: 'center'}));
  await card.getByRole('heading').getByRole('link').click();
  await page.getByRole('button', {name: '已收藏画廊'}).waitFor();
  const savedOffset = await page.evaluate(() => JSON.parse(sessionStorage.getItem('gallery-lens.search-return')).offset);
  await page.goBack();
  await card.waitFor();
  assert.equal(await page.locator('article.gallery-item').count(), 50);
  await page.waitForFunction(y => Math.abs(document.querySelector('[data-gallery*="/g/40/"]').getBoundingClientRect().top - y) < 24, savedOffset);
  console.log('PASS search filters, saved search, scroll append, favorite, browser back');

  await card.getByRole('heading').getByRole('link').click();
  await page.getByRole('button', {name: '开始阅读'}).click();
  await reader.getByRole('img', {name: '第 2 页'}).waitFor();
  const slowImage = Promise.withResolvers();
  state.heldImagePages.set(3, slowImage.promise);
  state.imageFailures.add(4);
  await reader.getByRole('button', {name: '向右翻页'}).click();
  await reader.locator('.immersive-thumbnail[aria-label="第 3 页"]').waitFor();
  await reader.getByRole('button', {name: '向右翻页'}).click();
  await reader.getByRole('img', {name: '第 5 页'}).waitFor();
  slowImage.resolve();
  await reader.locator('.immersive-page img[alt="第 5 页"]').waitFor();
  assert.equal(await reader.getByRole('img', {name: '第 3 页'}).count(), 0);
  await reader.getByRole('button', {name: '向左翻页'}).click();
  await reader.locator('.immersive-page img[alt="第 3 页"]').waitFor();
  await reader.getByRole('button', {name: '关闭沉浸式浏览'}).click();
  await page.getByRole('button', {name: '继续阅读 · 第 3 页'}).waitFor();
  await page.goBack();
  await page.getByLabel('本机书库').getByText('第 3 / 6 页').waitFor();
  await page.getByLabel('本机书库').getByRole('button', {name: '移除阅读记录'}).first().click();
  await page.getByRole('dialog', {name: '移除阅读记录？'}).getByRole('button', {name: '取消'}).click();
  assert.equal(await page.locator('article.gallery-item').count(), 50);
  await page.getByLabel('本机书库').getByRole('link', {name: 'Fixture 40'}).click();
  await reader.getByRole('img', {name: '第 3 页'}).waitFor();
  await page.goBack();
  await page.getByLabel('我的收藏').getByRole('link', {name: 'Fixture 40'}).waitFor();
  // 我的收藏改由系统配置管理：删除后重新载入也不应再出现。
  await page.getByRole('button', {name: '系统配置', exact: true}).click();
  const linkSettings = page.getByRole('dialog', {name: '系统配置'});
  const linkMenu = linkSettings.getByRole('navigation', {name: '配置分类'});
  await linkMenu.getByRole('button', {name: '导航与链接', exact: true}).click();
  await linkSettings.getByRole('form', {name: '快捷导航设置'}).waitFor();
  const favoriteManager = linkSettings.getByRole('form', {name: '我的收藏设置'});
  await linkSettings.getByRole('navigation', {name: '导航与链接分组'}).getByRole('button', {name: '我的收藏'}).click();
  assert.equal(await favoriteManager.getByRole('heading', {name: '我的收藏'}).evaluate(heading => document.activeElement === heading), true);
  await favoriteManager.getByRole('button', {name: '删除第 1 项'}).click();
  await favoriteManager.locator('.quick-link-toolbar').getByRole('button', {name: '保存设置'}).click();
  await linkSettings.locator('.page-message.success').getByText('收藏已清空', {exact: true}).waitFor();
  await page.keyboard.press('Escape');
  await page.reload();
  await page.getByLabel('本机书库').getByText('第 3 / 6 页').waitFor();
  assert.equal(await page.getByLabel('我的收藏').getByRole('link').count(), 0);
  console.log('PASS thumbnail-first turns, background upgrade, resume and favorite removal');

  // 验证默认连接面板，以及源站个人设置入口随访问站点切换。
  assert.equal(await page.getByRole('navigation', {name: '页面导航'}).getByText('个人设置').count(), 0);
  await page.getByRole('button', {name: '系统配置', exact: true}).click();
  const settings = page.getByRole('dialog', {name: '系统配置'});
  const connectionPanel = settings.getByRole('region', {name: '站点与连接设置'});
  await connectionPanel.waitFor();
  const sourceSettings = connectionPanel.locator('[data-setting="site"]').getByRole('link', {name: '源站个人设置'});
  assert.equal(await sourceSettings.getAttribute('href'), 'https://e-hentai.org/uconfig.php');
  assert.equal(await sourceSettings.getAttribute('target'), '_blank');
  await settings.getByRole('button', {name: '外观与主题'}).click();
  await settings.getByRole('searchbox', {name: '搜索设置项'}).fill('个人设置');
  await settings.getByRole('button', {name: '源站个人设置 · 站点与连接'}).click();
  await sourceSettings.waitFor();
  state.mode = 'success';
  const switchedSearch = page.waitForResponse(response => response.url().endsWith('/fetch') && response.request().method() === 'POST');
  await settings.getByRole('button', {name: 'EX', exact:true}).click();
  await switchedSearch;
  assert.equal(state.requests.at(-1).hostname, 'exhentai.org');
  assert.equal(await sourceSettings.getAttribute('href'), 'https://exhentai.org/uconfig.php');
  await settings.getByRole('button', {name: '关闭配置'}).click();
  assert.deepEqual(state.errors, []);
  console.log('PASS source settings location, search and ExHentai site switch');
  await context.close();

  const mobile = await fixture({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});
  await mobile.page.goto(`${app}/gallery?url=${encodeURIComponent(galleryUrl(5))}`);
  await mobile.page.getByRole('button', {name: '开始阅读'}).tap();
  const image = mobile.page.locator('.immersive-page img');
  await image.waitFor();
  assert.equal(await image.count(), 1);
  assert.equal(await image.getAttribute('alt'), '第 1 页');
  assert.match(await image.evaluate(element => getComputedStyle(element).filter), /blur/);
  const box = await image.boundingBox();
  const x = Math.floor(box.x + box.width * 0.76);
  const y = Math.floor(box.y + box.height * 0.45);
  const touch = await mobile.context.newCDPSession(mobile.page);
  await touch.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y}]});
  await mobile.page.waitForFunction(() => document.querySelector('.immersive-page img')?.hasAttribute('data-privacy-touch'));
  assert.equal(await image.evaluate(element => getComputedStyle(element).filter), 'none');
  await touch.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
  assert.match(await image.evaluate(element => getComputedStyle(element).filter), /blur/);
  assert.equal(await image.getAttribute('alt'), '第 1 页');
  await mobile.page.touchscreen.tap(x, y);
  await mobile.page.getByRole('img', {name: '第 2 页'}).waitFor();
  assert.equal(await mobile.page.locator('.immersive-page').count(), 1);
  await mobile.page.touchscreen.tap(Math.floor(box.x + box.width * 0.25), y);
  await mobile.page.getByRole('img', {name: '第 1 页'}).waitFor();
  await mobile.page.getByRole('button', {name: '沉浸式浏览配置', exact: true}).tap();
  const readerSettings = mobile.page.getByRole('dialog', {name: '沉浸式浏览配置', exact: true});
  await readerSettings.getByLabel('保存浏览进度').uncheck();
  await readerSettings.getByRole('button', {name: '关闭配置'}).tap();
  await mobile.page.touchscreen.tap(x, y);
  await mobile.page.getByRole('img', {name: '第 2 页'}).waitFor();
  assert.equal(await mobile.page.evaluate(() => JSON.parse(localStorage.getItem('gallery-lens.recent-reading'))[0].page), 1);
  await mobile.page.goto(app);
  await mobile.page.locator('article.gallery-item').first().waitFor();
  assert.equal(await mobile.page.getByLabel('本机书库').count(), 0);
  await mobile.page.getByRole('button', {name: '系统配置', exact: true}).tap();
  await mobile.page.getByRole('combobox', {name:/选择配置分类/}).click();
  await mobile.page.getByRole('option', {name:'搜索与结果'}).click();
  await mobile.page.getByLabel('手机使用单列大图').check();
  await mobile.page.getByRole('button', {name:'相对时间说明'}).tap();
  const hint = mobile.page.locator('.ui-tip');
  await hint.waitFor();
  const hintRect = await hint.boundingBox();
  assert.ok(hintRect.x >= 0 && hintRect.x + hintRect.width <= 390);
  await mobile.page.getByRole('button', {name: '关闭配置'}).tap();
  await mobile.page.reload();
  const mobileCards = mobile.page.locator('article.gallery-item');
  await mobileCards.nth(1).waitFor();
  assert.ok(await mobileCards.evaluateAll(([first, second]) =>
    first.offsetLeft === second.offsetLeft && second.offsetTop >= first.offsetTop + first.offsetHeight));
  assert.deepEqual(mobile.state.errors, []);
  console.log('PASS narrow single page, right/left taps, touch privacy and disabled persistent reading history');
  await mobile.context.close();

  const firstRun = await fixture({viewport: {width: 1280, height: 800}}, {seen: false, configured: false});
  const guide = firstRun.page.getByRole('dialog', {name: '上手教程'});
  const preference = () => firstRun.page.evaluate(() => JSON.parse(localStorage.getItem('gallery-lens.preferences')).onboardingSeen);
  await firstRun.page.goto(app);
  const welcome = guide.getByRole('heading', {name: '欢迎来到 Gallery Lens'});
  await welcome.waitFor();
  assert.equal(await welcome.evaluate(element => element === document.activeElement), true);
  assert.equal(await guide.locator('.onboarding-spotlight, .onboarding-progress').count(), 0);
  assert.equal(await preference(), false);
  const start = guide.getByRole('button', {name: '开始教程'});
  await firstRun.page.keyboard.press('Tab');
  assert.equal(await start.evaluate(element => element === document.activeElement), true);
  await firstRun.page.keyboard.press('Enter');
  await guide.getByRole('heading', {name: '先连接源站'}).waitFor();
  assert.equal(await preference(), false);
  const steps = ['connection', 'search', 'filters', 'results', 'shortcuts'];
  for (const [index, anchor] of steps.entries()) {
    await guide.getByText(`第 ${index + 1} 步，共 5 步`, {exact: true}).waitFor();
    await firstRun.page.waitForFunction(target => {
      const anchor = document.querySelector(`[data-onboarding="${target}"]`).getBoundingClientRect();
      const hole = document.querySelector('.onboarding-spotlight')?.getBoundingClientRect();
      return hole && Math.abs(hole.x - anchor.x) <= 6 && Math.abs(hole.y - anchor.y) <= 6;
    }, anchor);
    assert.equal(await guide.getByRole('heading').evaluate(element => element === document.activeElement), true);
    if (index === 0) {
      const config = await firstRun.page.locator('[data-onboarding="connection"]').boundingBox();
      await firstRun.page.mouse.click(config.x + config.width / 2, config.y + config.height / 2);
      assert.equal(await firstRun.page.locator('.settings-dialog[open]').count(), 0);
    }
    if (index === steps.length - 1) await guide.getByRole('button', {name: '完成'}).click();
    else await guide.getByRole('button', {name: '下一步'}).click();
  }
  await guide.waitFor({state: 'detached'});
  assert.equal(await preference(), true);
  await firstRun.page.reload();
  const config = firstRun.page.getByRole('button', {name: '系统配置', exact: true});
  await config.click();
  const connection = firstRun.page.getByRole('region', {name: '站点与连接设置'}).locator('.settings-debug-entry');
  await connection.getByRole('link', {name: '调试控制台'}).waitFor();
  await connection.getByRole('button', {name: '上手教程'}).click();
  await welcome.waitFor();
  await start.click();
  await guide.getByText('第 1 步，共 5 步').waitFor();
  await guide.getByRole('button', {name: '下一步'}).click();
  await guide.getByRole('button', {name: '上一步'}).click();
  await guide.getByText('第 1 步，共 5 步').waitFor();
  await firstRun.page.keyboard.press('Escape');
  await guide.waitFor({state: 'detached'});
  assert.equal(await config.evaluate(element => element === document.activeElement), true);
  await config.click();
  await firstRun.page.getByRole('button', {name: '数据与备份', exact: true}).click();
  await firstRun.page.getByRole('button', {name: '恢复默认配置', exact: true}).click();
  const resetPrompt = firstRun.page.getByRole('dialog', {name: '恢复默认配置？'});
  const resetButton = resetPrompt.getByRole('button', {name: /恢复默认配置/});
  assert.equal(await resetButton.isDisabled(), true);
  await resetPrompt.getByRole('button', {name: '恢复默认配置', exact: true}).waitFor();
  assert.equal(await resetButton.isEnabled(), true);
  await firstRun.page.keyboard.press('Escape');
  await resetPrompt.waitFor({state: 'detached'});
  const legacy = {format: 'gallery-lens.configuration', version: 1, preferences: {...defaultPreferences}, quickLinks: [],
    gallery: {pageSize: 20, columns: 10, commentsCollapsed: false}, search: defaultSearchDisplay};
  delete legacy.preferences.onboardingSeen;
  await firstRun.page.getByLabel('选择个人配置文件', {exact: true}).setInputFiles({name: 'legacy.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(legacy))});
  await firstRun.page.getByRole('button', {name: '确认导入'}).click();
  await firstRun.page.getByText('配置已导入，画廊偏好将在下次打开画廊时生效').waitFor();
  assert.equal(await preference(), true);
  assert.deepEqual(firstRun.state.errors, []);
  await firstRun.context.close();
  console.log('PASS welcome keyboard start, five tutorial steps, completion, reload, replay and Escape');

  const setup = await fixture({viewport: {width: 1280, height: 800}}, {seen: false, configured: false});
  const setupTour = setup.page.getByRole('dialog', {name: '上手教程'});
  await setup.page.goto(app);
  await setupTour.getByRole('button', {name: '开始教程'}).click();
  await setupTour.getByRole('button', {name: '去配置连接'}).click();
  const setupDialog = setup.page.getByRole('dialog', {name: /系统配置/});
  const cookie = setupDialog.getByLabel('Cookie 请求头的值');
  await cookie.waitFor();
  assert.equal(await cookie.evaluate(input => input === document.activeElement), true);
  await setupDialog.getByRole('button', {name: 'EX', exact:true}).click();
  setup.state.mode = 'auth';
  await cookie.fill('fixture_session=synthetic');
  await setup.page.keyboard.press('Escape');
  const discard = setup.page.getByRole('dialog', {name: '放弃未保存的修改？'});
  await discard.getByRole('button', {name: '继续编辑'}).click();
  assert.equal(await cookie.inputValue(), 'fixture_session=synthetic');
  await setupDialog.getByRole('button', {name: '外观与主题', exact: true}).click();
  await checkMessage(setupDialog, 'warning', /切换分组会保留草稿/);
  await setupDialog.getByRole('button', {name: '站点与连接', exact: true}).click();
  await setupDialog.getByRole('button', {name: '保存 Cookie', exact: true}).click();
  await checkMessage(setupDialog, 'error', /ExHentai 会话验证失败/);
  assert.equal(await cookie.inputValue(), '');
  assert.equal(setup.state.requests[0].hostname, 'exhentai.org');
  const connectionTest = setupDialog.getByRole('button', {name: '测试当前站点'});
  setup.state.mode = 'offline';
  await connectionTest.click();
  await setupDialog.getByRole('alert').getByText(/代理或源站连接失败/).waitFor();
  setup.state.mode = 'format';
  await connectionTest.click();
  await setupDialog.getByRole('link', {name: '打开源站检查 Extended 模式'}).waitFor();
  setup.state.mode = 'success';
  await cookie.fill('fixture_session=synthetic');
  await setupDialog.getByRole('button', {name: '保存 Cookie', exact: true}).click();
  await setupDialog.locator('.page-message.success').getByText('ExHentai 连接成功，可以开始搜索').waitFor();
  await setupDialog.getByRole('link', {name: '试一次搜索'}).click();
  await setup.page.getByRole('heading', {name: /搜索结果/}).waitFor();
  await setup.page.locator('article.gallery-item').first().waitFor();
  assert.equal(await setup.page.getByRole('combobox', {name: '搜索内容'}).inputValue(), 'landscape');
  assert.ok(setup.state.requests.some(url => url.hostname === 'exhentai.org' && url.searchParams.get('f_search') === 'landscape'));
  assert.deepEqual(setup.state.errors, []);
  await setup.context.close();
  console.log('PASS guided connection, save validation, error recovery and sample search');

  const small = await fixture({viewport: {width: 320, height: 568}, isMobile: true, hasTouch: true, colorScheme: 'dark', reducedMotion: 'reduce'}, {seen: false, configured: false});
  const smallGuide = small.page.getByRole('dialog', {name: '上手教程'});
  await small.page.goto(`${app}/?settings=1`);
  await small.page.getByRole('dialog', {name: '系统配置'}).waitFor();
  assert.equal(await smallGuide.count(), 0);
  await small.page.goto(app);
  await smallGuide.getByRole('heading', {name: '欢迎来到 Gallery Lens'}).waitFor();
  const welcomePanel = smallGuide.locator('.onboarding-panel--welcome');
  assert.equal(await welcomePanel.evaluate(element => getComputedStyle(element).animationName), 'none');
  const welcomeBounds = await welcomePanel.boundingBox();
  assert.ok(Math.abs(welcomeBounds.x + welcomeBounds.width / 2 - 160) < 2);
  assert.ok(Math.abs(welcomeBounds.y + welcomeBounds.height / 2 - 284) < 2);
  await smallGuide.getByRole('button', {name: '跳过教程'}).tap();
  await smallGuide.waitFor({state: 'detached'});
  await small.page.reload();
  assert.equal(await small.page.evaluate(() => JSON.parse(localStorage.getItem('gallery-lens.preferences')).onboardingSeen), true);
  await small.page.getByRole('button', {name: '系统配置', exact: true}).tap();
  await small.page.getByRole('button', {name: '上手教程', exact: true}).tap();
  await smallGuide.getByRole('button', {name: '开始教程'}).tap();
  for (const [index, anchor] of steps.entries()) {
    await smallGuide.getByText(`第 ${index + 1} 步，共 5 步`).waitFor();
    await small.page.waitForFunction(target => {
      const anchor = document.querySelector(`[data-onboarding="${target}"]`).getBoundingClientRect();
      const dialog = document.querySelector('.onboarding-dialog')?.getBoundingClientRect();
      const panel = document.querySelector('.onboarding-panel')?.getBoundingClientRect();
      const hole = document.querySelector('.onboarding-spotlight')?.getBoundingClientRect();
      return panel && hole && panel.top >= 0 && panel.left >= 0 && panel.right <= dialog.width && panel.bottom <= dialog.height
        && Math.abs(hole.x - anchor.x) <= 6 && Math.abs(hole.y - anchor.y) <= 6
        && (panel.top >= hole.bottom || panel.bottom <= hole.top);
    }, anchor).catch(async error => {
      const geometry = await small.page.evaluate(target => Object.fromEntries([
        ['anchor', `[data-onboarding="${target}"]`], ['panel', '.onboarding-panel'], ['hole', '.onboarding-spotlight'], ['dialog', '.onboarding-dialog'],
      ].map(([name, selector]) => [name, document.querySelector(selector)?.getBoundingClientRect().toJSON()])), anchor);
      throw new Error(`Mobile tutorial geometry for ${anchor}: ${JSON.stringify(geometry)}`, {cause: error});
    });
    if (index < steps.length - 1) await smallGuide.getByRole('button', {name: '下一步'}).tap();
  }
  await smallGuide.getByRole('button', {name: '跳过教程'}).tap();
  await smallGuide.waitFor({state: 'detached'});
  await small.page.reload();
  assert.equal(await small.page.evaluate(() => JSON.parse(localStorage.getItem('gallery-lens.preferences')).onboardingSeen), true);
  assert.equal(await smallGuide.count(), 0);
  assert.deepEqual(small.state.errors, []);
  await small.context.close();
  console.log('PASS mobile welcome centering, reduced motion, skip persistence and tutorial highlights');

  {
    const {context, page, state} = await fixture({viewport: {width: 1280, height: 800}, reducedMotion: 'reduce'});
    state.catalogTotal = 205;
    await page.goto(app + '/gallery?url=' + encodeURIComponent(galleryUrl(7)));
    await page.getByRole('button', {name: '开始阅读'}).click();
    const reader = page.locator('.immersive-reader');
    await reader.getByRole('img', {name: '第 1 页', exact: true}).waitFor();
    state.catalogFailures.add('9');
    await reader.getByLabel('跳转到图片页').evaluate(slider => {
      slider.value = '185';
      slider.dispatchEvent(new Event('input', {bubbles: true}));
    });
    await checkMessage(reader, 'error', /第 185 页加载失败/);
    await reader.getByRole('button', {name: '全屏浏览'}).click();
    await page.waitForFunction(() => Boolean(document.fullscreenElement));
    await reader.getByRole('button', {name: '重试', exact: true}).click();
    await reader.getByRole('img', {name: '第 185 页', exact: true}).waitFor();
    assert.equal(await page.locator('.page-message').count(), 0);
    assert.deepEqual(state.errors, []);
    await context.close();
    console.log('PASS reader error and fullscreen retry');
  }

  const manual = await fixture({viewport: {width: 1300, height: 900}});
  await manual.page.goto(app);
  await manual.page.getByRole('button', {name: '系统配置', exact: true}).click();
  const manualSettings = manual.page.getByRole('dialog', {name: '系统配置'});
  await manualSettings.getByRole('button', {name: '搜索与结果'}).click();
  await manualSettings.getByRole('switch', {name: '自动加载下一页'}).uncheck();
  await manualSettings.getByRole('button', {name: '关闭配置'}).click();
  await manual.page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await manual.page.mouse.wheel(0, 500);
  const loadMore = manual.page.getByRole('button', {name: '加载更多', exact: true});
  await loadMore.waitFor();
  assert.equal(await manual.page.locator('.gallery-item').count(), 25);
  await loadMore.click();
  await manual.page.getByText('已到最后一页', {exact: true}).waitFor();
  assert.equal(await manual.page.locator('.gallery-item').count(), 50);
  assert.equal(await loadMore.count(), 0);
  await manual.page.getByLabel('快捷导航').getByRole('button', {name: '编辑', exact: true}).click();
  const links = manual.page.getByRole('form', {name: '快捷导航设置'});
  assert.equal(await links.getByRole('button', {name: /导入.*JSON|导出.*JSON/}).count(), 0);
  await links.getByRole('button', {name: '添加链接'}).click();
  await links.getByLabel('第 1 项名称').fill('收藏的搜索');
  await links.getByLabel('第 1 项地址').fill('/?f_search=monitor+one');
  await links.locator('.quick-link-toolbar').getByRole('button', {name: '保存设置'}).click();
  await manualSettings.locator('.page-message.success').getByText('快捷导航已保存', {exact: true}).waitFor();
  await manualSettings.getByRole('searchbox', {name: '搜索设置项'}).fill('我的收藏');
  await manualSettings.getByRole('button', {name: '我的收藏 · 导航与链接'}).click();
  const tracking = manualSettings.getByRole('form', {name: '我的收藏设置'});
  await tracking.getByRole('button', {name: '添加收藏'}).click();
  const firstTitle = tracking.getByLabel('第 1 项标题');
  assert.equal(await firstTitle.evaluate(input => document.activeElement === input), true);
  await firstTitle.fill('跟踪画廊');
  await tracking.getByLabel('第 1 项地址').fill(galleryUrl(44));
  await tracking.getByRole('button', {name: '保存设置'}).click();
  await manualSettings.locator('.page-message.success').getByText('已保存 1 个收藏项').waitFor();
  assert.equal(await links.getByLabel('第 1 项名称').inputValue(), '收藏的搜索');
  await manual.page.getByRole('button', {name: '关闭配置'}).click();
  await manualSettings.waitFor({state: 'hidden'});
  assert.deepEqual(manual.state.errors, []);
  await manual.context.close();
  console.log('PASS manual result append, top quick navigation controls');

  for (const [label, mode] of [['缩略图', 'thumbnail'], ['瀑布流', 'waterfall'], ['扩展', 'expanded'], ['最小化', 'minimal']]) {
    const layout = await fixture({viewport: {width: 1440, height: 780}, reducedMotion: 'reduce'});
    await layout.page.goto(app);
    await layout.page.getByRole('button', {name: `${label}模式`}).click();
    const list = layout.page.locator(`.gallery.${mode}`);
    await list.locator('article').first().waitFor();
    if (mode === 'waterfall' || mode === 'expanded') {
      const cards = list.locator('article');
      await layout.page.waitForFunction(current => document.querySelectorAll(`.gallery.${current} article`).length === 25, mode);
      if (mode === 'waterfall') {
        await cards.first().evaluate(card => { card.style.paddingBottom = '80px'; });
        const waterfall = await cards.evaluateAll(nodes => {
          const first = nodes[0].getBoundingClientRect();
          const second = nodes[1].getBoundingClientRect();
          const nextColumn = nodes.find(node => node.getBoundingClientRect().left > first.left)?.getBoundingClientRect();
          return !!nextColumn && second.left === first.left && second.top >= first.bottom && nextColumn.top < second.top;
        });
        assert.ok(waterfall, '瀑布流结果应沿各列独立排列');
      } else {
        const singleRow = await cards.evaluateAll(nodes => {
          const first = nodes[0].getBoundingClientRect();
          const second = nodes[1].getBoundingClientRect();
          const listWidth = nodes[0].parentElement.getBoundingClientRect().width;
          return Math.abs(first.width - listWidth) < 1 && Math.abs(second.width - listWidth) < 1 && second.top >= first.bottom;
        });
        assert.ok(singleRow, '扩展结果应一行只展示一个画廊');
      }
      for (const width of [1440, 1024, 768, 320]) {
        await layout.page.setViewportSize({width, height: 780});
        const contained = await cards.first().evaluate(card => {
          const cover = card.querySelector('.item-image').getBoundingClientRect();
          return [...card.querySelectorAll('.item-main, .item-title, .item-details, .item-extra')].every(element => {
            const bounds = element.getBoundingClientRect();
            return bounds.left >= cover.right && bounds.right <= card.getBoundingClientRect().right + 1;
          });
        });
        assert.ok(contained, `${label}卡片的封面和文字在 ${width}px 下应分列显示`);
      }
      await layout.page.setViewportSize({width: 1440, height: 780});
    }
    await layout.page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => {
      window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'});
      resolve();
    }))));
    await layout.page.mouse.wheel(0, 500);
    await list.getByRole('separator', {name: '第 2 页'}).waitFor();
    assert.equal(await list.locator('article').count(), 50);
    if (mode === 'waterfall' || mode === 'expanded') {
      // 同帧读取边界和新卡片，避免滚轮惯性改变两次测量间的视口位置。
      const [width, gap] = await list.evaluate(root => {
        const divider = root.querySelector('.search-page-divider').getBoundingClientRect();
        const first = root.querySelectorAll('article')[25].getBoundingClientRect();
        return [Math.abs(divider.width - root.getBoundingClientRect().width), first.top - divider.bottom];
      });
      assert.ok(width < 1 && gap >= -1, mode + ' 续页分隔线应横跨列表，位于新结果上方');
    }
    assert.deepEqual(layout.state.errors, []);
    await layout.context.close();
  }
  console.log('PASS automatic pagination and visible boundaries in all views');

  const product = await fixture({viewport: {width: 1250, height: 780}});
  await product.page.goto(`${app}/gallery?url=${encodeURIComponent(galleryUrl(8, 'exhentai.org'))}`);
  await product.page.getByRole('button', {name: '找相似画廊'}).click();
  const similar = product.page.getByRole('dialog', {name: '找相似画廊'});
  await similar.getByRole('checkbox', {name: '其他 · landscape'}).check();
  const query = similar.getByLabel('搜索条件');
  assert.equal(await query.inputValue(), 'artist:"fixture artist$" other:"landscape$"');
  await query.fill((await query.inputValue()) + ' language:english');
  await similar.getByRole('button', {name: '排除 其他 · landscape'}).click();
  assert.equal(await query.inputValue(), 'artist:"fixture artist$"  language:english -other:"landscape$"');
  await similar.getByRole('button', {name: '排除 其他 · landscape'}).click();
  await similar.getByRole('button', {name: '相似标签', exact: true}).click();
  const editedQuery = await query.inputValue();
  assert.ok(editedQuery.includes('language:english'));
  assert.ok(editedQuery.includes('other:"landscape$"'));
  await similar.getByRole('button', {name: '搜索相似画廊'}).click();
  await product.page.waitForFunction(() => document.querySelector('button.quick-search-subscribe')?.disabled === false);
  assert.equal(product.state.requests.at(-1).hostname, 'exhentai.org');
  assert.equal(product.state.requests.at(-1).searchParams.get('f_search'), editedQuery);
  await product.page.locator('article.gallery-item').filter({hasText: 'Fixture 8'}).getByText('当前画廊').waitFor();
  await product.page.getByRole('button', {name: '返回上一画廊'}).click();
  await product.page.waitForURL(/\/gallery/);
  await product.page.goForward();
  await product.page.waitForURL(/from=similar/);
  await product.page.getByRole('link', {name: 'Fixture 1', exact: true}).first().click();
  await product.page.getByRole('button', {name: '找相似画廊'}).click();
  await product.page.getByRole('dialog', {name: '找相似画廊'}).getByRole('button', {name: '搜索相似画廊'}).click();
  await product.page.getByRole('button', {name: '返回上一画廊'}).click();
  await product.page.goBack();
  await product.page.waitForURL(/from=similar/);
  assert.equal(await product.page.locator('#search-input').inputValue(), editedQuery);
  await product.page.getByRole('button', {name: '高级筛选'}).click();
  await product.page.getByLabel('只显示有种子的画廊').check();
  await product.page.getByRole('button', {name: '开始搜索'}).click();
  await product.page.getByRole('button', {name: '订阅搜索链接'}).click();
  await checkMessage(product.page, 'success', '已订阅此搜索');
  await product.page.getByRole('link', {name: '查看订阅', exact: true}).click();
  await product.page.getByText('1 条启用').waitFor();
  const followed = new URL(new URL(product.page.url()).searchParams.get('source'));
  assert.equal(followed.hostname, 'exhentai.org');
  assert.equal(followed.searchParams.get('f_search'), editedQuery);
  assert.equal(followed.searchParams.get('f_sto'), 'on');
  assert.deepEqual(product.state.errors, []);

  await product.page.evaluate(() => {
    localStorage.setItem('gallery-lens.favorites', JSON.stringify([{title:'Saved gallery', url:'https://exhentai.org/g/8/abc/'}]));
    localStorage.setItem('gallery-lens.immersive-progress:/g/8/abc/', '4');
    localStorage.setItem('gallery-lens.recent-reading', JSON.stringify([{title:'Saved gallery', url:'https://exhentai.org/g/8/abc/',page:4,total:6}]));
    localStorage.setItem('gallery-lens.ntfy-notifications', 'fixture-secret');
  });
  await product.page.getByRole('button', {name: '系统配置', exact: true}).click();
  const productSettings = product.page.getByRole('dialog', {name: '系统配置'});
  await productSettings.getByRole('button', {name: '数据与备份'}).click();
  await product.page.evaluate(() => localStorage.setItem('gallery-lens.quick-links', JSON.stringify([{label:'Migrated shortcut',url:'/?f_search=migration'}])));
  await product.page.reload();
  await product.page.getByRole('button', {name: '系统配置', exact: true}).click();
  await productSettings.getByRole('button', {name: '数据与备份'}).click();
  const downloadPromise = product.page.waitForEvent('download');
  await productSettings.getByRole('button', {name: '导出'}).click();
  const download = await downloadPromise;
  const exported = await readFile(await download.path());
  assert.equal(JSON.parse(exported).personalData.subscriptions[0].url, followed.href);
  assert.equal('progress' in JSON.parse(exported).personalData, false);
  assert.equal('onboardingSeen' in JSON.parse(exported).configuration.preferences, false);
  assert.equal(JSON.parse(exported).configuration.quickLinks[0].label, 'Migrated shortcut');
  assert.equal(exported.includes('fixture-secret'), false);

  const destination = await fixture({viewport: {width: 1250, height: 780}});
  await destination.page.goto(app);
  await destination.page.evaluate(() => localStorage.setItem('gallery-lens.favorites', JSON.stringify([{title:'Local title', url:'https://exhentai.org/g/8/abc/'}])));
  await destination.page.getByRole('button', {name: '系统配置', exact: true}).click();
  const destinationSettings = destination.page.getByRole('dialog', {name: '系统配置'});
  await destinationSettings.getByRole('button', {name: '数据与备份'}).click();
  await destinationSettings.getByLabel('选择个人配置文件').setInputFiles({name: 'personal-data.json', mimeType: 'application/json', buffer: exported});
  const preview = destinationSettings.getByRole('region', {name: '导入预览'});
  await preview.waitFor();
  assert.deepEqual(await preview.getByRole('row').filter({hasText: '我的收藏'}).getByRole('cell').allTextContents(), ['0', '1']);
  assert.deepEqual(await preview.getByRole('row').filter({hasText: '订阅规则'}).getByRole('cell').allTextContents(), ['1', '0']);
  assert.equal(await destination.page.evaluate(() => localStorage.getItem('gallery-lens.subscription-inbox')), null);
  await preview.getByRole('button', {name: '确认导入'}).click();
  await destinationSettings.getByText('配置已导入，新增 1 项个人数据').waitFor();
  assert.equal(await destination.page.evaluate(() => JSON.parse(localStorage.getItem('gallery-lens.favorites'))[0].title), 'Local title');
  assert.equal(await destination.page.evaluate(() => JSON.parse(localStorage.getItem('gallery-lens.quick-links'))[0].label), 'Migrated shortcut');
  const legacyConfiguration = JSON.parse(exported).configuration;
  legacyConfiguration.quickLinks[0].label = 'Legacy shortcut';
  const migrationInput = destinationSettings.getByLabel('选择个人配置文件');
  await migrationInput.setInputFiles({name: 'system-config.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(legacyConfiguration))});
  await preview.getByRole('button', {name: '确认导入'}).click();
  await destinationSettings.getByText('配置已导入，画廊偏好将在下次打开画廊时生效').waitFor();
  assert.equal(await destination.page.evaluate(() => JSON.parse(localStorage.getItem('gallery-lens.quick-links'))[0].label), 'Legacy shortcut');
  await migrationInput.setInputFiles({name: 'personal-data.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(JSON.parse(exported).personalData))});
  await preview.getByRole('button', {name: '确认导入'}).click();
  await destinationSettings.getByText('新增 0 项个人数据', {exact: true}).waitFor();
  await destination.page.goto(`${app}/gallery?url=${encodeURIComponent(galleryUrl(8, 'exhentai.org'))}`);
  await destination.page.getByRole('button', {name: '开始阅读'}).waitFor();
  assert.equal(await destination.page.evaluate(() => localStorage.getItem('gallery-lens.immersive-progress:/g/8/abc/')), null);
  assert.deepEqual(destination.state.errors, []);
  await destination.context.close();
  await product.context.close();
  console.log('PASS editable similar search, direct subscription and personal data preview, merge and resume');

  const monitoring = await fixture({viewport: {width: 1280, height: 800}});
  await monitoring.context.addInitScript(() => {
    if (!localStorage.getItem('gallery-lens.quick-links')) {
      localStorage.setItem('gallery-lens.quick-links', JSON.stringify([
        {label: '收藏的搜索', url: '/?f_search=monitor+one'},
        {label: '单个画廊', url: '/g/22/abc/'},
      ]));
    }
  });
  await monitoring.page.goto(`${app}/inbox?view=unread`);
  await monitoring.page.waitForURL(`${app}/subscriptions`);
  await monitoring.page.goto(`${app}/?inbox=1`);
  await monitoring.page.waitForURL(`${app}/subscriptions`);
  assert.equal(await monitoring.page.getByRole('dialog').count(), 0);
  const inbox = monitoring.page.getByRole('main');
  await inbox.getByRole('heading', {name: '订阅中心', exact: true}).waitFor();
  const composer = inbox.getByRole('region', {name: '添加第一条订阅'});
  const openComposer = inbox.getByRole('button', {name: '新建订阅'});
  const subscriptionInput = inbox.getByLabel('画廊查询或搜索结果链接');
  await inbox.getByText('还没有订阅内容').waitFor();
  await openComposer.click();
  await composer.waitFor();
  await composer.getByRole('button', {name: '收起订阅表单'}).click();
  await composer.waitFor({state: 'hidden'});
  assert.equal(await openComposer.evaluate(button => button === document.activeElement), true);
  await openComposer.click();
  assert.equal(await subscriptionInput.evaluate(input => input === document.activeElement), true);
  const refresh = inbox.getByRole('button', {name: '刷新订阅'});
  await composer.getByRole('button', {name: '快速导入'}).click();
  const sourcePicker = composer.getByRole('combobox', {name: /从快捷导航导入/});
  await sourcePicker.press('ArrowDown');
  await composer.getByRole('option', {name: '收藏的搜索', exact: true}).waitFor();
  assert.equal(await composer.getByRole('option', {name: '单个画廊'}).count(), 0);
  await sourcePicker.press('Enter');
  assert.equal(await sourcePicker.getAttribute('aria-expanded'), 'false');
  await inbox.getByRole('button', {name: '导入', exact: true}).click();
  await monitoring.page.getByText('已导入「收藏的搜索」').waitFor();
  await inbox.getByRole('button', {name: '粘贴链接'}).click();
  await subscriptionInput.fill('https://exhentai.org/?f_search=monitor+two');
  await inbox.getByRole('button', {name: '添加订阅'}).click();
  await inbox.getByText('2 条启用').waitFor();
  await inbox.getByRole('button', {name: '收起订阅表单'}).click();
  const management = inbox.getByRole('region', {name: '管理订阅'});
  assert.deepEqual(await management.locator('.inbox-list-heading span').allTextContents(), ['订阅名称', '最近更新', '最近检查', '操作']);
  const managementBox = await management.boundingBox();
  const feedBox = await inbox.getByRole('region', {name: '画廊更新'}).boundingBox();
  assert.equal(managementBox.x, feedBox.x);
  assert.equal(managementBox.width, feedBox.width);
  assert.ok(managementBox.y > feedBox.y + feedBox.height);
  assert.equal(await inbox.getByRole('link', {name: '管理订阅', exact: true}).count(), 0);
  assert.equal(await inbox.getByRole('button', {name: '筛选', exact: true}).count(), 0);
  assert.equal(await inbox.getByRole('button', {name: '通知设置', exact: true}).count(), 0);
  assert.equal(await management.getByRole('searchbox').count(), 0);
  const subscriptions = management.getByRole('listitem');
  const subscription = subscriptions.filter({hasText: 'monitor two'});
  const cancelSubscription = subscription.getByRole('button', {name: '取消订阅', exact: true});
  const rowHeight = await subscription.evaluate(row => row.offsetHeight);
  await cancelSubscription.click();
  const confirmation = subscription.getByRole('dialog', {name: '取消订阅确认'});
  await confirmation.getByText('取消订阅「monitor two」？', {exact: true}).waitFor();
  assert.equal(await subscription.evaluate(row => row.offsetHeight), rowHeight);
  const anchorBox = await cancelSubscription.boundingBox();
  const popoverBox = await confirmation.boundingBox();
  assert.ok(Math.abs(anchorBox.x + anchorBox.width - popoverBox.x - popoverBox.width) < 5);
  await subscription.getByRole('button', {name: '保留订阅'}).click();
  await subscription.getByRole('button', {name: '确认取消'}).waitFor({state: 'hidden'});
  assert.equal(await subscriptions.count(), 2);
  const refreshBox = await refresh.boundingBox();
  const newBox = await openComposer.boundingBox();
  assert.equal(refreshBox.y, newBox.y);
  assert.equal(refreshBox.height, newBox.height);
  const subscriptionPageUrl = monitoring.page.url();
  await monitoring.page.getByRole('button', {name: '系统配置', exact: true}).click();
  assert.equal(monitoring.page.url(), subscriptionPageUrl);
  const monitoringConfig = monitoring.page.getByRole('dialog', {name: '系统配置'});
  await monitoringConfig.getByRole('button', {name: '订阅通知', exact: true}).click();
  const notifications = monitoringConfig.getByRole('region', {name: 'ntfy 浏览器通知'});
  await notifications.getByLabel('有新增时发送摘要').check();
  await notifications.getByLabel('ntfy.sh 主题').fill('synthetic-test');
  await notifications.getByLabel('访问令牌（可选）').fill('tk_synthetic_notification');
  await notifications.getByRole('button', {name: '保存通知设置'}).click();
  await monitoringConfig.locator('.page-message.success').getByText('通知设置已保存').waitFor();
  assert.equal(await notifications.getByLabel('访问令牌（可选）').inputValue(), '');
  await notifications.getByRole('button', {name: '发送测试通知'}).click();
  await monitoringConfig.locator('.page-message.success').getByText('测试通知已发送').waitFor();
  assert.equal(monitoring.state.pushes[0].authorization, 'Bearer tk_synthetic_notification');
  assert.equal(monitoring.state.pushes[0].body.topic, 'synthetic-test');
  await monitoringConfig.getByRole('button', {name: '关闭配置'}).click();
  await monitoringConfig.waitFor({state: 'hidden'});
  assert.equal(monitoring.page.url(), subscriptionPageUrl);
  const heldFirstScan = Promise.withResolvers();
  monitoring.state.heldSearches.set('monitor one', heldFirstScan.promise);
  const scansStarted = Promise.all(['monitor one', 'monitor two'].map(name =>
    monitoring.page.waitForRequest(request => request.url() === `${app}/fetch` &&
      new URL(request.postDataJSON().url).searchParams.get('f_search') === name, {timeout: 5000})));
  await refresh.click();
  try {
    await scansStarted;
  } finally {
    monitoring.state.heldSearches.delete('monitor one');
    heldFirstScan.resolve();
  }
  const footer = monitoring.page.locator('.site-footer');
  const repositoryLink = footer.getByRole('link', {name: 'Gallery Lens · E-Hentai 图库搜索与浏览', exact: true});
  await repositoryLink.waitFor();
  assert.equal(await footer.getByRole('link').count(), 1);
  assert.equal(await repositoryLink.getAttribute('href'), 'https://github.com/01Petard/E-Hentai-Fetcher');
  const summary = monitoring.page.locator('.scan-summary').getByText('2 条检查成功，0 条失败，新增 0 个画廊');
  await summary.waitFor();
  assert.deepEqual(await management.getByRole('group', {name: '最近更新', exact: true}).locator('time').allTextContents(),
    ['2026-06-15 08:42', '2026-06-15 08:42']);
  assert.equal(await summary.isVisible(), true);
  assert.equal(monitoring.state.pushes.length, 1);
  monitoring.state.newResult = 99;
  await refresh.click();
  await monitoring.page.getByText('新增摘要已发送').waitFor();
  const entry = inbox.locator('.inbox-entries li').filter({hasText: 'Fixture 99'});
  const cover = entry.locator('.item-image img');
  await cover.scrollIntoViewIfNeeded();
  await monitoring.page.waitForFunction(() => document.querySelector('.inbox-entries img')?.naturalWidth > 0);
  assert.equal(await cover.getAttribute('src'), 'https://ehgt.org/cover/99.svg');
  assert.deepEqual(await management.getByRole('group', {name: '最近更新', exact: true}).locator('time').allTextContents(),
    ['2026-12-01 16:20', '2026-12-01 16:20']);
  assert.equal(await entry.count(), 1);
  assert.deepEqual(monitoring.state.pushes[1].body, {topic: 'synthetic-test', count: 1});
  const entryTitle = entry.getByRole('link', {name: 'Fixture 99', exact: true});
  const unreadWeight = await entryTitle.evaluate(link => Number(getComputedStyle(link).fontWeight));
  const feedFilters = inbox.getByRole('group', {name: '画廊筛选'});
  await feedFilters.getByRole('button', {name: '未查看 1'}).click();
  await entryTitle.waitFor();
  await inbox.getByRole('link', {name: '查看最新画廊'}).click();
  await monitoring.page.getByRole('heading', {name: 'Fixture 99', exact: true}).waitFor();
  const galleryDetailUrl = monitoring.page.url();
  await monitoring.page.getByRole('button', {name: '系统配置', exact: true}).click();
  await monitoringConfig.waitFor();
  await monitoringConfig.getByRole('button', {name: '关闭配置'}).click();
  assert.equal(monitoring.page.url(), galleryDetailUrl);
  await monitoring.page.getByRole('link', {name: '返回订阅中心', exact: true}).waitFor();
  await monitoring.page.locator('.detail-image-link').first().click();
  await monitoring.page.waitForURL(url => url.pathname === '/image');
  const singleImageUrl = monitoring.page.url();
  await monitoring.page.getByRole('button', {name: '系统配置', exact: true}).click();
  await monitoringConfig.waitFor();
  await monitoringConfig.getByRole('button', {name: '关闭配置'}).click();
  assert.equal(monitoring.page.url(), singleImageUrl);
  await monitoring.page.getByRole('link', {name: '返回订阅中心', exact: true}).click();
  await monitoring.page.waitForURL(url => url.pathname === '/subscriptions' && !url.searchParams.has('view'));
  await entryTitle.waitFor();
  assert.equal(await feedFilters.getByRole('button', {name:'未查看 0'}).getAttribute('aria-pressed'),'true');
  await feedFilters.getByRole('button', {name: '全部 1'}).click();
  const readWeight = await entryTitle.evaluate(link => Number(getComputedStyle(link).fontWeight));
  assert.ok(unreadWeight > readWeight);
  await entry.getByRole('button', {name: '标为已查看'}).waitFor({state: 'hidden'});
  await subscription.getByRole('button', {name: '暂停订阅'}).click();
  await subscription.getByRole('button', {name: '恢复订阅'}).waitFor();
  const previousChecks = monitoring.state.requests.filter(url => url.searchParams.get('f_search') === 'monitor two').length;
  const firstSource = inbox.locator('.subscription-list li').filter({hasText: '收藏的搜索'});
  const requestStart = monitoring.state.requests.length;
  await firstSource.getByRole('button', {name: '刷新此订阅'}).click();
  await monitoring.page.getByText('1 条检查成功，0 条失败，新增 0 个画廊').waitFor();
  assert.ok(monitoring.state.requests.length > requestStart);
  assert.ok(monitoring.state.requests.slice(requestStart).every(url => url.searchParams.get('f_search') === 'monitor one'));
  await refresh.waitFor();
  await refresh.click();
  await monitoring.page.getByText('1 条检查成功，0 条失败，新增 0 个画廊').waitFor();
  assert.equal(monitoring.state.requests.filter(url => url.searchParams.get('f_search') === 'monitor two').length, previousChecks);
  await subscription.getByRole('button', {name: '恢复订阅'}).click();
  await subscription.getByRole('button', {name: '暂停订阅'}).waitFor();
  monitoring.state.failedSearches.add('monitor two');
  monitoring.state.newResult = 100;
  monitoring.state.pushStatus = 429;
  await refresh.click();
  await monitoring.page.getByText('1 条检查成功，1 条失败，新增 1 个画廊').waitFor();
  await monitoring.page.getByText('ntfy 已限流，请稍后重试').waitFor();
  monitoring.state.pushStatus = 200;
  await inbox.getByRole('button', {name: '重试发送摘要'}).click();
  await monitoring.page.getByText('新增摘要已发送').waitFor();
  const beforeRetry = monitoring.state.requests.length;
  await subscription.getByRole('button', {name: '重试此订阅'}).click();
  await monitoring.page.getByText('0 条检查成功，1 条失败，新增 0 个画廊').waitFor();
  assert.ok(monitoring.state.requests.length > beforeRetry);
  assert.ok(monitoring.state.requests.slice(beforeRetry).every(url => url.searchParams.get('f_search') === 'monitor two'));
  await monitoring.page.reload();
  await monitoring.page.getByRole('link', {name: '订阅中心，1 个未查看'}).waitFor();
  await entryTitle.waitFor();
  await inbox.getByRole('link', {name: '收藏的搜索', exact: true}).click();
  await monitoring.page.waitForURL(url => url.pathname === '/' && new URL(url.searchParams.get('url')).searchParams.get('f_search') === 'monitor one');
  await monitoring.page.getByRole('link', {name: '返回订阅中心，1 个未查看'}).click();
  await monitoring.page.waitForURL(url => url.pathname === '/subscriptions' && !url.searchParams.has('view'));
  assert.deepEqual(monitoring.state.errors, []);
  await entry.getByRole('button', {name: '删除画廊更新'}).click();
  await entry.waitFor({state: 'detached'});
  await monitoring.page.locator('.page-messages').getByText('已删除画廊更新', {exact: true}).waitFor();
  await monitoring.page.locator('.page-messages').getByRole('button', {name: '撤销'}).click();
  await entryTitle.waitFor();
  assert.equal(await entry.getByRole('button', {name: '标为已查看'}).count(), 0);
  await entry.getByRole('button', {name: '删除画廊更新'}).click();
  await entry.waitFor({state: 'detached'});
  await inbox.getByRole('button', {name: '清空全部'}).click();
  const clearUpdates = monitoring.page.getByRole('dialog', {name: '清空全部画廊更新？'});
  await clearUpdates.waitFor();
  await clearUpdates.getByRole('button', {name: '取消', exact: true}).click();
  await clearUpdates.waitFor({state: 'hidden'});
  await inbox.getByRole('button', {name: '清空全部'}).waitFor();
  await inbox.getByRole('button', {name: '清空全部'}).click();
  await clearUpdates.getByRole('button', {name: '确认清空'}).click();
  await inbox.getByRole('button', {name: '清空全部'}).waitFor({state: 'hidden'});
  monitoring.state.failedSearches.clear();
  await refresh.click();
  await monitoring.page.getByText('2 条检查成功，0 条失败，新增 0 个画廊').waitFor();
  assert.equal(await inbox.locator('.inbox-entries li').count(), 0);
  assert.equal(await inbox.locator('.subscription-list li').count(), 2);
  await monitoring.context.close();

  const filtered = await fixture({viewport: {width: 1280, height: 620}, reducedMotion: 'reduce'});
  const source = 'https://e-hentai.org/?f_search=fixture';
  const otherSource = 'https://e-hentai.org/?f_search=other';
  await filtered.context.addInitScript(({source, otherSource}) => {
    const key = 'gallery-lens.subscription-inbox';
    if (localStorage.getItem(key)) return;
    const entries = Array.from({length: 30}, (_, index) => ({
      id: `/g/${200 + index}/abc/`, title: `Fixture ${200 + index}`,
      url: `https://e-hentai.org/g/${200 + index}/abc/`,
      receivedAt: Date.UTC(2026, 5, index + 1),
      read: false, later: true, tags: ['landscape'], sources: [source],
    }));
    for (const [id, patch] of [
      [240, {tags: ['portrait']}],
      [241, {sources: [otherSource]}],
      [243, {receivedAt: Date.UTC(2025, 5, 1)}],
    ]) {
      entries.push({id: `/g/${id}/abc/`, title: `Fixture ${id}`,
        url: `https://e-hentai.org/g/${id}/abc/`, receivedAt: Date.UTC(2026, 6, 1),
        read: false, later: true, tags: ['landscape'], sources: [source], ...patch});
    }
    const subscriptions = [{url: source, label: '风景'}, {url: otherSource, label: '其他'}]
      .map(item => ({...item, known: [], checkedAt: null, paused: false}));
    localStorage.setItem(key, JSON.stringify({version: 1, entries, subscriptions}));
  }, {source, otherSource});
  await filtered.page.goto(`${app}/subscriptions?view=later&date=2999-01-01&tag=missing-tag`);
  await filtered.page.waitForURL(`${app}/subscriptions`);
  await filtered.page.getByRole('link', {name: 'Fixture 241', exact: true}).waitFor();
  await filtered.page.goto(`${app}/subscriptions?source=${encodeURIComponent(source)}`);
  await filtered.page.getByRole('link', {name: 'Fixture 241', exact: true}).waitFor({state: 'hidden'});
  await filtered.page.getByRole('link', {name: 'Fixture 243', exact: true}).waitFor();
  const latest = filtered.page.getByRole('link', {name: '查看最新画廊'});
  assert.equal(new URL(await latest.getAttribute('href'), app).searchParams.get('url'), galleryUrl(240));
  const older = filtered.page.getByRole('link', {name: 'Fixture 210', exact: true});
  await older.locator('xpath=ancestor::li').getByText('无封面').waitFor();
  const subscriptionBounds = await filtered.page.getByRole('main').boundingBox();
  await older.evaluate(link => link.scrollIntoView({block: 'center'}));
  const scroll = await filtered.page.evaluate(() => Math.round(scrollY));
  assert.ok(scroll > 500);
  await older.click();
  await filtered.page.getByRole('heading', {name: 'Fixture 210', exact: true}).waitFor();
  const detailBounds = await filtered.page.getByRole('main').boundingBox();
  assert.equal(detailBounds.x, subscriptionBounds.x);
  assert.equal(detailBounds.width, subscriptionBounds.width);
  await filtered.page.locator('.detail-image-link').first().click();
  await filtered.page.waitForURL(url => url.pathname === '/image');
  await filtered.page.getByRole('link', {name: /返回订阅中心/}).click();
  await filtered.page.waitForURL(url => url.pathname === '/subscriptions' && url.searchParams.get('source') === source);
  await filtered.page.getByText('来源 · 风景', {exact: true}).waitFor();
  await filtered.page.waitForFunction(y => Math.abs(scrollY - y) < 4, scroll);
  await filtered.page.goto(app);
  await filtered.page.getByRole('heading', {name: '探索你感兴趣的图库'}).waitFor();
  const homeBounds = await filtered.page.getByRole('main').boundingBox();
  assert.equal(homeBounds.x, subscriptionBounds.x);
  assert.equal(homeBounds.width, subscriptionBounds.width);
  assert.deepEqual(filtered.state.errors, []);
  await filtered.context.close();
  console.log('PASS subscription source selection, legacy filter URLs and return scroll after single image');
  const mobileInbox = await fixture({viewport: {width: 360, height: 780}, isMobile: true, hasTouch: true, colorScheme: 'dark'});
  for (const path of ['/debug', '/gallery?url=' + encodeURIComponent(galleryUrl(1))]) {
    await mobileInbox.page.goto(app + path);
    const header = mobileInbox.page.getByRole('navigation', {name: '页面导航'});
    await header.waitFor();
    assert.equal(await header.locator('a,button').count(), 3);
    assert.equal(await header.getByRole('button', {name:'隐私模式'}).count(), 0);
    assert.equal(await header.locator('a[href="/debug"]').count(), 0);
    if (path === '/debug') {
      await mobileInbox.page.locator('form button[type=submit]').first().click();
      await mobileInbox.page.getByRole('heading', {name: 'Fixture 1', exact: true}).waitFor();
      await mobileInbox.page.getByRole('button', {name: '下一页'}).click();
      await mobileInbox.page.getByRole('heading', {name: 'Fixture 26', exact: true}).waitFor();
      assert.equal(await mobileInbox.page.evaluate(() => document.documentElement.scrollWidth), 360);
    }
    await mobileInbox.page.getByRole('link', {name: '订阅中心', exact: true}).waitFor();
    assert.equal(await mobileInbox.page.getByRole('navigation', {name: '页面导航'}).getByText('个人设置').count(), 0);
    await mobileInbox.page.getByRole('button', {name: '系统配置', exact: true}).click();
    const pageSettings = mobileInbox.page.getByRole('dialog', {name: '系统配置'});
    await pageSettings.getByRole('region', {name: '站点与连接设置'}).getByRole('link', {name: '源站个人设置'}).waitFor();
    await pageSettings.getByRole('button', {name: '关闭配置'}).click();
    assert.equal(mobileInbox.page.url(), app + path);
  }
  await mobileInbox.page.getByRole('link', {name: '订阅中心', exact: true}).click();
  await mobileInbox.page.getByRole('heading', {name: '订阅中心', exact: true}).waitFor();
  await mobileInbox.page.evaluate(() => {
    const subscriptions = Array.from({length: 11}, (_, index) => ({
      url: `https://e-hentai.org/?f_search=mobile+${index}`,
      label: index === 0 ? '用于验证窄屏换行与操作对齐的订阅名称'.repeat(3) : `移动端测试 ${index + 1}`,
      checkedAt: Date.UTC(2026, 11, 9, 8, 29),
      limited: index === 0,
      paused: false,
      known: [],
    }));
    localStorage.setItem('gallery-lens.subscription-inbox', JSON.stringify({version: 1, entries: [], subscriptions}));
  });
  await mobileInbox.page.reload();
  const mobileManagement = mobileInbox.page.getByRole('region', {name: '管理订阅'});
  await mobileManagement.getByText('11 条启用').waitFor();
  assert.equal(await mobileManagement.getByText(/e-hentai\.org/).count(), 1);
  const mobileSubscriptions = mobileManagement.locator('.subscription-list li');
  assert.equal(await mobileSubscriptions.count(), 11);
  const mobileLastSubscription = mobileSubscriptions.filter({hasText: '移动端测试 11'});
  await mobileLastSubscription.getByRole('button', {name: '暂停订阅'}).click();
  await mobileLastSubscription.getByRole('button', {name: '恢复订阅'}).waitFor();
  const dimensions = await mobileInbox.page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
    feedBottom: document.querySelector('.inbox-feed').getBoundingClientRect().bottom,
    managementTop: document.querySelector('.inbox-management').getBoundingClientRect().top,
  }));
  assert.equal(dimensions.width, dimensions.scrollWidth);
  assert.ok(dimensions.managementTop > dimensions.feedBottom);
  assert.deepEqual(mobileInbox.state.errors, []);
  await mobileInbox.context.close();
  console.log('PASS subscription timestamps, covers, read weights, legacy URLs, manual deletion, ntfy and mobile layout');

  const catalog = await fixture({viewport: {width: 1280, height: 500}});
  catalog.state.catalogTotal = 53;
  catalog.state.catalogFailures.add('1');
  await catalog.context.addInitScript(() => {
    localStorage.setItem('gallery-lens.gallery-columns', '6');
  });
  await catalog.page.goto(`${app}/gallery?url=${encodeURIComponent(galleryUrl(72))}`);
  const directory = catalog.page.locator('.detail-catalog');
  const tiles = directory.locator('.detail-image-card');
  const seamless = directory.getByRole('switch', {name: '无缝浏览'});
  const tail = directory.locator('.detail-catalog-tail');
  await tiles.nth(19).getByRole('link').waitFor();
  for (const name of ['每页数量', '每行数量']) {
    assert.ok(await directory.getByRole('combobox', {name}).isVisible());
  }
  assert.ok(await seamless.isVisible());
  assert.equal(await seamless.isChecked(), true);
  await tail.evaluate(element => element.scrollIntoView({block: 'end'}));
  await directory.getByRole('button', {name: '重试加载更多图片'}).waitFor();
  assert.equal(await tiles.count(), 20);
  assert.equal(await tiles.nth(0).locator('.detail-image-number').innerText(), '1');
  await directory.getByRole('button', {name: '重试加载更多图片'}).click();
  await tiles.nth(20).getByRole('link').waitFor();
  assert.match(await directory.locator('.detail-catalog-title small').innerText(), /第 1 张到第 40 张/);
  const previous = await tiles.nth(19).boundingBox();
  const following = await tiles.nth(20).boundingBox();
  assert.equal(previous.y, following.y);
  assert.ok(following.x > previous.x);
  await tail.evaluate(element => element.scrollIntoView({block: 'end'}));
  await tiles.nth(52).getByRole('link').waitFor();
  assert.equal(await tail.count(), 0);
  assert.deepEqual(await tiles.locator('.detail-image-number').allTextContents(), Array.from({length: 53}, (_, index) => String(index + 1)));
  assert.match(await directory.locator('.detail-catalog-title small').innerText(), /第 1 张到第 53 张/);
  await seamless.uncheck();
  assert.equal(await tiles.count(), 20);
  assert.match(await directory.locator('.detail-catalog-title small').innerText(), /第 1 张到第 20 张/);
  await directory.getByRole('button', {name: '下一页'}).click();
  await tiles.nth(0).getByRole('link').waitFor();
  assert.equal(await tiles.nth(0).locator('.detail-image-number').innerText(), '21');
  assert.equal(await tiles.count(), 20);
  await directory.getByRole('button', {name: '下一页'}).click();
  await tiles.nth(12).getByRole('link').waitFor();
  assert.equal(await directory.getByRole('button', {name: '下一页'}).isDisabled(), true);
  const comments = catalog.page.locator('.detail-comments');
  const commentSummary = comments.locator('summary');
  if (await comments.getAttribute('open') !== null) await commentSummary.click();
  const commentsButton = directory.getByRole('button', {name: '查看评论'});
  const previousPageButton = directory.getByRole('button', {name: '上一页'});
  assert.ok((await commentsButton.boundingBox()).x < (await previousPageButton.boundingBox()).x);
  await commentsButton.click();
  assert.equal(await commentSummary.evaluate(element => element === document.activeElement), true);
  await comments.locator('.detail-comment-empty').waitFor();
  await previousPageButton.click();
  await tiles.nth(19).getByRole('link').waitFor();
  await catalog.page.reload();
  assert.equal(await seamless.isChecked(), false);
  await seamless.check();
  await directory.getByRole('button', {name: '查看评论'}).click();
  assert.equal(await catalog.page.locator('.detail-comments summary').evaluate(element => element === document.activeElement), true);
  assert.equal(await tiles.count(), 20);
  await tail.getByRole('button', {name: '加载更多图片'}).click();
  await tiles.nth(32).getByRole('link').waitFor();
  assert.equal(await tiles.nth(32).locator('.detail-image-number').innerText(), '53');
  assert.deepEqual(catalog.state.errors, []);
  await catalog.context.close();
  console.log('PASS seamless catalog default, retry, same-row append, end, pagination, persistence and comments shortcut');
} finally {
  try { await browser?.close(); }
  finally { await new Promise(resolve => server.httpServer.close(resolve)); }
}
