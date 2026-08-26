// 记账本 —— 本地记账应用（数据不上传云端）
import * as db from './db.js';
import * as store from './store.js';
import { ensureDefaults } from './defaults.js';
import { fmtMoney, todayStr, nowTime, uid, pad, parseDate, currentMonth, monthOf, fmtMonthZh, fmtDateZh, fmtDateShort, weekdayZh, sanitizeMoney, getRecentCatIds, touchRecentCat, esc } from './util.js';
import * as charts from './charts.js';
import { applyAll, watchSystemTheme } from './settings.js';
import { renderHome } from './views/home.js';
import { renderList } from './views/list.js';
import { renderStats } from './views/stats.js';
import { renderMore, openLedgersManager } from './views/more.js';

const content = document.getElementById('content');
const topbarTitle = document.getElementById('topbar-title');
const topbarActions = document.getElementById('topbar-actions');

let currentTab = 'home';
let editState = null; // 正在编辑的账单
let currentTemplate = null; // 当前记账使用的模板
let currentRecordCat = null; // 当前记账表单选中的分类 id
let currentRecordAttach = null; // 当前记账表单选中的凭证图片

// ---------- 全局状态 ----------
export const state = {
  accounts: [],
  categories: [],
  txCache: [], // 全部账单，内存缓存
  templates: [], // 记账模板
  ledgers: [], // 账本
  month: currentMonth(), // 当前查看的月份
};

// 当前账本 id（localStorage 持久化）
const BOOK_KEY = 'jizhang_current_book';
export function getCurrentBookId() {
  return localStorage.getItem(BOOK_KEY) || (state.ledgers[0] ? state.ledgers[0].id : '');
}
export function setCurrentBook(id) {
  if (id) localStorage.setItem(BOOK_KEY, id);
}
export function currentBookName() {
  const b = state.ledgers.find((x) => x.id === getCurrentBookId());
  return b ? b.name : (state.ledgers[0] ? state.ledgers[0].name : '账本');
}
// 当前账本的账单
export function bookTx() {
  const bid = getCurrentBookId();
  return bid ? state.txCache.filter((t) => t.bookId === bid) : state.txCache;
}

// PWA 安装事件状态（在 init 时尽早捕获）
export const install = {
  deferredPrompt: null,
  canInstall: false,
};

export function setupInstallCapture() {
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  install.isIOS = isIOS;
  // 桌面/Android Chrome 通过 beforeinstallprompt 判断
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    install.deferredPrompt = e;
    install.canInstall = true;
    const hook = document.getElementById('install-hook');
    if (hook) renderInstallHookInto(hook);
  });
  // iOS 没有该事件，直接标记为可安装
  if (isIOS) {
    install.canInstall = true;
  }
}

export async function refreshData() {
  state.accounts = await store.listAccounts();
  state.categories = await store.listCategories();
  state.txCache = await store.listTransactions();
  state.templates = await store.listTemplates();
  state.ledgers = await store.listLedgers();
  state.txCache.sort((a, b) => (b.date + (b.time || '')) < (a.date + (a.time || '')) ? -1 : 1);
}

export function currentAccountMap() {
  const m = {};
  state.accounts.forEach((a) => { m[a.id] = a; });
  return m;
}
export function currentCatMap() {
  const m = {};
  state.categories.forEach((c) => { m[c.id] = c; });
  return m;
}

// ---------- Tab 切换 ----------
// 主 tab 列表（用于 URL hash 路由）
const TAB_IDS = ['home', 'list', 'stats', 'more'];

export function switchTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.tab-btn[data-tab]').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  document.querySelectorAll('.tab-fab').forEach((b) => b.classList.toggle('active', false));
  render();
  // 把当前 tab 写入 URL hash，刷新后能回到当前页（不新增历史记录）
  const target = TAB_IDS.includes(tab) ? `#${tab}` : '#home';
  if (location.hash !== target) history.replaceState(null, '', target);
}

function render() {
  if (currentTab === 'home') renderHome();
  else if (currentTab === 'list') renderList();
  else if (currentTab === 'stats') renderStats();
  else if (currentTab === 'more') renderMore();
}

// ---------- 账本切换 ----------
// 顶栏右侧显示当前账本，点击弹出账本列表
export function renderBookSwitch() {
  const box = document.getElementById('topbar-actions');
  if (!box) return;
  const book = state.ledgers.find((b) => b.id === getCurrentBookId()) || state.ledgers[0];
  box.innerHTML = `
    <button class="book-chip" id="book-chip">
      <span>${book ? esc(book.icon + ' ' + book.name) : '📒 账本'}</span>
      <span class="book-caret">▾</span>
    </button>`;
  document.getElementById('book-chip').addEventListener('click', openBookSwitcher);
}

