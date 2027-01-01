<!--
  [INPUT]: 搜索历史偏好、搜索词、画廊分类位掩码、高级筛选、标签索引与站点模式。
  [OUTPUT]: 恢复本机历史，编辑标签和条件，提交由 buildSearchUrl 生成的源站搜索地址，供首页搜索与调试页共用。
  [POS]: 置于 search-hero 容器内，复用全站搜索框与高级筛选样式。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {computed, nextTick, ref, watch} from 'vue';
import {sourceOrigin} from '../lib/sourceSite.js';
import {preferences} from '../lib/appState.js';
import {addSearchHistory, historyKey, readSearchHistory} from '../lib/searchHistory.js';
import {siteModeLabels} from '../lib/fusionSearch.js';
import {parseSearchHandoff} from '../lib/searchHandoff.js';
import UiIcon from './UiIcon.vue';
import {galleryCategories, invertCategoryMask, toggleCategoryMask} from '../lib/categoryFilter.js';
import {buildSearchUrl} from '../lib/search.js';

const props = defineProps({
  mode: String, mini: Boolean,
  query: {type: String, default: ''},
  filters: {type: Object, required: true},
  categoryMask: {type: Number, default: 0},
  expanded: {type: Boolean, default: false},
  tagIndex: {type: Array, default: () => []},
  tagSuggestions: {type: Boolean, default: true},
  useEx: {type: Boolean, default: false},
  extraParameters: {type: Array, default: () => []},
  loading: {type: Boolean, default: false},
  submitLabel: {type: String, default: '开始搜索'},
  loadingLabel: {type: String, default: '搜索中…'},
  onboarding: {type: Boolean, default: false},
  idPrefix: {type: String, default: 'search'},
});
const emit = defineEmits(['update:query', 'update:expanded', 'update:categoryMask', 'submit', 'input', 'restore', 'save', 'subscribe', 'dirty']);

const inputError = ref('');
const suggestionOpen = ref(false);
const selectedSuggestion = ref(-1);
const searchCaret = ref(0);
const searchInput = ref(null);
const excludedCategoryCount = computed(() => {
  let mask = props.categoryMask & 1023;
  let count = 0;
  while (mask) { count += mask & 1; mask >>= 1; }
  return count;
});
const activeConditionCount = computed(() => [props.filters.f_sh, props.filters.f_sto, props.filters.f_sfl, props.filters.f_sfu, props.filters.f_sft,
  props.filters.f_spf.trim(), props.filters.f_spt.trim(), props.filters.f_srdd].filter(Boolean).length);
const activeFilterCount = computed(() => activeConditionCount.value + excludedCategoryCount.value);
/** 最低评分：与原站的 f_srdd 取值一一对应，空字符串表示不限。 */
const ratingOptions = [
  { value: '', label: '不限' },
  { value: '2', label: '2★' },
  { value: '3', label: '3★' },
  { value: '4', label: '4★' },
  { value: '5', label: '5★' },
];

