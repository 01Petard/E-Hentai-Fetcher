<!--
  [INPUT]: 使用全站通知和 ConfirmDialog。读取当前浏览器的 ntfy 主题及凭据。
  [OUTPUT]: 提示未保存的修改，保存通知配置并发布测试消息。
  [POS]: 系统配置内的订阅通知设置。
  [PROTOCOL]: Update this header on change, then check AGENTS.md
-->
<script setup>
import {reactive, ref} from 'vue';
import {ntfyKey, publishNtfy, readNtfySettings, validateNtfySettings} from '../lib/ntfyNotifications.js';
import {showMessage} from '../lib/pageMessages.js';
import ConfirmDialog from './ConfirmDialog.vue';
import UiIcon from './UiIcon.vue';
import {subscriptionsPath} from '../lib/subscriptionInbox.js';

const settings = ref(readNtfySettings(localStorage));
const draft = reactive({topic: settings.value.topic, enabled: settings.value.enabled, token: ''});
const busy = ref(false);
const confirmation = ref(null);

function currentDraft(token = draft.token || settings.value.token) {
  return {topic: draft.topic, enabled: draft.enabled, token};
}

async function save(clearToken = false) {
  if (clearToken && await confirmation.value.ask({
    title: '清理访问令牌？', label: '确认清理',
    description: '将保存当前通知设置并删除本机令牌。此操作无法撤销，受保护的主题需要重新填写令牌。',
  }) !== 'confirm') return;
  try {
    const value = currentDraft(clearToken ? '' : undefined);
    const next = value.enabled || value.topic || value.token ? validateNtfySettings(value) : value;
    localStorage.setItem(ntfyKey, JSON.stringify(next));
    settings.value = next;
    draft.token = '';
    showMessage('ntfy', clearToken ? '已清理访问令牌' : '通知设置已保存');
  } catch (failure) { showMessage('ntfy', failure.message, 'error'); }
}

async function sendTest() {
  if (busy.value) return;
  busy.value = true;
  try {
    await publishNtfy(currentDraft(), {count: 0, click: new URL(subscriptionsPath, location.origin).href});
    showMessage('ntfy', '测试通知已发送');
  } catch (failure) { showMessage('ntfy', failure.message, 'error'); }
  finally { busy.value = false; }
}
</script>

<template>
  <ConfirmDialog ref="confirmation"/>
  <section class="cookie-settings ntfy-settings" aria-labelledby="ntfy-settings-title">
    <h3 id="ntfy-settings-title">ntfy 浏览器通知</h3>
    <p>在 <a href="https://ntfy.sh/app" target="_blank" rel="noopener noreferrer">ntfy 网页</a>订阅同一主题并允许桌面通知。摘要只包含新增数量。</p>
    <form class="ntfy-form" @submit.prevent="save()">
      <label class="ntfy-enabled"><input v-model="draft.enabled" type="checkbox" /> 有新增时发送摘要</label>
      <label for="ntfy-topic">ntfy.sh 主题</label>
      <input id="ntfy-topic" v-model.trim="draft.topic" type="text" spellcheck="false" maxlength="64" />
      <label for="ntfy-token">访问令牌（可选）</label>
      <input id="ntfy-token" v-model.trim="draft.token" type="password" autocomplete="off" aria-describedby="ntfy-token-hint" />
      <p id="ntfy-token-hint" class="form-hint"><UiIcon name="lock" :size="14" /> 令牌保存在当前浏览器，保存后不会回显。</p>
      <p v-if="draft.token || draft.topic !== settings.topic || draft.enabled !== settings.enabled" class="draft-note">有未保存的更改</p>
      <div class="dialog-actions">
        <span><span class="status-light" :class="{active: settings.enabled}"></span>{{ settings.enabled ? '摘要已启用' : '摘要已关闭' }}</span>
        <div>
          <button v-if="settings.token" class="settings-action-button is-destructive" type="button" :disabled="busy" @click="save(true)">清理令牌</button>
          <button class="settings-action-button" type="button" :disabled="busy" :aria-busy="busy" @click="sendTest">{{ busy ? '发送中…' : '发送测试通知' }}</button>
          <button class="settings-action-button is-primary" type="submit" :disabled="busy">保存通知设置</button>
        </div>
      </div>
    </form>
  </section>
</template>

<style scoped>
.settings-category .ntfy-settings { border-top: 0; padding-top: 0; }
.ntfy-form { display: grid; gap: var(--space-2); }
.ntfy-form :is(p, .dialog-actions) { margin-block: 0; }
.ntfy-form :is(input[type='text'], input[type='password']) { width: 100%; min-height: 38px; padding: var(--space-2) var(--space-3); border: 1px solid var(--border); border-radius: var(--radius-3); background: var(--surface); color: var(--text-primary); font: inherit; }
.ntfy-enabled { display: flex; align-items: center; gap: var(--space-2); }
</style>
