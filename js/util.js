// 工具函数
export const fmtMoney = (n) => {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  const neg = v < 0;
  const abs = Math.abs(v);
  return (neg ? '-' : '') + abs.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

export const pad = (n) => String(n).padStart(2, '0');

export const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const nowTime = () => {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

// 'YYYY-M-D' 或 'YYYY-MM-DD' -> Date（本地）
export const parseDate = (str) => {
  if (!str) return new Date();
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

// 月份 'YYYY-M' 或 'YYYY-MM'
export const monthOf = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;

export const currentMonth = () => monthOf(new Date());

// 某月第一天
export const monthStart = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1);
};

// 某月天数
export const daysInMonth = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m, 0).getDate();
};

// 日期中文显示 '2024年5月3日'
export const fmtDateZh = (str) => {
  const d = parseDate(str);
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
};

export const fmtDateShort = (str) => {
  const d = parseDate(str);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
};

export const fmtMonthZh = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return `${y}年${m}月`;
};

// 周几
export const weekdayZh = (str) => {
  const wd = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return wd[parseDate(str).getDay()];
};

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// 简易 ID 生成，用于默认数据
export const sid = () => Math.random().toString(36).slice(2, 10);

export const WEEKDAYS_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

// 数字输入过滤：保留两位小数
export const sanitizeMoney = (str) => {
  let s = str.replace(/[^\d.]/g, '');
  const parts = s.split('.');
  if (parts.length > 1) {
    s = parts[0] + '.' + parts.slice(1).join('').slice(0, 2);
  }
  return s;
};

export const debounce = (fn, ms = 300) => {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
};

// HTML 转义：所有用户可控文本进入 innerHTML 前必须经过此函数，防 XSS 注入
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- 卡片式选择器（ac-entry） ----------
// 生成 HTML：原生 select 透明覆盖在卡片上，点击卡片任意处弹出系统选项，外观统一
// options: [{ value, icon, label }]
export function acSelectHtml(id, options, selected, extraClass = '') {
  const sel = options.find((o) => o.value === selected) || options[0] || { icon: '▫️', label: '请选择' };
  return `
    <div class="ac-entry ${extraClass}">
      <span class="ae-ico">${sel.icon || '▫️'}</span>
      <span class="ae-name">${esc(sel.label)}</span>
      <span class="ae-caret">›</span>
      <select id="${id}">
        ${options.map((o) => `<option value="${esc(o.value)}" ${o.value === selected ? 'selected' : ''}>${esc(o.icon ? o.icon + ' ' + o.label : o.label)}</option>`).join('')}
      </select>
    </div>`;
}
// 绑定卡片式选择器：change 时同步图标/名称。返回 update 函数供外部手动刷新显示
export function bindAcSelect(id, options) {
  const select = document.getElementById(id);
  if (!select) return null;
  const entry = select.closest('.ac-entry');
  const ico = entry ? entry.querySelector('.ae-ico') : null;
  const name = entry ? entry.querySelector('.ae-name') : null;
  const update = () => {
    const opt = options.find((o) => o.value === select.value) || options[0];
    if (!opt) return;
    if (ico) ico.textContent = opt.icon || '▫️';
    if (name) name.textContent = esc(opt.label);
  };
  if (!select.__acBound) {
    select.addEventListener('change', update);
    select.__acBound = true;
  }
  update();
  return update;
}

// ---------- 最近使用分类（localStorage 持久化） ----------
const REC_KEY = 'jizhang_recent_cats';
// 读取最近使用分类：{ type: [categoryId, ...] }，最新在前
export function getRecentCatIds(type, limit = 8) {
  try {
    const all = JSON.parse(localStorage.getItem(REC_KEY) || '{}');
    const list = all[type] || [];
    return list.slice(0, limit);
  } catch { return []; }
}
// 记录一次分类使用，最新放最前，去重
export function touchRecentCat(type, categoryId) {
  if (!categoryId) return;
  try {
    const all = JSON.parse(localStorage.getItem(REC_KEY) || '{}');
    const list = (all[type] || []).filter((id) => id !== categoryId);
    list.unshift(categoryId);
    all[type] = list.slice(0, 12);
    localStorage.setItem(REC_KEY, JSON.stringify(all));
  } catch { /* ignore */ }
}