const history = ref([]);
const historyVisible = computed(() => props.mode && preferences.searchHistory && !preferences.privacyMode && !props.query && suggestionOpen.value && history.value.length);
const rangeMinimum = computed(() => Math.max(Number(props.filters.f_spf) + 20, Math.ceil(Number(props.filters.f_spf) * 1.25)));
const rangeError = computed(() => {
  const {f_spf: min, f_spt: max} = props.filters;
  if ([min, max].some(v => v && (!/^\d{1,4}$/.test(v) || !Number(v)))) return '页数须为 1 至 9999 的整数';
  if (!min || !max || Number(max) >= rangeMinimum.value) return '';
  return rangeMinimum.value > 9999 ? '请降低最少页数，最高不能超过 9999 页' : '最多页数至少需要填写 ' + rangeMinimum.value + ' 页';
});
const chips = computed(() => {
  const f = props.filters;
  const labels = {f_sh:'仅已删除', f_sto:'仅有种子', f_sfl:'忽略语言过滤', f_sfu:'忽略上传者过滤', f_sft:'忽略标签过滤', f_srdd:'评分 ≥ ' + f.f_srdd};
  const entries = Object.keys(labels).filter(key => f[key]).map(key => ({key, label: labels[key]}));
  if (f.f_spf || f.f_spt) entries.push({key:'pages', label:(f.f_spf || '1') + '–' + (f.f_spt || '不限') + ' 页'});
  if (excludedCategoryCount.value) entries.push({key:'categories', label:'排除 ' + excludedCategoryCount.value + ' 类'});
  return entries;
});
const categoryNotice = ref('');
async function focusChip(key) {
  emit('update:expanded',true);
  await nextTick();
  const group = key === 'categories' ? '.category-bar' : key === 'pages' ? '.range-field' : key === 'f_srdd' ? '.rating-seg' : '.toggle-grid';
  const panel = document.getElementById(props.idPrefix + '-advanced-panel');
  const control = panel.querySelector('[data-filter="' + key + '"]') || panel.querySelector(group + ' :is(input,button)');
  control?.focus({preventScroll:true});
  control?.scrollIntoView({block:'nearest'});
}
function toggleCategory(mask) {
  categoryNotice.value = (props.categoryMask ^ mask) === 1023 ? '已恢复全部分类' : '';
  emit('update:categoryMask', toggleCategoryMask(props.categoryMask, mask));
}
function expandSearch() {
  emit('update:expanded',true);
  window.scrollTo({top:0,behavior:'instant'});
  nextTick(() => searchInput.value.focus());
}
function focusSearch(event) {
  searchCaret.value = event.target.selectionStart ?? props.query.length;
  suggestionOpen.value = true;
  if (props.mode && preferences.searchHistory && !preferences.privacyMode) history.value = readSearchHistory();
}
function writeHistory(entries) {
  history.value = entries;
  try { localStorage.setItem(historyKey, JSON.stringify(entries)); } catch { inputError.value = '无法保存本机搜索历史'; }
}
function historyAction(item, action) {
  if (action === 'restore') {
    writeHistory(addSearchHistory(history.value,item.url,item.mode));
    suggestionOpen.value = false;
  }
  emit(action, item);
}
function describe(item) {
  const {searchText, categoryMask, filters: f, pathname} = parseSearchHandoff(item.url);
  return [searchText || (pathname === '/' ? '分类搜索' : pathname), categoryMask && '排除 ' + galleryCategories.filter(c => c.mask & categoryMask).map(c => c.label).join('、'),
    f.f_srdd && f.f_srdd + '★', f.f_sto && '有种子', f.f_sh && '已删除', (f.f_spf || f.f_spt) && (f.f_spf || 1) + '–' + (f.f_spt || '不限') + ' 页',
    f.f_sfl && '忽略语言', f.f_sfu && '忽略上传者', f.f_sft && '忽略标签'].filter(Boolean).join(' · ');
}
async function relax(key) {
  if (key === 'categories') emit('update:categoryMask', 0);
  else if (key === 'pages') props.filters.f_spf = props.filters.f_spt = '';
  else if (key) props.filters[key] = key === 'f_srdd' ? '' : false;
  else resetFilters();
  await nextTick();
  if (!props.query.trim() && !activeFilterCount.value && !props.extraParameters.some(([key]) => key !== 'f_cats')) emit('submit', sourceOrigin(props.useEx) + '/');
  else submit();
}

function resetFilters() {
  for (const key of ['f_sh', 'f_sto', 'f_sfl', 'f_sfu', 'f_sft']) props.filters[key] = false;
  for (const key of ['f_spf', 'f_spt', 'f_srdd']) props.filters[key] = '';
  categoryNotice.value = '';
  if (props.categoryMask) emit('update:categoryMask', 0);
  inputError.value = '';
  suggestionOpen.value = false;
}

function activeSearchTerm() {
  const before = props.query.slice(0, searchCaret.value);
  const segmentStart = Math.max(before.lastIndexOf(';'), before.lastIndexOf(',')) + 1;
  const segment = before.slice(segmentStart);
  const namespaced = /(?:^|\s)([a-z]{1,4}:(?:"[^"]*|[^;]*))$/i.exec(segment);
  const token = namespaced?.[1] || /\S+$/.exec(segment)?.[0] || '';
  const start = before.length - token.length;
  return { start, text: token.replace(/^([a-z]{1,4}):"?/i, '$1:').replace(/^"/, '').trim() };
}

