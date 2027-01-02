// [INPUT]: 读取地址、配置与隐私偏好。
// [OUTPUT]: 挂载控件提示、全站通知和首页、详情、调试或订阅，并初始化主题、液态背景、标题与订阅封面隐私样式和触屏交互。
// [POS]: Gallery Lens 浏览器入口。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import {enableTooltips} from './lib/tooltips.js';
import {initializeTheme} from './lib/theme.js';
import {preferences, applySavedDisplay, applySavedPreferences, initializeAppState} from './lib/appState.js';
import {createApp, defineAsyncComponent, h, watchEffect} from 'vue';
import {enableTouchPrivacy, privacyMode} from './lib/privacyMode.js';
import PageMessage from './components/PageMessage.vue';
import App from './App.vue';
import {initializeConfiguration} from './lib/configuration.js';
import DetailPage from './components/DetailPage.vue';
import SubscriptionInbox from './components/SubscriptionInbox.vue';
import {subscriptionsHref, subscriptionsPath} from './lib/subscriptionInbox.js';
import {mountSettingsOverlay} from './settingsOverlay.js';
import {dismissBootScreen, startImageReveal} from './lib/pageMotion.js';
import {startLiquidBackground} from './lib/liquidBackground.js';
import './styles/index.css';

enableTooltips();
try { initializeConfiguration(localStorage); } catch { /* Browsing remains available when local storage is unavailable. */ }

watchEffect(() => {
  document.documentElement.classList.toggle('privacy-mode', privacyMode.value);
  document.documentElement.classList.toggle('private-titles', preferences.hidePrivateTitles);
  document.documentElement.classList.toggle('private-inbox', preferences.hidePrivateInbox);
});
enableTouchPrivacy(document);

initializeTheme();
initializeAppState();
applySavedDisplay();
applySavedPreferences();
startLiquidBackground();

const url = new URL(window.location.href);
const legacySubscription = url.pathname === '/inbox' || (url.pathname === '/' && url.searchParams.get('inbox') === '1');
const pages = {
  '/debug': defineAsyncComponent(() => import('./components/DebugPage.vue')),
  '/gallery': DetailPage, '/image': DetailPage, [subscriptionsPath]: SubscriptionInbox,
};
const page = pages[legacySubscription ? subscriptionsPath : url.pathname] ?? App;
if (legacySubscription) history.replaceState(history.state, '', subscriptionsHref() + url.hash);
if (page !== App) mountSettingsOverlay();
startImageReveal();
try {
  createApp({render: () => [h(page), h(PageMessage)]}).mount('#app');
} finally {
  // 挂载异常时也要撤下遮罩，否则整页只有一层底色。
  dismissBootScreen();
}
