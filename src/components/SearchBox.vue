<!--
  [INPUT]: 搜索词、画廊分类位掩码、高级筛选、标签索引与站点模式。
  [OUTPUT]: 提交由 buildSearchUrl 生成的源站搜索地址，供首页搜索与调试页共用。
  [POS]: 置于 search-hero 容器内，复用全站搜索框与高级筛选样式。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {computed, nextTick, ref, watch} from 'vue';
import UiIcon from './UiIcon.vue';
import {galleryCategories, invertCategoryMask, toggleCategoryMask} from '../lib/categoryFilter.js';
import {buildSearchUrl} from '../lib/search.js';

const props = defineProps({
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
const emit = defineEmits(['update:query', 'update:expanded', 'update:categoryMask', 'submit', 'input']);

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

function resetFilters() {
  for (const key of ['f_sh', 'f_sto', 'f_sfl', 'f_sfu', 'f_sft']) props.filters[key] = false;
  for (const key of ['f_spf', 'f_spt', 'f_srdd']) props.filters[key] = '';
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

async function acceptSuggestion(entry) {
  const { start } = activeSearchTerm();
  const colon = entry.key.indexOf(':');
  const replacement = entry.key.includes(' ') && colon >= 0
    ? `${entry.key.slice(0, colon + 1)}"${entry.key.slice(colon + 1)}"`
    : entry.key.includes(' ') ? `"${entry.key}"` : entry.key;
  emit('update:query', `${props.query.slice(0, start)}${replacement}${props.query.slice(searchCaret.value)}`);
  searchCaret.value = start + replacement.length;
  suggestionOpen.value = false;
  await nextTick();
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
  if (!suggestions.value.length) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    selectedSuggestion.value = (selectedSuggestion.value + (event.key === 'ArrowDown' ? 1 : -1) + suggestions.value.length) % suggestions.value.length;
  } else if (event.key === 'Enter' && selectedSuggestion.value >= 0) {
    event.preventDefault();
    acceptSuggestion(suggestions.value[selectedSuggestion.value]);
  } else if (event.key === 'Escape') {
    suggestionOpen.value = false;
  }
}

function submit() {
  inputError.value = '';
  suggestionOpen.value = false;
  try {
    const options = {...props.filters, f_cats: props.categoryMask, advanced: props.expanded || activeConditionCount.value > 0};
    const url = buildSearchUrl(props.query, options, props.useEx, props.extraParameters);
    emit('update:expanded', false);
    emit('submit', url);
  } catch (failure) {
    if (activeFilterCount.value) emit('update:expanded', true);
    inputError.value = failure.message;
    searchInput.value?.focus();
  }
}

watch(() => props.tagSuggestions, enabled => {
  if (!enabled) suggestionOpen.value = false;
});

defineExpose({focus: () => searchInput.value?.focus(), resetFilters, closeSuggestions: () => { suggestionOpen.value = false; }});
</script>

<template>
  <div class="search-controls">
    <form class="search-form" :data-onboarding="onboarding ? 'search' : undefined" @submit.prevent="submit">
      <label class="sr-only" :for="`${idPrefix}-input`">搜索内容</label>
      <UiIcon class="search-icon" name="search" :size="20" />
      <input :id="`${idPrefix}-input`" ref="searchInput" :value="query" role="combobox" aria-autocomplete="list" type="text"
             autocomplete="off" spellcheck="false" :aria-invalid="Boolean(inputError)"
             :aria-describedby="inputError ? `${idPrefix}-validation` : undefined"
             :aria-expanded="Boolean(suggestions.length)" :aria-controls="`${idPrefix}-tag-suggestions`"
             placeholder="输入标题、关键词或标签组合…" @input="searchInputChanged"
             @focus="event => { searchCaret = event.target.selectionStart ?? query.length; suggestionOpen = true; }"
             @click="event => { searchCaret = event.target.selectionStart ?? query.length; }"
             @keydown="searchInputKeydown" @blur="suggestionOpen = false" />
      <div class="search-actions">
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
      <div v-if="suggestions.length" :id="`${idPrefix}-tag-suggestions`" class="tag-suggestions" role="listbox" aria-label="标签联想">
        <button v-for="(entry, index) in suggestions" :key="entry.key" type="button" role="option"
                :aria-selected="selectedSuggestion === index" :class="{ selected: selectedSuggestion === index }"
                @pointerdown.prevent="acceptSuggestion(entry)" @click="suggestionOpen && acceptSuggestion(entry)">
          <span class="suggestion-name"><template v-for="(part, partIndex) in highlighted(entry.name, suggestionQuery())" :key="partIndex"><mark v-if="part.match">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></span>
          <span class="suggestion-key"><template v-for="(part, partIndex) in highlighted(entry.key, activeSearchTerm().text)" :key="partIndex"><mark v-if="part.match">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></span>
        </button>
      </div>
    </form>
  </div>
  <p v-if="inputError" :id="`${idPrefix}-validation`" class="search-validation" role="alert"><UiIcon name="alert" :size="15" />{{ inputError }}</p>
  <div v-show="expanded" :id="`${idPrefix}-advanced-panel`" class="advanced-panel">
    <div class="filter-section category-filter-section">
      <div class="filter-label-row">
        <h2 class="filter-label">画廊类型过滤<em>点击排除对应类型，全部排除等同于不过滤</em></h2>
        <div class="filter-bar">
          <span class="filter-bar-state" :class="{ active: activeFilterCount }" aria-live="polite">{{ activeFilterCount ? `已启用 ${activeFilterCount} 项` : '未启用筛选' }}</span>
          <button class="filter-reset" type="button" :disabled="!activeFilterCount" @click="resetFilters"><UiIcon name="reset" :size="13" />清空</button>
        </div>
      </div>
      <div class="category-bar" role="group" aria-label="画廊类型过滤">
        <button v-for="category in galleryCategories" :key="category.mask" type="button" class="category-chip"
                :data-category="category.name" :aria-pressed="Boolean(categoryMask & category.mask)"
                :title="`${categoryMask & category.mask ? '点击恢复' : '点击过滤'} ${category.name} 画廊 · 掩码 ${category.mask}`"
                @click="emit('update:categoryMask', toggleCategoryMask(categoryMask, category.mask))">{{ category.label }}</button>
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
          <label class="check-row"><input v-model="filters.f_sh" type="checkbox" /><span>只显示已删除图库</span></label>
          <label class="check-row"><input v-model="filters.f_sto" type="checkbox" /><span>只显示有种子的图库</span></label>
        </div>
      </section>
      <section class="filter-section" aria-label="禁用自定义过滤器">
        <h2 class="filter-label">禁用自定义过滤器<em>开启后不生效</em></h2>
        <div class="toggle-grid three">
          <label class="check-row"><input v-model="filters.f_sfl" type="checkbox" /><span>语言</span></label>
          <label class="check-row"><input v-model="filters.f_sfu" type="checkbox" /><span>上传者</span></label>
          <label class="check-row"><input v-model="filters.f_sft" type="checkbox" /><span>标签</span></label>
        </div>
      </section>
    </div>
  </div>
</template>