const suggestions = computed(() => {
  if (!props.tagSuggestions || !suggestionOpen.value) return [];
  const { text } = activeSearchTerm();
  const query = text.toLowerCase();
  if (query.length < 2) return [];
  const separator = query.indexOf(':');
  const namespace = separator >= 0 ? query.slice(0, separator + 1) : '';
  const needle = separator >= 0 ? query.slice(separator + 1) : query;
  if (!needle) return [];
  const matches = [];
  for (const entry of props.tagIndex) {
    if (namespace && !entry.keyLower.startsWith(namespace)) continue;
    const english = namespace ? entry.keyLower.slice(namespace.length) : entry.keyLower;
    const englishIndex = english.indexOf(needle);
    const chineseIndex = entry.nameLower.indexOf(needle);
    if (englishIndex < 0 && chineseIndex < 0) continue;
    const score = englishIndex === 0 ? 0 : chineseIndex === 0 ? 1 : englishIndex >= 0 ? 2 : 3;
    matches.push({ ...entry, score });
    if (matches.length > 160) {
      matches.sort((a, b) => a.score - b.score || a.key.length - b.key.length);
      matches.length = 40;
    }
  }
  return matches.sort((a, b) => a.score - b.score || a.key.length - b.key.length).slice(0, 8);
});

function highlighted(text, query) {
  const needle = query.toLowerCase();
  const at = text.toLowerCase().indexOf(needle);
  if (!needle || at < 0) return [{ text, match: false }];
  return [
    { text: text.slice(0, at), match: false },
    { text: text.slice(at, at + needle.length), match: true },
    { text: text.slice(at + needle.length), match: false },
  ].filter(part => part.text);
}

function suggestionQuery() {
  const text = activeSearchTerm().text;
  return text.includes(':') ? text.slice(text.indexOf(':') + 1) : text;
}

async function acceptSuggestion(entry, exclude = false, action = '') {
  const start = action ? props.query.length : activeSearchTerm().start;
  const colon = entry.key.indexOf(':');
  const replacement = entry.key.includes(' ') && colon >= 0
    ? `${entry.key.slice(0, colon + 1)}"${entry.key.slice(colon + 1)}"`
    : entry.key.includes(' ') ? `"${entry.key}"` : entry.key;
  const token = (exclude ? '-' : '') + replacement;
  const prefix = action === 'only' ? '' : props.query.slice(0, start).replace(/-$/, '');
  const suffix = action ? '' : props.query.slice(searchCaret.value);
  const pattern = new RegExp('(^|\\s)-?' + replacement.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=\\s|$)', 'gi');
  const clean = text => text.replace(pattern, '$1');
  const before = clean(prefix).trim();
  const value = [before, token, clean(suffix).trim()].filter(Boolean).join(' ');
  emit('update:query', value);
  emit('input');
  searchCaret.value = before.length + (before ? 1 : 0) + token.length;
  suggestionOpen.value = false;
  await nextTick();
  if (action) {
    if (action === 'only') { resetFilters(); await nextTick(); }
    submit();
    return;
  }
  searchInput.value?.focus();
  searchInput.value?.setSelectionRange(searchCaret.value, searchCaret.value);
}

function searchInputChanged(event) {
  emit('update:query', event.target.value);
  emit('input');
  inputError.value = '';
  searchCaret.value = event.target.selectionStart ?? props.query.length;
  suggestionOpen.value = true;
  selectedSuggestion.value = -1;
}

function searchInputKeydown(event) {
  if (event.isComposing) return;
  if (event.key === 'Escape') { suggestionOpen.value = false; return; }
  if (!suggestions.value.length) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    selectedSuggestion.value = (selectedSuggestion.value + (event.key === 'ArrowDown' ? 1 : -1) + suggestions.value.length) % suggestions.value.length;
  } else if (event.key === 'Enter' && (selectedSuggestion.value >= 0 || event.shiftKey)) {
    event.preventDefault();
    acceptSuggestion(suggestions.value[Math.max(0,selectedSuggestion.value)], event.shiftKey);
  }
}

