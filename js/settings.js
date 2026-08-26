// 应用设置（localStorage 持久化）：主题 / 背景图 / MiMo 识别
const KEY = 'jizhang_settings_v1';

const DEFAULTS = {
  theme: 'auto',      // auto | light | dark
  bgImage: null,      // base64 dataURL 背景图
  mimoApiKey: '',     // 小米 MiMo 平台 API Key
};

export function getSettings() {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) || '{}')) };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(patch) {
  const next = { ...getSettings(), ...patch };
  localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

// 当前是否深色（auto 时跟随系统）
export function isDark() {
  const s = getSettings();
  if (s.theme === 'dark') return true;
  if (s.theme === 'light') return false;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

// 应用主题：给 <html> 设 data-theme，并同步状态栏色
export function applyTheme() {
  const dark = isDark();
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#111318' : '#10b981');
}

// 应用背景图：设置 body 上的 CSS 变量
export function applyBackground() {
  const s = getSettings();
  const body = document.body;
  if (s.bgImage) {
    body.classList.add('has-bg');
    body.style.setProperty('--bg-img', `url("${s.bgImage}")`);
  } else {
    body.classList.remove('has-bg');
    body.style.removeProperty('--bg-img');
  }
}

export function applyAll() {
  applyTheme();
  applyBackground();
}

// 监听系统主题变化（auto 模式实时跟随）
export function watchSystemTheme() {
  if (!window.matchMedia) return;
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const onChange = () => {
    if (getSettings().theme === 'auto') applyTheme();
  };
  if (mq.addEventListener) mq.addEventListener('change', onChange);
  else if (mq.addListener) mq.addListener(onChange);
}