function openBookSwitcher() {
  const overlay = document.getElementById('book-overlay');
  const body = document.getElementById('book-body');
  const curId = getCurrentBookId();
  const icons = ['📒', '🏠', '✈️', '💼', '🎓', '👨‍👩‍👧', '🛍️', '💰'];
  let icon = icons[state.ledgers.length % icons.length];

  const renderList = () => {
    // 各账本账单数
    const counts = {};
    state.txCache.forEach((t) => { const k = t.bookId || ''; counts[k] = (counts[k] || 0) + 1; });
    body.innerHTML = `
      <div class="book-list">
        ${state.ledgers.map((b) => `
          <button class="book-item ${b.id === curId ? 'active' : ''}" data-id="${b.id}">
            <span class="book-ico" style="background:${(b.color || '#10b981')}">${b.icon}</span>
            <span class="book-name">
              <span class="bn-title">${esc(b.name)}</span>
              <span class="bn-sub">${counts[b.id] || 0} 笔账单</span>
            </span>
            ${b.id === curId ? '<span class="book-check">✓</span>' : ''}
          </button>`).join('')}
      </div>
      <div class="book-add">
        <div class="book-add-ico" data-icon>${icon}</div>
        <input class="input" id="new-book-name" placeholder="新账本名称" maxlength="12">
        <button class="btn book-add-btn" id="new-book-btn">新建</button>
      </div>
    `;

    body.querySelector('[data-icon]').addEventListener('click', () => {
      const cur = icons.indexOf(icon);
      icon = icons[(cur + 1) % icons.length];
      body.querySelector('[data-icon]').textContent = icon;
    });

    body.querySelectorAll('.book-item').forEach((item) => {
      item.addEventListener('click', async () => {
        const id = item.dataset.id;
        setCurrentBook(id);
        overlay.hidden = true;
        document.body.style.overflow = '';
        renderBookSwitch();
        render();
        toast(`已切换到「${currentBookName()}」`);
      });
    });

    document.getElementById('new-book-btn').addEventListener('click', async () => {
      const name = document.getElementById('new-book-name').value.trim();
      if (!name) { toast('请输入账本名称'); return; }
      const led = { id: uid(), name, icon, color: '#10b981', sort: state.ledgers.length + 1, createdAt: Date.now() };
      await store.saveLedger(led);
      await refreshData();
      setCurrentBook(led.id);
      overlay.hidden = true;
      document.body.style.overflow = '';
      renderBookSwitch();
      render();
      toast('账本已创建并切换');
    });
  };

  overlay.hidden = false;
  document.body.style.overflow = 'hidden';
  renderList();
}

document.getElementById('book-close').addEventListener('click', () => {
  document.getElementById('book-overlay').hidden = true;
  document.body.style.overflow = '';
});
document.getElementById('book-overlay').addEventListener('click', (e) => {
  if (e.target === document.getElementById('book-overlay')) {
    document.getElementById('book-overlay').hidden = true;
    document.body.style.overflow = '';
  }
});
document.getElementById('book-manage').addEventListener('click', () => {
  document.getElementById('book-overlay').hidden = true;
  document.body.style.overflow = '';
  switchTab('more');
  setTimeout(() => openLedgersManager(), 100);
});

// ---------- 图片凭证查看器 ----------
export function openImageViewer(dataUrl) {
  const overlay = document.getElementById('imgviewer-overlay');
  document.getElementById('imgviewer-img').src = dataUrl;
  overlay.hidden = false;
  document.body.style.overflow = 'hidden';
}
function closeImageViewer() {
  document.getElementById('imgviewer-overlay').hidden = true;
  document.body.style.overflow = '';
}
document.getElementById('imgviewer-close').addEventListener('click', closeImageViewer);
document.getElementById('imgviewer-overlay').addEventListener('click', (e) => {
  if (e.target === document.getElementById('imgviewer-overlay')) closeImageViewer();
});

// ---------- 通用操作菜单 ----------
function closeActionMenu() {
  document.getElementById('action-overlay').hidden = true;
  document.body.style.overflow = '';
}
document.getElementById('action-close').addEventListener('click', closeActionMenu);
document.getElementById('action-overlay').addEventListener('click', (e) => {
  if (e.target === document.getElementById('action-overlay')) closeActionMenu();
});
export function openActionMenu({ title = '', items = [] }) {
  const overlay = document.getElementById('action-overlay');
  const titleEl = document.getElementById('action-title');
  const body = document.getElementById('action-body');
  titleEl.textContent = title;
  body.innerHTML = `<div class="action-menu">${items.map((it) =>
    `<button class="action-item ${it.danger ? 'danger' : ''}" data-k="${it.key}">${it.icon || ''} ${esc(it.label)}</button>`).join('')}</div>`;
  body.querySelectorAll('.action-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      closeActionMenu();
      const it = items.find((x) => x.key === btn.dataset.k);
      if (it && it.onTap) it.onTap();
    });
  });
  overlay.hidden = false;
  document.body.style.overflow = 'hidden';
}

// ---------- Toast ----------
let toastTimer;
export function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2000);
}

// ---------- 记账弹层 ----------
const overlay = document.getElementById('record-overlay');
const sheetBody = document.getElementById('record-body');
const sheetTitle = document.getElementById('record-title');

export function openRecord(editTx, template) {
  editState = editTx || null;
  sheetTitle.textContent = editTx ? '编辑账单' : (template ? template.name || '记一笔' : '记一笔');
  buildRecordForm(editTx, template || null);
  overlay.hidden = false;
  document.body.style.overflow = 'hidden';
  setTimeout(() => {
    const amt = document.getElementById('amount-input');
    if (amt) amt.focus();
  }, 250);
}

export function closeRecord() {
  overlay.hidden = true;
  document.body.style.overflow = '';
  editState = null;
  currentTemplate = null;
  currentRecordAttach = null;
}