function submit() {
  inputError.value = '';
  suggestionOpen.value = false;
  try {
    const options = {...props.filters, f_cats: props.categoryMask, advanced: props.expanded || activeConditionCount.value > 0};
    const url = buildSearchUrl(props.query, options, props.useEx, props.extraParameters);
    emit('update:expanded', false);
    if (props.mode && preferences.searchHistory && !preferences.privacyMode) {
      writeHistory(addSearchHistory(readSearchHistory(), url, props.mode));
    }
    emit('submit', url);
  } catch (failure) {
    if (activeFilterCount.value) emit('update:expanded', true);
    if (rangeError.value) { focusChip('pages'); return; }
    inputError.value = failure.message;
    searchInput.value?.focus();
  }
}

watch(() => props.tagSuggestions, enabled => {
  if (!enabled) suggestionOpen.value = false;
});

const signature = computed(() => JSON.stringify([props.query, props.categoryMask, props.filters]));
let submitted = '';
function commit() { submitted = signature.value; emit('dirty', false); }
watch(signature, value => emit('dirty', Boolean(submitted && value !== submitted)), {immediate: true});
defineExpose({commit, submit, relax, tag: (key, action) => acceptSuggestion({key}, action === 'exclude', action), focus: () => searchInput.value?.focus(), resetFilters, closeSuggestions: () => { suggestionOpen.value = false; }});
</script>

