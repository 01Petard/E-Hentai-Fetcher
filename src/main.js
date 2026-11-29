// [INPUT]: 读取地址、配置与隐私偏好。
// [OUTPUT]: 挂载首页或详情，并初始化主题和触屏隐私交互。
// [POS]: Gallery Lens 浏览器入口。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import {initializeTheme} from './lib/theme.js';
import {createApp, watchEffect} from 'vue';
import {enableTouchPrivacy, privacyMode} from './lib/privacyMode.js';
import App from './App.vue';
import {initializeConfiguration} from './lib/configuration.js';
import DetailPage from './components/DetailPage.vue';
import './styles/style.css';
import './styles/details.css';
import './styles/privacyMode.css';

try { initializeConfiguration(localStorage); } catch { /* Browsing remains available when local storage is unavailable. */ }

watchEffect(() => document.documentElement.classList.toggle('privacy-mode', privacyMode.value));
enableTouchPrivacy(document);

initializeTheme();

createApp(['/gallery', '/image'].includes(window.location.pathname) ? DetailPage : App).mount('#app');