document.getElementById('record-close').addEventListener('click', closeRecord);
document.getElementById('record-overlay').addEventListener('click', (e) => {
  if (e.target === overlay) closeRecord();
});

// 根据类型分类返回模板图标
function getTemplateIcon(type, categoryId) {
  if (type === 'income') return '💰';
  const cat = state.categories.find((c) => c.id === categoryId);
  return cat ? cat.icon : '📦';
}

// 记账表单
function buildRecordForm(editTx, template) {
  currentTemplate = template || null;
  let type = editTx ? editTx.type : template ? template.type : 'expense';
  let amount = editTx ? String(editTx.amount) : template ? String(template.amount || '') : '';
  let categoryId = editTx ? editTx.categoryId : template ? template.categoryId : null;
  currentRecordCat = categoryId;
  let parentNavId = ''; // 当前展示二级分类时所属的一级分类 id（仅导航用）
  let accountId = editTx ? editTx.accountId : template ? (template.accountId || (state.accounts[0] ? state.accounts[0].id : 'default')) : (state.accounts[0] ? state.accounts[0].id : 'default');
  let toAccountId = editTx ? (editTx.toAccountId || '') : '';
  let date = editTx ? editTx.date : todayStr();
  let time = editTx ? (editTx.time || nowTime()) : nowTime();
  let note = editTx ? (editTx.note || '') : template ? (template.note || '') : '';
  let tags = editTx ? (editTx.tags || []) : (template ? (template.tags || []) : []);
  let attach = editTx ? (editTx.attach || null) : null;
  currentRecordAttach = attach;

  const render = () => {
    // 上级分类：编辑时若选中二级分类，按钮显示二级分类；否则按当前 categoryId 显示
    sheetBody.innerHTML = `
      <div class="type-switch" id="type-switch">
        <button class="${type === 'expense' ? 'active' : ''}" data-t="expense">支出</button>
        <button class="${type === 'income' ? 'active' : ''}" data-t="income">收入</button>
        <button class="${type === 'transfer' ? 'active' : ''}" data-t="transfer">转账</button>
      </div>

      <div class="scan-row">
        <button class="btn ghost" id="btn-scan" style="width:auto;padding:8px 14px;font-size:13px">📷 拍照识别</button>
        <span class="hint" style="margin:0">拍票据/账单，自动填金额和分类</span>
        <input type="file" id="scan-file" accept="image/*" capture="environment" style="display:none">
      </div>

      <div class="field" id="attach-field">
        <label>凭证图片</label>
        <div class="scan-row" style="margin-bottom:0">
          <button class="btn ghost" id="btn-attach" style="width:auto;padding:8px 14px;font-size:13px">🖼️ 添加凭证</button>
          <span class="hint" style="margin:0">${attach ? '已添加，可更换或移除' : '拍一张小票/收据留作凭证'}</span>
          <input type="file" id="attach-file" accept="image/*" capture="environment" style="display:none">
        </div>
        <div class="attach-preview" id="attach-preview">
          ${attach ? `<div class="attach-thumb" id="attach-thumb"><img src="${attach}" alt="凭证"><button class="attach-x" id="attach-x" type="button">✕</button></div>` : ''}
        </div>
      </div>

      <div class="amount-input-wrap">
        <span class="yen">¥</span>
        <input class="amount-input" id="amount-input" type="tel" inputmode="decimal" placeholder="0.00" value="${amount}">
      </div>

      <div id="cat-area"></div>

      <div class="select-row" id="acct-row"></div>

      <div class="field">
        <label>日期与时间</label>
        <div class="select-row">
          <input class="input" type="date" id="f-date" value="${date}">
          <input class="input" type="time" id="f-time" value="${time}">
        </div>
      </div>

      <div class="field">
        <label>备注</label>
        <textarea id="f-note" placeholder="添加备注…">${esc(note)}</textarea>
      </div>

      <div class="field">
        <label>标签 <small style="font-weight:400;color:var(--text-3)">用空格或逗号分隔，如：午餐 外卖</small></label>
        <input class="input" id="f-tags" placeholder="添加标签…" value="${esc(tags.join(' '))}">
      </div>
      ${type !== 'transfer' ? `
      <button class="btn ghost btn-save-template" id="btn-template" style="margin-top:4px">☆ 存为记账模板</button>` : ''}
    `;

    // 拍照识别
    const scanBtn = sheetBody.querySelector('#btn-scan');
    const scanFile = sheetBody.querySelector('#scan-file');
    if (scanBtn && scanFile) {
      scanBtn.addEventListener('click', () => scanFile.click());
      scanFile.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        try {
          toast('识别中…');
          const { compressImage, recognizeReceipt } = await import('./mimo.js');
          const dataUrl = await compressImage(file);
          const result = await recognizeReceipt(dataUrl);
          // 回填表单
          amount = result.amount > 0 ? String(result.amount) : amount;
          type = result.type;
          note = result.note || note;
          if (result.date) date = result.date;
          if (Array.isArray(result.tags) && result.tags.length) tags = result.tags;
          // 尝试匹配分类
          if (result.category && type !== 'transfer') {
            const match = state.categories.find((c) => c.type === type && (c.name === result.category || (c.parentId && c.name === result.category)));
            const match2 = state.categories.find((c) => c.type === type && c.name === result.category);
            const picked = match || match2;
            if (picked) {
              categoryId = picked.id;
              currentRecordCat = picked.id;
            }
          }
          render();
          toast('识别完成，请核对后保存');
        } catch (err) {
          toast(err.message || '识别失败');
        }
      });
    }

    // 凭证图片
    const attachBtn = sheetBody.querySelector('#btn-attach');
    const attachFile = sheetBody.querySelector('#attach-file');
    if (attachBtn && attachFile) {
      const renderPreview = () => {
        const box = document.getElementById('attach-preview');
        if (attach) {
          box.innerHTML = `<div class="attach-thumb"><img src="${attach}" alt="凭证"><button class="attach-x" type="button">✕</button></div>`;
          box.querySelector('.attach-thumb').addEventListener('click', (e) => {
            if (e.target.classList.contains('attach-x')) { attach = null; currentRecordAttach = null; renderPreview(); return; }
            openImageViewer(attach);
          });
        } else {
          box.innerHTML = '';
        }
      };
      attachBtn.addEventListener('click', () => attachFile.click());
      attachFile.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        try {
          const { compressImage } = await import('./mimo.js');
          attach = await compressImage(file, 1280, 0.8);
          currentRecordAttach = attach;
          renderPreview();
          toast('凭证已添加');
        } catch (err) {
          toast('图片处理失败：' + err.message);
        }
      });
      renderPreview();
    }

    // 存为模板
    const tplBtn = sheetBody.querySelector('#btn-template');
    if (tplBtn) {
      tplBtn.addEventListener('click', async () => {
        if (editState) { toast('编辑账单时不能存模板'); return; }
        const amt = parseFloat((document.getElementById('amount-input') || { value: '' }).value);
        if (!amt || amt <= 0) { toast('请先填写有效金额再存为模板'); return; }
        const activeCat = document.querySelector('#cat-area .cat-cell.active');
        const cid = activeCat ? activeCat.dataset.id : null;
        const name = (document.getElementById('f-note') ? document.getElementById('f-note').value.trim() : '') || '快捷账单';
        const fAcc = document.getElementById('f-account');
        const tpl = {
          id: uid(),
          name,
          icon: getTemplateIcon(type, cid),
          type,
          amount: Math.round(amt * 100) / 100,
          categoryId: cid,
          accountId: fAcc ? fAcc.value : (state.accounts[0] ? state.accounts[0].id : ''),
          note: (document.getElementById('f-note') ? document.getElementById('f-note').value.trim() : ''),
          sort: 999,
        };
        await store.saveTemplate(tpl);
        toast('已保存为模板');
      });
    }

    // 类型切换
    sheetBody.querySelector('#type-switch').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      type = b.dataset.t;
      if (type === 'transfer' && amount === '') amount = '';
      // 切换类型后重置分类选择（支出/收入分类不同）
      categoryId = null;
      currentRecordCat = null;
      parentNavId = '';
      render();
      document.getElementById('amount-input').focus();
    });

    // 金额输入过滤
    const amtInput = document.getElementById('amount-input');
    amtInput.addEventListener('input', (e) => {
      e.target.value = sanitizeMoney(e.target.value);
      amount = e.target.value;
    });

    // 分类入口（点击弹出全屏分类选择器）
    const catArea = document.getElementById('cat-area');
    if (type === 'transfer') {
      catArea.innerHTML = '';
    } else {
      const selC = state.categories.find((c) => c.id === categoryId);
      const selName = selC ? selC.name : '选择分类';
      const selIcon = selC ? selC.icon : '🗂️';
      const selColor = selC ? selC.color : '#9ca3af';
      catArea.innerHTML = `
        <div class="field">
          <label>分类</label>
          <button class="cat-entry" id="cat-entry">
            <span class="ce-ico" style="background:${selColor}22">${selIcon}</span>
            <span class="ce-name">${esc(selName)}</span>
            <span class="ce-caret">›</span>
          </button>
        </div>`;
      // 点击入口 -> 打开全屏分类选择器
      catArea.querySelector('#cat-entry').addEventListener('click', () => {
        openCategoryPicker(type, categoryId, (pickedId) => {
          categoryId = pickedId;
          currentRecordCat = pickedId;
          parentNavId = '';
          touchRecentCat(type, pickedId);
          render();
        });
        /* 原内嵌逻辑退出 */
      });
    }

    // 账户区
    const acctRow = document.getElementById('acct-row');
    const accOpts = state.accounts.map((a) => `<option value="${esc(a.id)}">${a.icon} ${esc(a.name)}</option>`).join('');
    const renderAccountEntry = (id, selectId, label) => {
      const acc = state.accounts.find((a) => a.id === id) || state.accounts[0] || { icon: '💳', name: '默认账户' };
      return `
        <div class="field" style="margin-bottom:0;flex:1">
          <label>${label}</label>
          <div class="ac-entry">
            <span class="ae-ico" id="${selectId}-ico">${acc.icon}</span>
            <span class="ae-name" id="${selectId}-name">${esc(acc.name)}</span>
            <span class="ae-caret">›</span>
            <select id="${selectId}">${accOpts}</select>
          </div>
        </div>`;
    };
    const updateAccountEntry = (selectId, id) => {
      const acc = state.accounts.find((a) => a.id === id) || state.accounts[0] || { icon: '💳', name: '默认账户' };
      const ico = document.getElementById(`${selectId}-ico`);
      const name = document.getElementById(`${selectId}-name`);
      if (ico) ico.textContent = acc.icon;
      if (name) name.textContent = acc.name;
    };
    if (type === 'transfer') {
      const fromId = accountId || (state.accounts[0] ? state.accounts[0].id : 'default');
      const toId = toAccountId || (state.accounts[1] ? state.accounts[1].id : 'default');
      acctRow.innerHTML = `
        <div class="select-row">
          ${renderAccountEntry(fromId, 'f-from', '转出账户')}
          ${renderAccountEntry(toId, 'f-to', '转入账户')}
        </div>`;
      const from = document.getElementById('f-from');
      const to = document.getElementById('f-to');
      from.value = fromId;
      to.value = toId;
      // 防止相同账户
      const fix = () => {
        if (from.value === to.value) {
          const other = state.accounts.find((a) => a.id !== from.value);
          if (other) to.value = other.id;
        }
      };
      from.addEventListener('change', () => { accountId = from.value; fix(); updateAccountEntry('f-from', from.value); });
      to.addEventListener('change', () => { toAccountId = to.value; fix(); updateAccountEntry('f-to', to.value); });
    } else {
      acctRow.innerHTML = `
        <div class="field" style="margin-bottom:0">
          <label>账户</label>
          <div class="ac-entry">
            <span class="ae-ico" id="f-account-ico">${(state.accounts.find((a) => a.id === accountId) || state.accounts[0] || { icon: '💳' }).icon}</span>
            <span class="ae-name" id="f-account-name">${esc((state.accounts.find((a) => a.id === accountId) || state.accounts[0] || { name: '默认账户' }).name)}</span>
            <span class="ae-caret">›</span>
            <select id="f-account">${accOpts}</select>
          </div>
        </div>`;
      const sel = document.getElementById('f-account');
      sel.value = accountId;
      sel.addEventListener('change', () => {
        accountId = sel.value;
        updateAccountEntry('f-account', accountId);
      });
    }

    document.getElementById('f-date').addEventListener('change', (e) => { date = e.target.value; });
    document.getElementById('f-time').addEventListener('change', (e) => { time = e.target.value; });
    document.getElementById('f-note').addEventListener('input', (e) => { note = e.target.value; });
    const tagsInput = document.getElementById('f-tags');
    if (tagsInput) tagsInput.addEventListener('input', (e) => { tags = e.target.value.split(/[\s,，]+/).filter(Boolean); });
  };

  render();
}