<template>
  <Teleport to="body">
    <form v-if="mini" class="mini-query" @submit.prevent="submit">
      <small>{{ siteModeLabels[mode] }}</small>
      <input aria-label="快速修改搜索" :value="query" placeholder="搜索图库" @input="emit('update:query',$event.target.value); emit('input')" />
      <button type="button" @click="expandSearch">筛选 {{ activeFilterCount || '' }}</button>
      <button type="submit" :disabled="loading" aria-label="执行快速搜索"><UiIcon name="search" :size="16"/></button>
    </form>
  </Teleport>
  <div class="search-controls">
    <form class="search-form" :data-onboarding="onboarding ? 'search' : undefined" @submit.prevent="submit">
      <label class="sr-only" :for="`${idPrefix}-input`">搜索内容</label>
      <UiIcon class="search-icon" name="search" :size="20" />
      <input :id="`${idPrefix}-input`" ref="searchInput" :value="query" role="combobox" aria-autocomplete="list" type="text"
             autocomplete="off" spellcheck="false" :aria-invalid="Boolean(inputError)"
             :aria-describedby="inputError ? `${idPrefix}-validation` : undefined"
             :aria-expanded="Boolean(suggestions.length)" :aria-controls="`${idPrefix}-tag-suggestions`"
             placeholder="输入标题、关键词或标签组合…" @input="searchInputChanged"
             @focus="focusSearch"
             @click="event => { searchCaret = event.target.selectionStart ?? query.length; }"
             @keydown="searchInputKeydown" @blur="!$event.relatedTarget?.closest('.history-list') && (suggestionOpen = false)" />
      <div class="search-actions">
        <button v-if="query" type="button" class="plain-action" aria-label="清空关键词" @click="emit('update:query', ''); emit('input'); searchInput.focus(); suggestionOpen = true">×</button>
        <button aria-label="高级筛选" class="advanced-toggle" type="button"
                :data-onboarding="onboarding ? 'filters' : undefined" :aria-expanded="expanded"
                :aria-controls="`${idPrefix}-advanced-panel`" @click="emit('update:expanded', !expanded)">
          <UiIcon name="filter" :size="16" /><span class="search-caption">高级筛选</span>
          <span v-if="activeFilterCount" class="filter-count">{{ activeFilterCount }}</span>
          <UiIcon class="advanced-chevron" :class="{ open: expanded }" name="chevron-down" :size="14" />
        </button>
        <button type="submit" class="primary-button" :disabled="loading"
                :aria-label="loading ? loadingLabel : submitLabel">
          <span class="search-caption">{{ loading ? loadingLabel : submitLabel }}</span> <UiIcon name="arrow-right" :size="17" />
        </button>
      </div>
      <div v-if="historyVisible" class="history-list" @mousedown.prevent @focusout="!$event.relatedTarget?.closest('.history-list') && (suggestionOpen = false)">
        <div><strong>最近搜索</strong><button type="button" @click="writeHistory([])">清空历史</button></div>
        <div v-for="item in history" :key="item.mode + item.url">
          <button type="button" class="history-query" :title="describe(item)" @click="historyAction(item, 'restore')">{{ siteModeLabels[item.mode] }} · {{ describe(item) }}</button>
          <button type="button" @click="historyAction(item, 'save')">保存</button>
          <button type="button" @click="historyAction(item, 'subscribe')">订阅</button>
          <button type="button" aria-label="删除此条历史" @click="writeHistory(history.filter(row => row !== item))">×</button>
        </div>
      </div>
      <div v-if="suggestions.length" :id="`${idPrefix}-tag-suggestions`" class="tag-suggestions" role="listbox" aria-label="标签联想">
        <div v-for="(entry, index) in suggestions" :key="entry.key" class="suggestion-row"><button type="button" role="option"
                :aria-selected="selectedSuggestion === index" :class="{ selected: selectedSuggestion === index }"
                @pointerdown.prevent="acceptSuggestion(entry)" @click="suggestionOpen && acceptSuggestion(entry)">
          <span class="suggestion-name"><small v-if="query.includes(entry.key)">已添加 · </small><template v-for="(part, partIndex) in highlighted(entry.name, suggestionQuery())" :key="partIndex"><mark v-if="part.match">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></span>
          <span class="suggestion-key"><template v-for="(part, partIndex) in highlighted(entry.key, activeSearchTerm().text)" :key="partIndex"><mark v-if="part.match">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></span>
        </button>
        <button type="button" :aria-label="'排除 ' + entry.key" @pointerdown.prevent="acceptSuggestion(entry, true)" @click="suggestionOpen && acceptSuggestion(entry, true)">排除</button></div>
      </div>
    </form>
  </div>
  <div v-if="!expanded && chips.length" class="filter-chips">
    <span v-for="chip in chips" :key="chip.key"><button type="button" @click="focusChip(chip.key)">{{ chip.label }}</button><button type="button" :aria-label="'移除' + chip.label" @click="relax(chip.key)">×</button></span>
    <button type="button" @click="relax()">清空筛选</button>
    <button type="button" @click="emit('update:query', ''); relax()">重置全部</button>
  </div>
  <p v-if="inputError" :id="`${idPrefix}-validation`" class="search-validation" role="alert"><UiIcon name="alert" :size="15" />{{ inputError }}</p>
  <div v-show="expanded" :id="`${idPrefix}-advanced-panel`" class="advanced-panel">
    <div class="filter-section category-filter-section">
      <div class="filter-label-row">
        <h2 class="filter-label">画廊类型过滤<em>点击排除，全部排除时恢复全部分类</em></h2>
        <div class="filter-bar">
          <span v-if="categoryMask || categoryNotice" class="category-state">{{ categoryMask ? '保留 ' + (10 - excludedCategoryCount) + ' 类，排除 ' + excludedCategoryCount + ' 类' : categoryNotice }}</span>
          <span class="filter-bar-state" :class="{ active: activeFilterCount }" aria-live="polite">{{ activeFilterCount ? `已启用 ${activeFilterCount} 项` : '未启用筛选' }}</span>
          <button class="filter-reset" type="button" :disabled="!activeFilterCount" @click="resetFilters"><UiIcon name="reset" :size="13" />清空</button>
        </div>
      </div>
      <div class="category-bar" role="group" aria-label="画廊类型过滤">
        <span v-for="category in galleryCategories" :key="category.mask" class="category-option"><button type="button" class="category-chip"
                :data-category="category.name" :aria-pressed="Boolean(categoryMask & category.mask)"
                :title="`${categoryMask & category.mask ? '点击恢复' : '点击过滤'} ${category.name} 画廊`"
                @click="toggleCategory(category.mask)">{{ category.label }}</button>
          <button type="button" class="only-type" :aria-label="'仅看 ' + category.label" @click="categoryNotice = ''; emit('update:categoryMask', invertCategoryMask(category.mask))">仅看</button></span>
        <button class="filter-reset category-invert" type="button" :disabled="!categoryMask" title="反转画廊类型的排除状态" @click="emit('update:categoryMask', invertCategoryMask(categoryMask))"><UiIcon name="swap" :size="13" />反选</button>
      </div>
    </div>
    <div class="filter-body">
      <section class="filter-section" aria-label="页数范围">
        <h2 class="filter-label">页数范围<em title="1–9999 页；同时填写需相差至少 20 页，且最小值不超过最大值的 80%。">相差 ≥ 20 页</em></h2>
        <div class="range-field">
          <label><input v-model="filters.f_spf" type="text" inputmode="numeric" maxlength="4" placeholder="最少" aria-label="最少页数" /></label>
          <span class="range-divider" aria-hidden="true">—</span>
          <label><input v-model="filters.f_spt" type="text" inputmode="numeric" maxlength="4" placeholder="最多" aria-label="最多页数" /></label>
        </div>
        <p v-if="rangeError" class="form-error" role="alert">{{ rangeError }} <button v-if="rangeError.startsWith('最多')" type="button" class="plain-action" @click="filters.f_spt = String(rangeMinimum)">使用 {{ rangeMinimum }} 页</button></p>
      </section>
      <section class="filter-section" aria-label="最低评分">
        <h2 class="filter-label">最低评分</h2>
        <div class="rating-seg" role="group" aria-label="最低评分">
          <button v-for="option in ratingOptions" :key="option.value" type="button" :aria-pressed="filters.f_srdd === option.value" @click="filters.f_srdd = option.value">{{ option.label }}</button>
        </div>
      </section>
      <section class="filter-section" aria-label="内容条件">
        <h2 class="filter-label">内容条件</h2>
        <div class="toggle-grid two">
          <label class="check-row"><input data-filter="f_sh" v-model="filters.f_sh" type="checkbox" /><span>只显示已删除图库</span></label>
          <label class="check-row"><input data-filter="f_sto" v-model="filters.f_sto" type="checkbox" /><span>只显示有种子的图库</span></label>
        </div>
      </section>
      <section class="filter-section" aria-label="禁用自定义过滤器">
        <h2 class="filter-label">禁用自定义过滤器<em>开启后不生效</em></h2>
        <div class="toggle-grid three">
          <label class="check-row"><input data-filter="f_sfl" v-model="filters.f_sfl" type="checkbox" /><span>语言</span></label>
          <label class="check-row"><input data-filter="f_sfu" v-model="filters.f_sfu" type="checkbox" /><span>上传者</span></label>
          <label class="check-row"><input data-filter="f_sft" v-model="filters.f_sft" type="checkbox" /><span>标签</span></label>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.mini-query { position:fixed; top:64px; left:50%; transform:translateX(-50%); z-index:45; width:min(600px,92vw); display:flex; align-items:center; gap:8px; background:var(--paper-0); color:var(--text-secondary); border:1px solid var(--border); border-radius:10px; box-shadow:0 4px 20px #0002; padding:6px 12px; }
.mini-query input { min-width:0; flex:1; background:none; border:0; color:var(--ink-900); font-size:16px; }
.mini-query button { border:0; background:transparent; padding:6px; color:var(--interaction); white-space:nowrap; cursor:pointer; }

.history-list { position:absolute; inset:calc(100% + 6px) 0 auto; z-index:80; max-height:min(44vh,380px); overflow:auto; background:var(--paper-0); border:1px solid var(--border); box-shadow:0 10px 28px #0002; padding:8px 12px; border-radius:10px; font-size:var(--fs-caption); }
.history-list > div,.filter-chips,.filter-chips span,.suggestion-row,.category-option { display:flex; align-items:center; gap:6px; }
.history-list > div { justify-content:space-between; padding:3px 0; }
.history-list button,.plain-action,.filter-chips button,.only-type { border:0; background:transparent; color:var(--interaction); cursor:pointer; font:inherit; padding:5px; white-space:nowrap; }
.history-list .history-query { flex:1; overflow:hidden; text-overflow:ellipsis; text-align:left; color:var(--ink-900); }
.history-list > div:hover,.filter-chips span { background:var(--paper-1); border-radius:6px; }
.filter-chips { margin-top:8px; flex-wrap:wrap; font-size:var(--fs-caption); }
.suggestion-row > button:first-child { min-width:0; flex:1; }
.suggestion-row > button:last-child { width:auto; color:var(--interaction); }
.category-option { gap:0; }
.category-option .only-type { font-size:11px; padding:5px 4px; }
.category-chip[aria-pressed=true] { text-decoration:line-through; }
@media (max-width:760px) {
  .category-state { font-size:11px; }
  .filter-bar { flex-wrap:wrap; }
  .filter-chips { margin-top:3px; gap:2px; }
  .filter-chips button { padding:3px; }
}
</style>
