<!--
  [INPUT]: 接收操作后果、按钮文案、可选倒计时与异步确认动作。
  [OUTPUT]: ask 返回取消、备选或确认结果。异步操作失败时保留对话框。
  [POS]: 共用原生模态窗口。优先聚焦安全选项，关闭后归还焦点。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {nextTick, onBeforeUnmount, ref, shallowRef, useId} from 'vue';
import UiIcon from './UiIcon.vue';

const id = useId();
const dialog = ref(null);
const options = shallowRef(null);
const busy = ref(false);
const remaining = ref(0);
let resolve;
let timer;

function finish(choice = 'cancel') {
  if (busy.value) return;
  clearInterval(timer);
  dialog.value?.close();
  options.value = null;
  resolve?.(choice);
  resolve = null;
}

async function ask(config) {
  if (options.value) return 'cancel';
  options.value = config;
  remaining.value = config.delay || 0;
  await nextTick();
  if (!dialog.value || !options.value) return 'cancel';
  dialog.value.showModal();
  if (remaining.value) {
    const deadline = performance.now() + remaining.value * 1000;
    timer = setInterval(() => {
      remaining.value = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
      if (!remaining.value) clearInterval(timer);
    }, 100);
  }
  return new Promise(done => { resolve = done; });
}

async function confirm() {
  if (remaining.value || busy.value) return;
  busy.value = true;
  try {
    if (await options.value.onConfirm?.() === false) return;
  } finally {
    busy.value = false;
  }
  finish('confirm');
}

onBeforeUnmount(() => {
  clearInterval(timer);
  resolve?.('cancel');
});
defineExpose({ask, dismiss: () => finish()});
</script>

<template>
  <Teleport to="body">
    <dialog v-if="options" ref="dialog" class="ui-confirm" :class="{warning: options.warning}"
            :aria-labelledby="id + '-title'" :aria-describedby="id + '-description'" @cancel.prevent="finish()">
      <h2 :id="id + '-title'"><UiIcon :name="options.warning ? 'warning' : 'alert'" :size="21"/>{{ options.title }}</h2>
      <p :id="id + '-description'">{{ options.description }}</p>
      <div class="ui-confirm-actions">
        <button type="button" class="settings-action-button" autofocus :disabled="busy" @click="finish()">{{ options.cancelLabel || '取消' }}</button>
        <button v-if="options.alternate" type="button" class="settings-action-button" :disabled="busy" @click="finish('alternate')">{{ options.alternate }}</button>
        <button type="button" class="settings-action-button" :class="options.warning ? 'is-primary' : 'is-danger'"
                :disabled="remaining > 0 || busy" :aria-busy="busy" @click="confirm">
          {{ options.label }}<template v-if="remaining">（{{ remaining }} 秒）</template>
        </button>
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped>
.ui-confirm {
  width: min(420px, calc(100vw - 32px));
  padding: var(--space-5);
  border: 1px solid var(--border);
  border-radius: var(--radius-4);
  background: var(--surface);
  color: var(--text-primary);
  box-shadow: var(--elevation-3);
}
h2 { display: flex; align-items: center; gap: var(--space-2); font-size: var(--fs-section); margin: 0; }
h2 svg { flex: none; color: var(--text-danger); }
.warning h2 svg { color: var(--semantic-warning-text); }
p { margin: var(--space-3) 0 var(--space-5); color: var(--text-secondary); line-height: var(--lh-reading); overflow-wrap: anywhere; }
.ui-confirm-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--space-2); }
@media (max-width: 480px) {
  .ui-confirm { padding: var(--space-4); }
  .ui-confirm-actions button { flex: 1 0 auto; }
  .ui-confirm-actions:has(:nth-child(3)) button { flex-basis: 100%; }
}
</style>