// 保存账单
document.getElementById('record-save').addEventListener('click', async () => {
  const amt = parseFloat((document.getElementById('amount-input') || { value: '' }).value);
  if (!amt || amt <= 0) { toast('请输入有效金额'); return; }
  const date = document.getElementById('f-date') ? document.getElementById('f-date').value : todayStr();
  const time = document.getElementById('f-time') ? document.getElementById('f-time').value : nowTime();
  const note = document.getElementById('f-note') ? document.getElementById('f-note').value.trim() : '';
  const tagsVal = document.getElementById('f-tags') ? document.getElementById('f-tags').value : '';
  const tags = tagsVal.split(/[\s,，]+/).filter(Boolean);

  let type = 'expense';
  const activeType = document.querySelector('#type-switch button.active');
  if (activeType) type = activeType.dataset.t;

  let categoryId = currentRecordCat;
  if (type === 'transfer') categoryId = null;

  let accountId = 'default';
  const fAcc = document.getElementById('f-account');
  if (fAcc) accountId = fAcc.value;
  let toAccountId = '';
  const fTo = document.getElementById('f-to');
  if (fTo) toAccountId = fTo.value;

  const tx = {
    id: editState ? editState.id : uid(),
    type,
    amount: Math.round(amt * 100) / 100,
    categoryId,
    accountId,
    toAccountId,
    bookId: getCurrentBookId() || null,
    date,
    time,
    note,
    tags,
    attach: currentRecordAttach,
    createdAt: editState ? editState.createdAt : Date.now(),
  };
  await store.saveTransaction(tx);
  // 记录最近使用分类（并把一级分类也记为最近，便于下次直接找到）
  if (categoryId && type !== 'transfer') {
    const selCat = state.categories.find((c) => c.id === categoryId);
    if (selCat) {
      touchRecentCat(type, selCat.id);
      if (selCat.parentId) touchRecentCat(type, selCat.parentId);
    }
  }
  await refreshData();
  closeRecord();
  toast('已保存');
  render();
});

