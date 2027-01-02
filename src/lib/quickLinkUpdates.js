// [INPUT]: 快捷导航、当前站点、首页搜索缓存与源页发布时间。
// [OUTPUT]: 累计新增画廊编号，打开时交给搜索结果，按近期发布频率生成导航展示顺序。
// [POS]: 首页复用搜索请求检查首屏。本机统计不改写手动顺序。
// [PROTOCOL]: Update this header on change, then check AGENTS.md
import {computed, ref, shallowRef, watch} from 'vue';
import {galleryId, siteModes} from './fusionSearch.js';
import {galleryCacheScopeKey} from './galleryDetails.js';
import {sourceUrl} from './sourceSite.js';
import {subscriptionUrl} from './subscriptionInbox.js';

export const updatesKey = 'gallery-lens.quick-link-updates';
const hour = 3600000;

export function updateActivity(previous, items, viewed, now = Date.now()) {
  const dates = new Map(previous?.dates);
  const newIds = new Set(previous?.newIds);
  let count = previous?.count ?? 0;
  let latest = previous?.latest ?? 0;
  for (const item of items) {
    const id = galleryId(item.url);
    const date = Date.parse(item.published?.slice(0, 16).replace(' ', 'T') + 'Z');
    if (!id || !Number.isFinite(date)) continue;
    // 同一分钟发布的不同画廊分别计数。旧作品重新进入首屏不算新增。
    if (previous && !dates.has(id) && date >= previous.latest && !newIds.has(id)) {
      newIds.add(id);
      count++;
    }
    dates.set(id, date);
    latest = Math.max(latest, date);
  }
  return {dates: [...dates].sort((a, b) => b[1] - a[1]).slice(0, 200),
    latest, count: viewed ? 0 : count, newIds: viewed ? [] : [...newIds], checked: now};
}

export function activityScore(activity, now) {
  // 每过 30 天权重减半，避免历史高产但已停更的链接长期占据前排。
  return activity?.dates.reduce((sum, [, date]) => sum + 2 ** (Math.min(0, date - now) / (30 * 24 * hour)), 0) ?? 0;
}

function keyFor(url, mode) {
  const target = sourceUrl(url, mode === 'ex');
  if (!target || /[?&](next|prev|seek|page)=/.test(target)) return '';
  const query = subscriptionUrl(target);
  return query ? mode + ':' + query : '';
}

export function useQuickLinkUpdates(links, preferences, configured, loader, clock) {
  const cache = shallowRef({});
  const scope = ref('');
  function restore() {
    try {
      scope.value = localStorage.getItem(galleryCacheScopeKey) || '';
      const saved = JSON.parse(localStorage.getItem(updatesKey));
      const entries = saved?.scope === scope.value ? saved.entries : {};
      cache.value = Object.fromEntries(Object.entries(entries).filter(([, item]) =>
        Number.isSafeInteger(item?.count) && Number.isFinite(item.latest) && Number.isFinite(item.checked) &&
        (item.newIds === undefined || (Array.isArray(item.newIds) && item.newIds.every(Number.isSafeInteger))) &&
        Array.isArray(item.dates) && item.dates.every(pair => Array.isArray(pair) && pair.every(Number.isFinite))));
    } catch { cache.value = {}; }
  }
  restore();
  const targets = computed(() => links.value.map(link => ({
    link, key: keyFor(link.url, preferences.siteMode),
  })));
  // 删除链接时一并移除各站点的本机记录，不在配置迁移中携带查询历史。
  watch(links, list => {
    const keys = new Set(list.flatMap(link => siteModes.map(mode => keyFor(link.url, mode))));
    if (!Object.keys(cache.value).some(key => !keys.has(key))) return;
    cache.value = Object.fromEntries(Object.entries(cache.value).filter(([key]) => keys.has(key)));
    persist();
  });
  const ordered = computed(() => {
    if (!preferences.quickLinkSmartSort) return links.value;
    return targets.value.map(({link, key}) => {
      const activity = cache.value[key];
      return {...link, count: activity?.count ?? 0, score: activityScore(activity, clock.value)};
    }).sort((a, b) => b.score - a.score);
  });

  function record(key, items, viewed) {
    if (!preferences.quickLinkSmartSort || !key || !targets.value.some(target => target.key === key)) return;
    const previous = cache.value[key];
    cache.value = {...cache.value, [key]: updateActivity(previous, items, viewed)};
    persist();
    return previous?.newIds;
  }

  function persist() {
    try {
      localStorage.setItem(updatesKey, JSON.stringify({scope: scope.value, entries: cache.value}));
    } catch { /* 本机空间不足时保留本次浏览的统计。 */ }
  }

  function viewed(url, mode, sources) {
    const key = keyFor(url, mode);
    if (key) return record(key, sources.filter(source => keyFor(source.url, mode) === key).flatMap(source => source.page.items), true);
  }

  watch([targets, () => preferences.quickLinkSmartSort, configured, scope], ([list, enabled, ready], _, cleanup) => {
    if (!enabled || !ready || !list.length) return;
    let stopped = false;
    let timer;
    function schedule() {
      clearTimeout(timer);
      if (!document.hidden) timer = setTimeout(check, 1000);
    }
    document.addEventListener('visibilitychange', schedule);
    cleanup(() => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', schedule);
    });
    const mode = preferences.siteMode;
    const queue = new Map(list.filter(item => item.key).map(({key, link}) => [key, link.url]));
    let running = false;
    let retryAfter = 0;
    async function check() {
      if (running || stopped || document.hidden) return;
      running = true;
      let next = Date.now() + hour;
      for (const [key, url] of queue) {
        if (stopped || document.hidden || Date.now() < retryAfter) break;
        const due = (cache.value[key]?.checked || 0) + hour;
        if (due > Date.now()) {
          next = Math.min(next, due);
          continue;
        }
        try {
          const items = [];
          for (const ex of mode === 'fusion' ? [false, true] : [mode === 'ex']) {
            const {result} = await loader.load(sourceUrl(url, ex));
            if (stopped) return;
            items.push(...result.items);
          }
          record(key, items, false);
        } catch (error) {
          if (error.kind === 'ban' || error.kind === 'auth') {
            retryAfter = Date.now() + hour;
            break;
          }
        }
      }
      running = false;
      if (!stopped && !document.hidden) timer = setTimeout(check, Math.max(1000, Math.max(next, retryAfter) - Date.now()));
    }
    schedule();
  }, {immediate: true});
  return {ordered, viewed, restore};
}
