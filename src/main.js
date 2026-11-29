// [INPUT]: 读取地址、配置与隐私偏好。
// [OUTPUT]: 挂载首页、详情或订阅，并初始化主题和触屏隐私交互。
// [POS]: Gallery Lens 浏览器入口。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import {initializeTheme} from './lib/theme.js';
import {createApp, watchEffect} from 'vue';
import {enableTouchPrivacy, privacyMode} from './lib/privacyMode.js';
import App from './App.vue';
import {initializeConfiguration} from './lib/configuration.js';
import DetailPage from './components/DetailPage.vue';
import SubscriptionInbox from './components/SubscriptionInbox.vue';
import {subscriptionsHref, subscriptionsPath} from './lib/subscriptionInbox.js';
import {mountSettingsOverlay} from './settingsOverlay.js';
import './styles/style.css';
import './styles/details.css';
import './styles/privacyMode.css';

try { initializeConfiguration(localStorage); } catch { /* Browsing remains available when local storage is unavailable. */ }

watchEffect(() => document.documentElement.classList.toggle('privacy-mode', privacyMode.value));
enableTouchPrivacy(document);

initializeTheme();

const url = new URL(window.location.href);
const legacySubscription = url.pathname === '/inbox' || (url.pathname === '/' && url.searchParams.get('inbox') === '1');
const pages = {'/gallery': DetailPage, '/image': DetailPage, [subscriptionsPath]: SubscriptionInbox};
const page = pages[legacySubscription ? subscriptionsPath : url.pathname] ?? App;
if (legacySubscription) history.replaceState(history.state, '', subscriptionsHref(url.searchParams.get('view')) + url.hash);
if (page !== App) mountSettingsOverlay();
createApp(page).mount('#app');