// ---------- 全屏分类选择器 ----------
let catPickerState = null; // { type, selectedId, onPick, activeLeft }
function openCategoryPicker(type, selectedId, onPick) {
  catPickerState = { type, selectedId, onPick, activeLeft: 'recent' };
  buildCatPicker();
  const overlay = document.getElementById('catpicker-overlay');
  overlay.hidden = false;
  document.body.style.overflow = 'hidden';
}

function closeCatPicker() {
  const overlay = document.getElementById('catpicker-overlay');
  overlay.hidden = true;
  document.body.style.overflow = '';
  catPickerState = null;
}

function buildCatPicker() {
  const selectedId = catPickerState.selectedId;
  const body = document.getElementById('catpicker-body');
  const curType = catPickerState.type;
  const parents = state.categories.filter((c) => c.type === curType && !c.parentId);
  const subOf = (pid) => state.categories.filter((c) => c.type === curType && c.parentId === pid);

  // 当前左侧选中的项：'recent' 表示最近使用；否则为一级分类 id
  let activeLeft = catPickerState.activeLeft;
  if (!activeLeft) {
    if (selectedId) {
      const selCat = state.categories.find((c) => c.id === selectedId);
      activeLeft = selCat ? (selCat.parentId || selCat.id) : (parents[0] ? parents[0].id : 'recent');
    } else {
      activeLeft = 'recent';
    }
    catPickerState.activeLeft = activeLeft;
  }

  // 右侧内容（根据需要更新）
  function renderRight() {
    const sel = catPickerState.selectedId;
    const aL = catPickerState.activeLeft === 'recent' ? 'recent' : catPickerState.activeLeft;
    let rightHtml;
    if (aL === 'recent') {
      const recentIds = getRecentCatIds(catPickerState.type, 12);
      const recentCats = recentIds.map((id) => state.categories.find((c) => c.id === id)).filter(Boolean);
      rightHtml = `
        <div class="cp-right-head"><span class="crh-ico">🔥</span><span class="crh-name">最近使用</span></div>
        <div class="cp-grid">
          ${recentCats.length ? recentCats.map((s) => `
            <div class="cp-cell ${s.id === sel ? 'selected' : ''}" data-cat="${s.id}">
              <span class="cp-ico" style="background:${s.color}22">${s.icon}</span>
              <span class="cp-name">${esc(s.name)}</span>
            </div>`).join('') : '<div class="cp-empty">暂无最近使用</div>'}
        </div>`;
    } else {
      const curParent = parents.find((p) => p.id === aL);
      const subs = curParent ? subOf(curParent.id) : [];
      rightHtml = curParent ? `
        <div class="cp-right-head">
          <span class="crh-ico" style="background:${curParent.color}22">${curParent.icon}</span>
          <span class="crh-name">${esc(curParent.name)}</span>
        </div>
        <div class="cp-grid">
          <div class="cp-cell ${sel === curParent.id ? 'selected' : ''}" data-cat="${curParent.id}">
            <span class="cp-ico" style="background:${curParent.color}22">${curParent.icon}</span>
            <span class="cp-name">${esc(curParent.name)}</span>
          </div>
          ${subs.map((s) => `
            <div class="cp-cell ${s.id === sel ? 'selected' : ''}" data-cat="${s.id}">
              <span class="cp-ico" style="background:${s.color}22">${s.icon}</span>
              <span class="cp-name">${esc(s.name)}</span>
            </div>`).join('')}
        </div>` : '<div class="cp-empty">暂无分类</div>';
    }
    const right = body.querySelector('#cp-right');
    right.innerHTML = rightHtml;
    // 绑定右侧选中
    right.querySelectorAll('.cp-cell[data-cat]').forEach((cell) => {
      cell.addEventListener('click', () => {
        catPickerState.onPick(cell.dataset.cat);
        closeCatPicker();
      });
    });
  }

  // 更新左侧高亮
  function renderLeftActive() {
    const aL = catPickerState.activeLeft;
    body.querySelectorAll('.cp-parent[data-parent]').forEach((item) => {
      item.classList.toggle('active', item.dataset.parent === aL);
    });
  }

  // 构建初始骨架
  const parentListHtml = parents.map((p) => `
    <div class="cp-parent" data-parent="${p.id}">
      <span class="cpp-name">${esc(p.name)}</span>
    </div>`).join('');

  body.innerHTML = `
    <div class="catpicker-tabs" id="cp-tabs">
      <button class="${curType === 'expense' ? 'active' : ''}" data-t="expense">支出</button>
      <button class="${curType === 'income' ? 'active' : ''}" data-t="income">收入</button>
    </div>
    <div class="cp-split">
      <div class="cp-left" id="cp-left">
        <div class="cp-parent" data-parent="recent">
          <span class="cpp-name">最近使用</span>
        </div>
        ${parentListHtml}
      </div>
      <div class="cp-right" id="cp-right"></div>
    </div>
    <button class="cp-add" id="cp-add">＋ 添加分类</button>
  `;

  // 左侧点击（只切高亮 + 更新右侧，不重建左侧，保留滚动位置）
  body.querySelectorAll('.cp-parent[data-parent]').forEach((item) => {
    item.addEventListener('click', () => {
      catPickerState.activeLeft = item.dataset.parent;
      renderLeftActive();
      renderRight();
    });
  });

  // 右侧交互依赖 renderRight 绑定

  // 切换类型
  body.querySelector('#cp-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    catPickerState.type = b.dataset.t;
    delete catPickerState.activeLeft;
    buildCatPicker(); // 类型变化需重建
  });

  // 添加分类 -> 跳转分类管理
  body.querySelector('#cp-add').addEventListener('click', () => {
    closeCatPicker();
    switchTab('more');
    setTimeout(() => openCategoryManager(), 100);
  });

  // 初始渲染右侧
  renderRight();
  renderLeftActive();
}

// 顶部切换与关闭（绑定一次）
document.getElementById('catpicker-close').addEventListener('click', closeCatPicker);
document.getElementById('catpicker-overlay').addEventListener('click', (e) => {
  if (e.target === document.getElementById('catpicker-overlay')) closeCatPicker();
});
document.getElementById('catpicker-confirm').addEventListener('click', () => {
  // 确认：若无已选二级分类，用当前选中的一级分类或无分类
  const sel = catPickerState ? catPickerState.selectedId : null;
  catPickerState && catPickerState.onPick(sel);
  closeCatPicker();
});

// ---------- 分类管理 ----------
let catManageState = null;
function openCategoryManager() {
  catManageState = { type: 'expense', parentId: '', editingId: null, name: '', icon: '📦', color: '#6b7280' };
  buildCatManager();
}

function buildCatManager() {
  sheetTitle.textContent = '分类管理';
  // 先显示弹层，否则内容显示但弹层仍隐藏
  overlay.hidden = false;
  document.body.style.overflow = 'hidden';

  const render = () => {
    const type = catManageState.type;
    // 当前查看层级的一级分类（空 = 查看所有一级分类）
    const viewParentId = catManageState.viewParentId || '';
    const isViewingSub = !!viewParentId;

    // 列表：一级分类 或 某分类下的二级分类
    const listed = isViewingSub
      ? state.categories.filter((c) => c.type === type && c.parentId === viewParentId)
      : state.categories.filter((c) => c.type === type && !c.parentId);
    const listLabel = isViewingSub
      ? `「${esc((state.categories.find((c) => c.id === viewParentId) || {}).name || '')}」下的二级分类`
      : '一级分类';

    const icons = ['🍜','🚌','🛍️','🏠','🎮','💊','📚','🎁','📱','✈️','💰','🏆','📈','💼','🧧','🐱','🐶','👶','💄','📦','⚽','🎬','🎵','☕','🚕','🧾','💡','🚿','🧺','🎓'];
    const colors = ['#f97316','#3b82f6','#ec4899','#8b5cf6','#f59e0b','#ef4444','#14b8a6','#06b6d4','#6366f1','#10b981','#22c55e','#84cc16'];

    sheetBody.innerHTML = `
      <div class="type-switch" id="cm-switch">
        <button class="${type === 'expense' ? 'active' : ''}" data-t="expense">支出</button>
        <button class="${type === 'income' ? 'active' : ''}" data-t="income">收入</button>
      </div>

      <div class="field">
        <label>${isViewingSub ? '新增二级分类' : '新增/编辑一级分类'}</label>
        <div class="select-row">
          <input class="input" id="cm-name" placeholder="分类名称" value="${esc(catManageState.name)}">
          <button class="btn" style="flex:0 0 auto;width:80px" id="cm-save">${catManageState.editingId ? '更新' : '添加'}</button>
        </div>
        ${isViewingSub ? `<div class="hint" style="margin-top:6px">将添加到 「${esc((state.categories.find((c) => c.id === viewParentId) || {}).name || '')}」</div>` : ''}
      </div>

      <div class="field">
        <label>图标</label>
        <div class="cat-grid" id="cm-icons">${icons.map((ic) => `<div class="cat-cell ${ic === catManageState.icon ? 'active' : ''}" data-icon="${ic}"><span class="c-ico">${ic}</span></div>`).join('')}</div>
      </div>
      <div class="field">
        <label>颜色</label>
        <div class="cat-grid" id="cm-colors">${colors.map((c) => `<div class="cat-cell ${c === catManageState.color ? 'active' : ''}" data-color="${c}"><span class="c-ico" style="background:${c}"></span></div>`).join('')}</div>
      </div>

      <div class="field">
        <label>${listLabel}（点击编辑 · 点➜进入子分类 · 长按删除）</label>
        ${isViewingSub ? `<button class="btn ghost" id="cm-back" style="width:auto;padding:8px 14px;margin-bottom:10px">‹ 返回一级分类</button>` : ''}
        <div class="cat-grid" id="cm-list">${listed.map((c) => {
          const hasChildren = state.categories.some((x) => x.parentId === c.id);
          return `
            <div class="cat-cell" data-edit="${c.id}">
              <span class="c-ico" style="background:${c.color}22">${c.icon}</span>
              <span class="c-name">${esc(c.name)}</span>
              ${hasChildren ? '<span class="c-name" style="color:var(--text-3)">›</span>' : ''}
            </div>`;
        }).join('')}
        </div>
      </div>
    `;

    sheetBody.querySelector('#cm-switch').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      catManageState.type = b.dataset.t; catManageState.name = ''; catManageState.icon = '📦'; catManageState.color = '#6b7280'; catManageState.editingId = null; catManageState.viewParentId = ''; catManageState.parentId = '';
      render();
    });

    sheetBody.querySelector('#cm-save').addEventListener('click', async () => {
      const name = document.getElementById('cm-name').value.trim();
      if (!name) { toast('请输入分类名称'); return; }
      const parentId = isViewingSub ? viewParentId : catManageState.parentId;
      if (catManageState.editingId) {
        const c = state.categories.find((x) => x.id === catManageState.editingId);
        if (c) { c.name = name; c.icon = catManageState.icon; c.color = catManageState.color; await store.saveCategory(c); }
        catManageState.editingId = null;
      } else {
        await store.saveCategory({ id: uid(), type: catManageState.type, name, icon: catManageState.icon, color: catManageState.color, parentId: parentId || '', sort: 999 });
      }
      catManageState.name = '';
      await refreshData();
      render();
      toast('已保存');
    });

    sheetBody.querySelectorAll('#cm-icons .cat-cell').forEach((cell) => {
      cell.addEventListener('click', () => { catManageState.icon = cell.dataset.icon; render(); });
    });
    sheetBody.querySelectorAll('#cm-colors .cat-cell').forEach((cell) => {
      cell.addEventListener('click', () => { catManageState.color = cell.dataset.color; render(); });
    });

    const back = sheetBody.querySelector('#cm-back');
    if (back) back.addEventListener('click', () => { catManageState.viewParentId = ''; catManageState.parentId = ''; render(); });

    sheetBody.querySelectorAll('#cm-list .cat-cell').forEach((cell) => {
      // 长按手势（兼容 iOS/Android）：500ms 触发删除
      let cpTimer = null, cpTriggered = false;
      cell.addEventListener('touchstart', () => {
        cpTriggered = false;
        cpTimer = setTimeout(() => {
          cpTriggered = true;
          if (navigator.vibrate) navigator.vibrate(15);
          deleteCategoryCell(cell);
        }, 500);
      }, { passive: true });
      cell.addEventListener('touchend', () => clearTimeout(cpTimer));
      cell.addEventListener('touchmove', () => clearTimeout(cpTimer));
      cell.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        deleteCategoryCell(cell);
      });
      cell.addEventListener('click', async () => {
        if (cpTriggered) { cpTriggered = false; return; }
        const c = state.categories.find((x) => x.id === cell.dataset.edit);
        if (!c) return;
        if (!isViewingSub) {
          const hasChildren = state.categories.some((x) => x.parentId === c.id);
          if (hasChildren) {
            // 进入二级分类视图
            catManageState.viewParentId = c.id;
            catManageState.parentId = c.id;
            catManageState.name = '';
            catManageState.editingId = null;
            catManageState.icon = '📦';
            catManageState.color = '#6b7280';
            render();
            return;
          }
        }
        // 编辑当前分类
        catManageState.editingId = c.id; catManageState.name = c.name; catManageState.icon = c.icon; catManageState.color = c.color;
        render();
      });
      async function deleteCategoryCell(cell) {
        const c = state.categories.find((x) => x.id === cell.dataset.edit);
        if (!c) return;
        if (confirm(`删除分类「${c.name}」？${c.parentId ? '' : '其下二级分类也会一并删除。'}账单将保留但该分类清空`)) {
          await store.deleteCategory(c.id);
          await refreshData();
          render();
        }
      }
    });
  };
  render();
}

// 供 more.js 调用
export function openCategoryManagerPublic() { openCategoryManager(); }

// ---------- 导出编辑/删除供其他视图使用 ----------
export function getCurrentTab() { return currentTab; }
export function getEditState() { return editState; }
export function setEditState(t) { editState = t; }
export { fmtMoney, todayStr, nowTime, uid, pad, parseDate, currentMonth, monthOf, fmtMonthZh, fmtDateZh, fmtDateShort, weekdayZh, sanitizeMoney, charts };
// 供 more.js/home.js 使用的模板工具
export async function openRecordWithTemplate(tpl) { openRecord(null, tpl); }

// ---------- 初始化 ----------

// 安装引导渲染（供 home.js 调用）
export function renderInstallHookInto(hook) {
  if (!hook) return;
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (isStandalone) return;
  const dismissed = localStorage.getItem('install_banner_dismissed');
  if (dismissed) return;

  const isIOS = install.isIOS;
  const iosText = '点浏览器底部的「分享」→「添加到主屏幕」，就能像 App 一样使用';
  const normalText = '点下方按钮，把它添加到手机主屏幕，像 App 一样使用';
  hook.innerHTML = `
    <div class="install-banner">
      <span>📲</span>
      <span>${isIOS ? iosText : normalText}</span>
      ${isIOS ? '' : '<button class="ib-btn" id="install-btn">安装</button>'}
      <button class="ib-x" id="install-x">✕</button>
    </div>`;

  document.getElementById('install-x').addEventListener('click', () => {
    localStorage.setItem('install_banner_dismissed', '1');
    hook.innerHTML = '';
  });

  const btn = document.getElementById('install-btn');
  if (btn) {
    btn.addEventListener('click', async () => {
      if (install.deferredPrompt) {
        install.deferredPrompt.prompt();
        await install.deferredPrompt.userChoice;
        install.deferredPrompt = null;
        hook.innerHTML = '';
      }
    });
  }
}

async function init() {
  setupInstallCapture();
  applyAll();
  watchSystemTheme();
  await ensureDefaults();
  await refreshData();
  renderBookSwitch();

  // tab 事件
  document.querySelectorAll('.tab-btn[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
  document.getElementById('fab-btn').addEventListener('click', () => {
    openRecord(null);
  });

  // 注册 service worker（离线缓存）
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  // 打开时若有 hash，则直接进入对应 tab（刷新后留在当前页）
  const hashTab = (location.hash || '').replace('#', '');
  switchTab(TAB_IDS.includes(hashTab) ? hashTab : 'home');
}

init();
