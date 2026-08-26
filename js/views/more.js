// 我的：账户管理、预算管理、周期账单、数据备份、关于
import * as store from '../store.js';
import { state, refreshData, toast, uid, openCategoryManagerPublic, openRecordWithTemplate, switchTab, install, setCurrentBook, renderBookSwitch, getCurrentBookId, currentBookName } from '../app.js';
import { fmtMoney, monthOf, currentMonth, fmtMonthZh, pad, parseDate, weekdayZh, todayStr, esc, acSelectHtml, bindAcSelect } from '../util.js';
import { getSettings, saveSettings, applyTheme, applyBackground, isDark } from '../settings.js';

export async function renderMore() {
  const content = document.getElementById('content');
  content.innerHTML = `
    <div class="menu-list">
      <div class="menu-item" data-go="ledgers"><span class="m-ico" style="background:#ccfbf1">📒</span><span class="m-label">账本管理</span><span class="m-arrow">›</span></div>
      <div class="menu-item" data-go="accounts"><span class="m-ico" style="background:#d1fae5">💳</span><span class="m-label">账户管理</span><span class="m-arrow">›</span></div>
      <div class="menu-item" data-go="categories"><span class="m-ico" style="background:#fef3c7">🗂️</span><span class="m-label">分类管理</span><span class="m-arrow">›</span></div>
      <div class="menu-item" data-go="templates"><span class="m-ico" style="background:#ecfdf5">⭐</span><span class="m-label">记账模板</span><span class="m-arrow">›</span></div>
      <div class="menu-item" data-go="budgets"><span class="m-ico" style="background:#dbeafe">🎯</span><span class="m-label">预算管理</span><span class="m-arrow">›</span></div>
      <div class="menu-item" data-go="recurring"><span class="m-ico" style="background:#ede9fe">🔁</span><span class="m-label">周期账单</span><span class="m-arrow">›</span></div>
    </div>
    <div class="menu-list">
      <div class="menu-item" data-go="settings"><span class="m-ico" style="background:#e0e7ff">⚙️</span><span class="m-label">设置</span><span class="m-arrow">›</span></div>
      <div class="menu-item" data-go="backup"><span class="m-ico" style="background:#d1fae5">💾</span><span class="m-label">数据备份</span><span class="m-arrow">›</span></div>
      <div class="menu-item" data-go="about"><span class="m-ico" style="background:#fee2e2">ℹ️</span><span class="m-label">关于</span><span class="m-arrow">›</span></div>
    </div>
    <div class="hint" style="text-align:center;padding:16px">数据全部保存在本机 · 不上传云端</div>
  `;

  content.querySelectorAll('.menu-item[data-go]').forEach((item) => {
    item.addEventListener('click', () => {
      const go = item.dataset.go;
      if (go === 'ledgers') openLedgersManager();
      else if (go === 'accounts') renderAccounts();
      else if (go === 'categories') openCategoryManagerPublic();
      else if (go === 'templates') renderTemplates();
      else if (go === 'budgets') renderBudgets();
      else if (go === 'recurring') renderRecurring();
      else if (go === 'settings') renderSettings();
      else if (go === 'backup') renderBackup();
      else if (go === 'about') renderAbout();
    });
  });
}

// 子页面的返回头部：点击回到「我的」主菜单
function pageHead(title) {
  return `
    <div class="page-head">
      <button class="back-btn" data-back>‹ 返回</button>
      <span class="ph-title">${title}</span>
      <span class="ph-holder"></span>
    </div>`;
}

// 绑定返回：给当前 content 里的 data-back 按钮绑定回到主菜单
function bindBack() {
  const content = document.getElementById('content');
  const back = content.querySelector('[data-back]');
  if (back) back.addEventListener('click', () => renderMore());
}

// ---------- 账本管理 ----------
export function openLedgersManager() {
  const content = document.getElementById('content');
  const render = () => {
    const curId = getCurrentBookId();
    // 各账本账单数
    const counts = {};
    state.txCache.forEach((t) => { const k = t.bookId || ''; counts[k] = (counts[k] || 0) + 1; });

    content.innerHTML = `
      ${pageHead('账本管理')}
      <div class="hint" style="margin-bottom:12px">账本之间数据相互独立。删除账本会同时删除该账本下的账单，请谨慎操作。</div>
      <div class="card">
        <div class="card-title">我的账本</div>
        ${state.ledgers.length ? state.ledgers.map((b) => `
          <div class="tx-item" style="padding:10px 2px">
            <span class="tx-cat-ico" style="background:${(b.color || '#10b981')}22">${b.icon}</span>
            <div class="tx-main">
              <div class="tx-name">${esc(b.name)}</div>
              <div class="tx-note">${counts[b.id] || 0} 笔账单</div>
            </div>
            <div class="tx-actions">
              <button class="icon-btn" data-rename="${b.id}">✏️</button>
              <button class="icon-btn" data-delbook="${b.id}">🗑️</button>
            </div>
            ${b.id === curId ? '<span class="book-cur">当前</span>' : `<button class="btn ghost" style="width:auto;padding:7px 12px" data-switchbook="${b.id}">切换</button>`}
          </div>`).join('') : '<div class="empty"><div class="e-ico">📒</div><p>还没有账本</p></div>'}
      </div>
      <button class="btn" id="add-book">＋ 新建账本</button>
    `;

    // 切换账本
    content.querySelectorAll('[data-switchbook]').forEach((b) => {
      b.addEventListener('click', async () => {
        setCurrentBook(b.dataset.switchbook);
        await refreshData();
        renderBookSwitch();
        toast(`已切换到「${currentBookName()}」`);
        render();
      });
    });
    // 重命名/编辑
    content.querySelectorAll('[data-rename]').forEach((b) => {
      b.addEventListener('click', () => {
        const book = state.ledgers.find((x) => x.id === b.dataset.rename);
        if (book) showBookForm(book);
      });
    });
    // 删除
    content.querySelectorAll('[data-delbook]').forEach((b) => {
      b.addEventListener('click', async () => {
        const book = state.ledgers.find((x) => x.id === b.dataset.delbook);
        if (!book) return;
        if (state.ledgers.length <= 1) { toast('至少需要保留一个账本'); return; }
        if (!confirm(`删除账本「${book.name}」？其下 ${counts[book.id] || 0} 笔账单将一并删除。`)) return;
        const txs = state.txCache.filter((t) => t.bookId === book.id);
        for (const t of txs) await store.deleteTransaction(t.id);
        const recs = (await store.listRecurring()).filter((r) => r.bookId === book.id);
        for (const r of recs) await store.deleteRecurring(r.id);
        await store.deleteLedger(book.id);
        await refreshData();
        if (getCurrentBookId() === book.id) setCurrentBook(state.ledgers[0] ? state.ledgers[0].id : '');
        renderBookSwitch();
        toast('已删除');
        render();
      });
    });
    // 新建
    document.getElementById('add-book').addEventListener('click', () => showBookForm(null));
    bindBack();
  };
  render();
}

function showBookForm(book) {
  const overlay = document.getElementById('record-overlay');
  const sheetBody = document.getElementById('record-body');
  const sheetTitle = document.getElementById('record-title');
  const icons = ['📒', '🏠', '✈️', '💼', '🎓', '👨‍👩‍👧', '🛍️', '💰'];
  const colors = ['#10b981', '#3b82f6', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4'];
  sheetTitle.textContent = book ? '编辑账本' : '新建账本';
  sheetBody.innerHTML = `
    <div class="field"><label>账本名称</label><input class="input" id="b-name" maxlength="12" value="${book ? esc(book.name) : ''}" placeholder="如：个人账本"></div>
    <div class="field"><label>图标</label>
      <div class="cat-grid" id="b-icons">${icons.map((ic) => `<div class="cat-cell ${book && book.icon === ic ? 'active' : ''}" data-ic="${ic}"><span class="c-ico">${ic}</span></div>`).join('')}</div>
    </div>
    <div class="field"><label>颜色</label>
      <div class="cat-grid" id="b-colors">${colors.map((c) => `<div class="cat-cell ${book && book.color === c ? 'active' : ''}" data-c="${c}"><span class="c-ico" style="background:${c}"></span></div>`).join('')}</div>
    </div>
    <button class="btn" id="b-save">保存</button>
  `;
  overlay.hidden = false;
  document.body.style.overflow = 'hidden';

  let icon = book ? book.icon : '📒';
  let color = book ? book.color : '#10b981';
  sheetBody.querySelectorAll('#b-icons .cat-cell').forEach((c) => c.addEventListener('click', () => { icon = c.dataset.ic; renderSel('#b-icons', c, 'ic'); }));
  sheetBody.querySelectorAll('#b-colors .cat-cell').forEach((c) => c.addEventListener('click', () => { color = c.dataset.c; renderSel('#b-colors', c, 'c'); }));

  document.getElementById('b-save').addEventListener('click', async () => {
    const name = document.getElementById('b-name').value.trim();
    if (!name) { toast('请输入账本名称'); return; }
    const led = book ? book : { id: uid(), sort: state.ledgers.length + 1, createdAt: Date.now() };
    led.name = name; led.icon = icon; led.color = color;
    await store.saveLedger(led);
    await refreshData();
    overlay.hidden = true;
    document.body.style.overflow = '';
    if (!book) setCurrentBook(led.id);
    renderBookSwitch();
    toast('已保存');
    openLedgersManager();
  });
}

// ---------- 记账模板 ----------
async function renderTemplates() {
  const content = document.getElementById('content');
  const tpls = state.templates;
  const catMap = {};
  state.categories.forEach((c) => { catMap[c.id] = c; });
  const accMap = {};
  state.accounts.forEach((a) => { accMap[a.id] = a; });

  const expenseTpls = tpls.filter((t) => t.type === 'expense');
  const incomeTpls = tpls.filter((t) => t.type === 'income');

  const tplRow = (tp) => {
    const cat = catMap[tp.categoryId];
    const acc = accMap[tp.accountId];
    return `<div class="tx-item" style="padding:10px 2px" data-tplid="${tp.id}">
      <span class="tx-cat-ico" style="background:${(cat ? cat.color : '#10b981')}22">${tp.icon || (cat ? cat.icon : '📦')}</span>
      <div class="tx-main">
        <div class="tx-name">${esc(tp.name)}</div>
      <div class="tx-note">${esc(acc ? acc.name : '')}${cat ? ' · ' + esc(cat.name) : ''}${tp.note ? ' · ' + esc(tp.note) : ''}</div>
      </div>
      <div class="tx-actions">
        <button class="icon-btn" data-edit="tp:${tp.id}">✏️</button>
        <button class="icon-btn" data-del="tp:${tp.id}">🗑️</button>
      </div>
      <div class="tx-amount ${tp.type}">${tp.type === 'income' ? '+' : '-'}${fmtMoney(tp.amount)}</div>
    </div>`;
  };

  content.innerHTML = `
    ${pageHead('记账模板')}
    <div class="hint" style="margin-bottom:12px">点模板直接记账，✏️编辑，🗑️删除。</div>
    ${expenseTpls.length ? `<div class="card"><div class="card-title">支出模板</div>${expenseTpls.map(tplRow).join('')}</div>` : ''}
    ${incomeTpls.length ? `<div class="card"><div class="card-title">收入模板</div>${incomeTpls.map(tplRow).join('')}</div>` : ''}
    ${!expenseTpls.length && !incomeTpls.length ? '<div class="empty"><div class="e-ico">⭐</div><p>还没有模板，记账时点「存为模板」即可添加</p></div>' : ''}
    <button class="btn" id="add-tpl" style="margin-top:10px">＋ 新建模板</button>
  `;

  // 点模板行直接记账
  content.querySelectorAll('[data-tplid]').forEach((row) => {
    row.addEventListener('click', (e) => {
      if (e.target.closest('.icon-btn')) return;
      const tpl = tpls.find((x) => x.id === row.dataset.tplid);
      if (tpl) openRecordWithTemplate(tpl);
    });
  });

  // 编辑模板
  content.querySelectorAll('[data-edit^="tp:"]').forEach((b) => {
    b.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      const id = b.dataset.edit.slice(3);
      const tpl = tpls.find((x) => x.id === id);
      if (tpl) showTemplateForm(tpl);
    });
  });

  // 删除模板
  content.querySelectorAll('[data-del^="tp:"]').forEach((b) => {
    b.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      const id = b.dataset.del.slice(3);
      if (confirm('确定删除这个模板吗？')) {
        await store.deleteTemplate(id);
        await refreshData();
        toast('已删除');
        renderTemplates();
      }
    });
  });

  document.getElementById('add-tpl').addEventListener('click', () => showTemplateForm(null));

  bindBack();
}

export function showTemplateForm(tpl) {
  const overlay = document.getElementById('record-overlay');
  const sheetBody = document.getElementById('record-body');
  const sheetTitle = document.getElementById('record-title');
  const cats = state.categories;
  const type = tpl ? tpl.type : 'expense';
  const catOptions = (t) => cats.filter((c) => c.type === t).map((c) => ({ value: c.id, icon: c.icon, label: c.name }));
  const accOptions = state.accounts.map((a) => ({ value: a.id, icon: a.icon, label: a.name }));

  sheetTitle.textContent = tpl ? '编辑模板' : '新建模板';
  sheetBody.innerHTML = `
    <div class="type-switch" id="t-switch">
      <button class="${type === 'expense' ? 'active' : ''}" data-t="expense">支出</button>
      <button class="${type === 'income' ? 'active' : ''}" data-t="income">收入</button>
    </div>
    <div class="field"><label>模板名称</label><input class="input" id="t-name" value="${tpl ? esc(tpl.name) : ''}" placeholder="如：早餐"></div>
    <div class="field"><label>金额（¥）</label><input class="input" id="t-amount" type="tel" inputmode="decimal" value="${tpl ? tpl.amount : ''}" placeholder="0.00"></div>
    <div class="field"><label>分类</label>${acSelectHtml('t-cat', catOptions(type), tpl ? tpl.categoryId : '')}</div>
    <div class="field"><label>账户</label>${acSelectHtml('t-account', accOptions, tpl ? (tpl.accountId || '') : '')}</div>
    <div class="field"><label>备注</label><input class="input" id="t-note" value="${tpl ? esc(tpl.note || '') : ''}" placeholder="可选"></div>
    <button class="btn" id="t-save">保存</button>
  `;

  overlay.hidden = false;
  document.body.style.overflow = 'hidden';

  bindAcSelect('t-cat', catOptions(type));
  bindAcSelect('t-account', accOptions);

  let curType = type;
  sheetBody.querySelector('#t-switch').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    curType = b.dataset.t;
    const opts = catOptions(curType);
    const sel = document.getElementById('t-cat');
    sel.innerHTML = opts.map((o) => `<option value="${esc(o.value)}">${esc(o.icon + ' ' + o.label)}</option>`).join('');
    bindAcSelect('t-cat', opts);
  });

  document.getElementById('t-save').addEventListener('click', async () => {
    const name = document.getElementById('t-name').value.trim();
    const amount = parseFloat(document.getElementById('t-amount').value);
    if (!name) { toast('请输入模板名称'); return; }
    if (!amount || amount <= 0) { toast('请输入有效金额'); return; }
    const t = tpl ? tpl : { id: uid(), sort: 999 };
    t.name = name;
    t.amount = Math.round(amount * 100) / 100;
    t.type = curType;
    t.categoryId = document.getElementById('t-cat').value;
    t.accountId = document.getElementById('t-account').value;
    t.note = document.getElementById('t-note').value.trim();
    t.icon = getTplIcon(t);
    await store.saveTemplate(t);
    overlay.hidden = true;
    document.body.style.overflow = '';
    await refreshData();
    toast('已保存');
    renderTemplates();
  });
}

function getTplIcon(t) {
  const cat = state.categories.find(c => c.id === t.categoryId);
  if (cat) return cat.icon;
  return t.type === 'income' ? '💰' : '📦';
}

// ---------- 账户管理 ----------
async function renderAccounts() {
  const content = document.getElementById('content');
  const accounts = state.accounts;
  const tx = state.txCache;

  // 计算各账户余额
  const balances = {};
  accounts.forEach((a) => { balances[a.id] = a.initialBalance || 0; });
  tx.forEach((t) => {
    if (t.type === 'income') balances[t.accountId] = (balances[t.accountId] || 0) + t.amount;
    else if (t.type === 'expense') balances[t.accountId] = (balances[t.accountId] || 0) - t.amount;
    else if (t.type === 'transfer') {
      balances[t.accountId] = (balances[t.accountId] || 0) - t.amount;
      balances[t.toAccountId] = (balances[t.toAccountId] || 0) + t.amount;
    }
  });

  content.innerHTML = `
    ${pageHead('账户管理')}
    <div class="card-title" style="margin-bottom:12px">账户管理</div>
    ${accounts.map((a) => `
      <div class="tx-item" style="padding:12px 4px" data-id="${a.id}">
        <span class="tx-cat-ico" style="background:${a.color}22">${a.icon}</span>
        <div class="tx-main">
          <div class="tx-name">${esc(a.name)}</div>
          <div class="tx-note">${a.type === 'cash' ? '现金' : a.type === 'bank' ? '银行卡' : '电子钱包'}</div>
        </div>
        <div class="tx-actions">
          <button class="icon-btn" data-editacc="${a.id}">✏️</button>
          <button class="icon-btn" data-delacc="${a.id}">🗑️</button>
        </div>
        <div class="tx-amount income">${fmtMoney(balances[a.id] || 0)}</div>
      </div>`).join('')}
    <button class="btn" id="add-account" style="margin-top:10px">＋ 添加账户</button>
  `;

  document.getElementById('add-account').addEventListener('click', () => showAccountForm(null));
  content.querySelectorAll('[data-editacc]').forEach((b) => {
    b.addEventListener('click', () => {
      const a = accounts.find((x) => x.id === b.dataset.editacc);
      if (a) showAccountForm(a);
    });
  });
  content.querySelectorAll('[data-delacc]').forEach((b) => {
    b.addEventListener('click', async () => {
      const a = accounts.find((x) => x.id === b.dataset.delacc);
      if (!a) return;
      if (confirm(`删除账户「${a.name}」？相关账单将移到默认账户`)) {
        await store.deleteAccount(a.id);
        await refreshData();
        toast('已删除');
        renderAccounts();
      }
    });
  });
  bindBack();
}

function showAccountForm(acc) {
  const overlay = document.getElementById('record-overlay');
  const sheetBody = document.getElementById('record-body');
  const sheetTitle = document.getElementById('record-title');
  sheetTitle.textContent = acc ? '编辑账户' : '添加账户';
  sheetBody.innerHTML = `
    <div class="field"><label>账户名称</label><input class="input" id="a-name" value="${acc ? esc(acc.name) : ''}" placeholder="如：现金、银行卡"></div>
    <div class="field"><label>类型</label>${acSelectHtml('a-type', [
      { value: 'cash', icon: '💵', label: '现金' },
      { value: 'bank', icon: '💳', label: '银行卡' },
      { value: 'e-wallet', icon: '📱', label: '电子钱包' },
    ], acc ? acc.type : 'cash')}</div>
    <div class="field"><label>初始余额</label><input class="input" id="a-balance" type="tel" inputmode="decimal" value="${acc && acc.initialBalance ? acc.initialBalance : ''}" placeholder="0.00"></div>
    <div class="field"><label>图标</label>
      <div class="cat-grid" id="a-icons">
        ${['💵','💳','📱','💬','🏦','💰','👛','🏧'].map((ic) => `<div class="cat-cell ${acc && acc.icon === ic ? 'active' : ''}" data-ic="${ic}"><span class="c-ico">${ic}</span></div>`).join('')}
      </div>
    </div>
    <div class="field"><label>颜色</label>
      <div class="cat-grid" id="a-colors">
        ${['#10b981','#3b82f6','#22c55e','#06b6d4','#8b5cf6','#f59e0b','#ec4899','#6366f1'].map((c) => `<div class="cat-cell ${acc && acc.color === c ? 'active' : ''}" data-c="${c}"><span class="c-ico" style="background:${c}"></span></div>`).join('')}
      </div>
    </div>
    <button class="btn" id="a-save">保存</button>
  `;
  overlay.hidden = false;
  document.body.style.overflow = 'hidden';

  bindAcSelect('a-type', [
    { value: 'cash', icon: '💵', label: '现金' },
    { value: 'bank', icon: '💳', label: '银行卡' },
    { value: 'e-wallet', icon: '📱', label: '电子钱包' },
  ]);

  let icon = acc ? acc.icon : '💵';
  let color = acc ? acc.color : '#10b981';
  sheetBody.querySelectorAll('#a-icons .cat-cell').forEach((c) => c.addEventListener('click', () => { icon = c.dataset.ic; renderSel('#a-icons', c, 'ic'); }));
  sheetBody.querySelectorAll('#a-colors .cat-cell').forEach((c) => c.addEventListener('click', () => { color = c.dataset.c; renderSel('#a-colors', c, 'c'); }));

  document.getElementById('a-save').addEventListener('click', async () => {
    const name = document.getElementById('a-name').value.trim();
    if (!name) { toast('请输入账户名称'); return; }
    const type = document.getElementById('a-type').value;
    const bal = parseFloat(document.getElementById('a-balance').value) || 0;
    const accObj = acc ? acc : { id: uid(), initialBalance: bal, sort: (state.accounts.length || 0) + 1 };
    accObj.name = name; accObj.type = type; accObj.icon = icon; accObj.color = color;
    if (acc) accObj.initialBalance = bal;
    await store.saveAccount(accObj);
    await refreshData();
    overlay.hidden = true;
    document.body.style.overflow = '';
    toast('已保存');
    renderAccounts();
  });
}

function renderSel(sel, clicked, key) {
  document.querySelectorAll(`${sel} .cat-cell`).forEach((c) => c.classList.remove('active'));
  clicked.classList.add('active');
}

// ---------- 预算管理 ----------
async function renderBudgets() {
  const content = document.getElementById('content');
  const catMap = state.categories;
  const budgets = await store.listBudgets();
  const tx = state.txCache;
  const curMonth = monthOf(new Date());

  // 本月各分类支出
  const catExpense = {};
  tx.forEach((t) => {
    if (t.type !== 'expense' || monthOf(parseDate(t.date)) !== curMonth) return;
    catExpense[t.categoryId] = (catExpense[t.categoryId] || 0) + t.amount;
  });
  let totalExpense = 0;
  Object.values(catExpense).forEach((v) => { totalExpense += v; });

  const budgetCards = budgets.map((b) => {
    const spent = b.categoryId ? (catExpense[b.categoryId] || 0) : totalExpense;
    const pct = b.limit > 0 ? (spent / b.limit) * 100 : 0;
    const cat = b.categoryId ? catMap.find((c) => c.id === b.categoryId) : null;
    const name = b.categoryId ? cat ? cat.name : '未知' : '总预算';
    const icon = b.categoryId ? (cat ? cat.icon : '🎯') : '🎯';
    const color = pct >= 100 ? 'danger' : pct >= 80 ? 'warn' : '';
    return `<div class="card">
      <div class="tx-item" style="padding:6px 0">
        <span class="tx-cat-ico" style="background:#10b98122">${icon}</span>
        <div class="tx-main"><div class="tx-name">${esc(name)}</div></div>
        <div class="tx-actions">
          <button class="icon-btn" data-editbudget="${b.id}">✏️</button>
          <button class="icon-btn" data-delbudget="${b.id}">🗑️</button>
        </div>
      </div>
      <div class="budget-progress">
        <div class="budget-bar"><div class="budget-fill ${color}" style="width:${Math.min(pct, 100)}%"></div></div>
      </div>
      <div class="budget-meta">
        <span>已用 ${fmtMoney(spent)}</span>
        <span>${fmtMoney(spent)} / ${fmtMoney(b.limit)}</span>
      </div>
      <div class="budget-meta">
        <span style="color:${pct >= 100 ? 'var(--danger)' : pct >= 80 ? 'var(--warn)' : 'var(--text-2)'}">${pct >= 100 ? '已超支！' : pct >= 80 ? `已用 ${pct.toFixed(0)}%，即将超支` : `剩余 ${fmtMoney(Math.max(b.limit - spent, 0))}`}</span>
      </div>
    </div>`;
  }).join('');

  content.innerHTML = `
    ${pageHead('预算管理')}
    <div class="card-title" style="margin-bottom:12px">预算管理 <small>${fmtMonthZh(curMonth)}</small></div>
    ${budgetCards || '<div class="empty"><div class="e-ico">🎯</div><p>还没有设置预算</p></div>'}
    <button class="btn" id="add-budget">＋ 添加预算</button>
  `;

  document.getElementById('add-budget').addEventListener('click', () => showBudgetForm(null));
  content.querySelectorAll('[data-editbudget]').forEach((b) => {
    b.addEventListener('click', () => {
      const bg = budgets.find((x) => x.id === b.dataset.editbudget);
      if (bg) showBudgetForm(bg);
    });
  });
  content.querySelectorAll('[data-delbudget]').forEach((b) => {
    b.addEventListener('click', async () => {
      if (confirm('确定删除这个预算吗？')) {
        await store.deleteBudget(b.dataset.delbudget);
        toast('已删除');
        renderBudgets();
      }
    });
  });
  bindBack();
}

function showBudgetForm(bg) {
  const overlay = document.getElementById('record-overlay');
  const sheetBody = document.getElementById('record-body');
  const sheetTitle = document.getElementById('record-title');
  const curMonth = monthOf(new Date());
  const expenseCats = state.categories.filter((c) => c.type === 'expense');
  const bCatOptions = [{ value: '', icon: '🎯', label: '总预算（所有支出）' }, ...expenseCats.map((c) => ({ value: c.id, icon: c.icon, label: c.name }))];
  sheetTitle.textContent = bg ? '编辑预算' : '添加预算';
  sheetBody.innerHTML = `
    <div class="field"><label>预算范围</label>${acSelectHtml('b-cat', bCatOptions, bg ? (bg.categoryId || '') : '')}</div>
    <div class="field"><label>月份</label><input class="input" type="month" id="b-month" value="${bg ? bg.month : curMonth}"></div>
    <div class="field"><label>预算金额（¥）</label><input class="input" id="b-limit" type="tel" inputmode="decimal" value="${bg ? bg.limit : ''}" placeholder="0.00"></div>
    <button class="btn" id="b-save">保存</button>
  `;
  overlay.hidden = false;
  document.body.style.overflow = 'hidden';
  bindAcSelect('b-cat', bCatOptions);
  document.getElementById('b-save').addEventListener('click', async () => {
    const limit = parseFloat(document.getElementById('b-limit').value);
    if (!limit || limit <= 0) { toast('请输入有效预算金额'); return; }
    const b = bg ? bg : { id: uid() };
    b.categoryId = document.getElementById('b-cat').value || null;
    b.month = document.getElementById('b-month').value;
    b.limit = Math.round(limit * 100) / 100;
    await store.saveBudget(b);
    overlay.hidden = true;
    document.body.style.overflow = '';
    toast('已保存');
    renderBudgets();
  });
}

// ---------- 周期账单 ----------
async function renderRecurring() {
  const content = document.getElementById('content');
  const recurring = await store.listRecurring();
  const catMap = state.categories;

  content.innerHTML = `
    ${pageHead('周期账单')}
    <div class="card-title" style="margin-bottom:12px">周期账单</div>
    <div class="hint" style="margin-bottom:12px">房租、会员费等会自动重复的账单。生成周期账单时，会自动记一笔。</div>
    ${recurring.map((r) => {
      const cat = r.categoryId ? catMap.find((c) => c.id === r.categoryId) : null;
      const freqName = { daily: '每天', weekly: '每周', monthly: '每月', yearly: '每年' }[r.freq] || r.freq;
      return `<div class="card">
        <div class="tx-item" style="padding:6px 0">
          <span class="tx-cat-ico" style="background:${(cat ? cat.color : '#8b5cf6')}22">${cat ? cat.icon : '🔁'}</span>
          <div class="tx-main">
            <div class="tx-name">${esc(r.note || (cat ? cat.name : '周期账单'))} · ${freqName}</div>
            <div class="tx-note">下次：${r.nextDate || '未设置'} ${r.type === 'income' ? '收入' : r.type === 'expense' ? '支出' : ''}</div>
          </div>
          <div class="tx-amount ${r.type}">${r.type === 'income' ? '+' : r.type === 'expense' ? '-' : ''}${fmtMoney(r.amount)}</div>
        </div>
        <div class="tx-actions" style="gap:10px">
          <button class="btn ghost" style="flex:1;width:auto;padding:9px" data-gen="${r.id}">立即生成一笔</button>
          <button class="btn danger" style="flex:0 0 auto;width:auto;padding:9px" data-delrec="${r.id}">删除</button>
        </div>
      </div>`;
    }).join('') || '<div class="empty"><div class="e-ico">🔁</div><p>还没有周期账单</p></div>'}
    <button class="btn" id="add-recurring">＋ 添加周期账单</button>
  `;

  document.getElementById('add-recurring').addEventListener('click', () => showRecurringForm(null));
  content.querySelectorAll('[data-gen]').forEach((b) => {
    b.addEventListener('click', async () => {
      const r = recurring.find((x) => x.id === b.dataset.gen);
      if (!r) return;
      await store.generateFromRecurring(r, todayStr());
      await refreshData();
      toast('已生成一笔账单');
      renderRecurring();
    });
  });
  content.querySelectorAll('[data-delrec]').forEach((b) => {
    b.addEventListener('click', async () => {
      if (confirm('确定删除这个周期账单吗？')) {
        await store.deleteRecurring(b.dataset.delrec);
        toast('已删除');
        renderRecurring();
      }
    });
  });
  bindBack();
}

function showRecurringForm(r) {
  const overlay = document.getElementById('record-overlay');
  const sheetBody = document.getElementById('record-body');
  const sheetTitle = document.getElementById('record-title');
  const expenseCats = state.categories.filter((c) => c.type === 'expense');
  const incomeCats = state.categories.filter((c) => c.type === 'income');
  const allCats = [...expenseCats, ...incomeCats];
  const rCatOptions = allCats.map((c) => ({ value: c.id, icon: c.icon, label: c.name }));
  const rAccOptions = state.accounts.map((a) => ({ value: a.id, icon: a.icon, label: a.name }));
  const rFreqOptions = [
    { value: 'daily', icon: '🔁', label: '每天' },
    { value: 'weekly', icon: '📅', label: '每周' },
    { value: 'monthly', icon: '🗓️', label: '每月' },
    { value: 'yearly', icon: '📆', label: '每年' },
  ];

  sheetTitle.textContent = r ? '编辑周期账单' : '添加周期账单';
  sheetBody.innerHTML = `
    <div class="type-switch" id="r-switch">
      <button class="${r && r.type === 'expense' ? 'active' : !r ? 'active' : ''}" data-t="expense">支出</button>
      <button class="${r && r.type === 'income' ? 'active' : ''}" data-t="income">收入</button>
    </div>
    <div class="field"><label>金额（¥）</label><input class="input" id="r-amount" type="tel" inputmode="decimal" value="${r ? r.amount : ''}" placeholder="0.00"></div>
    <div class="field"><label>分类</label>${acSelectHtml('r-cat', rCatOptions, r ? r.categoryId : '')}</div>
    <div class="field"><label>账户</label>${acSelectHtml('r-account', rAccOptions, r ? r.accountId : '')}</div>
    <div class="field"><label>周期</label>${acSelectHtml('r-freq', rFreqOptions, r ? r.freq : 'monthly')}</div>
    <div class="field"><label>下次生成日期</label><input class="input" type="date" id="r-next" value="${r ? r.nextDate : todayStr()}"></div>
    <div class="field"><label>备注</label><input class="input" id="r-note" value="${r ? esc(r.note || '') : ''}" placeholder="如：每月房租"></div>
    <button class="btn" id="r-save">保存</button>
  `;
  overlay.hidden = false;
  document.body.style.overflow = 'hidden';

  bindAcSelect('r-cat', rCatOptions);
  bindAcSelect('r-account', rAccOptions);
  bindAcSelect('r-freq', rFreqOptions);

  let type = r ? r.type : 'expense';
  sheetBody.querySelector('#r-switch').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    type = b.dataset.t;
    document.querySelectorAll('#r-switch button').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
  });

  document.getElementById('r-save').addEventListener('click', async () => {
    const amount = parseFloat(document.getElementById('r-amount').value);
    if (!amount || amount <= 0) { toast('请输入有效金额'); return; }
    const rec = r ? r : { id: uid(), createdAt: Date.now() };
    rec.type = type;
    rec.amount = Math.round(amount * 100) / 100;
    rec.categoryId = document.getElementById('r-cat').value;
    rec.accountId = document.getElementById('r-account').value;
    rec.freq = document.getElementById('r-freq').value;
    rec.nextDate = document.getElementById('r-next').value;
    rec.note = document.getElementById('r-note').value.trim();
    await store.saveRecurring(rec);
    overlay.hidden = true;
    document.body.style.overflow = '';
    toast('已保存');
    renderRecurring();
  });
}

// ---------- 设置 ----------
function renderSettings() {
  const content = document.getElementById('content');
  const s = getSettings();

  content.innerHTML = `
    ${pageHead('设置')}

    <div class="card">
      <div class="card-title">外观</div>
      <div class="field">
        <label>深色模式</label>
        <div class="seg" id="set-theme" style="margin-bottom:0">
          <button class="${s.theme === 'auto' ? 'active' : ''}" data-t="auto">跟随系统</button>
          <button class="${s.theme === 'light' ? 'active' : ''}" data-t="light">浅色</button>
          <button class="${s.theme === 'dark' ? 'active' : ''}" data-t="dark">深色</button>
        </div>
      </div>
      <div class="field" style="margin-bottom:0">
        <label>自定义背景图</label>
        <div class="btn-row">
          <button class="btn ghost" id="set-bg-pick">🖼️ 选择图片</button>
          ${s.bgImage ? '<button class="btn ghost" id="set-bg-clear">清除</button>' : ''}
        </div>
        <div class="hint">背景图只存在本机，不上传。选图后可随手在「我的」页查看效果。</div>
        <input type="file" id="set-bg-file" accept="image/*" style="display:none">
      </div>
    </div>

    <div class="card">
      <div class="card-title">智能识别 <small>MiMo</small></div>
      <div class="field" style="margin-bottom:0">
        <label>MiMo API Key</label>
        <input class="input" id="set-mimo-key" type="password" placeholder="粘贴你的 API Key" value="${s.mimoApiKey}">
        <div class="hint">填写后可在「记一笔」里拍票据照片，自动识别金额/分类/备注。Key 只存本机。</div>
        <div class="hint">没有 Key？去 platform.xiaomimimo.com 免费申请。</div>
        <button class="btn" id="set-mimo-save" style="margin-top:10px">保存</button>
      </div>
    </div>
  `;

  document.getElementById('set-theme').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    saveSettings({ theme: b.dataset.t });
    applyTheme();
    renderSettings();
  });

  document.getElementById('set-bg-pick').addEventListener('click', () => {
    document.getElementById('set-bg-file').click();
  });
  document.getElementById('set-bg-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const { compressImage } = await import('../mimo.js');
    try {
      const dataUrl = await compressImage(file, 1600, 0.85);
      saveSettings({ bgImage: dataUrl });
      applyBackground();
      toast('背景图已设置');
      renderSettings();
    } catch (err) {
      toast('图片处理失败：' + err.message);
    }
    e.target.value = '';
  });
  const bgClear = document.getElementById('set-bg-clear');
  if (bgClear) bgClear.addEventListener('click', () => {
    saveSettings({ bgImage: null });
    applyBackground();
    toast('已清除背景图');
    renderSettings();
  });

  document.getElementById('set-mimo-save').addEventListener('click', () => {
    const key = document.getElementById('set-mimo-key').value.trim();
    saveSettings({ mimoApiKey: key });
    toast(key ? 'API Key 已保存' : '已清空 API Key');
  });

  bindBack();
}

// ---------- 数据备份 ----------
function renderBackup() {
  const content = document.getElementById('content');
  content.innerHTML = `
    ${pageHead('数据备份')}
    <div class="card">
      <div class="card-title">数据备份</div>
      <div class="hint" style="margin-bottom:14px">所有数据都保存在手机本地。为防止误删或换手机，建议定期导出备份。</div>
      <div class="btn-row" style="margin-bottom:10px">
        <button class="btn" id="export-json">导出备份</button>
        <button class="btn" id="export-csv">导出 CSV</button>
      </div>
      <div class="btn-row">
        <button class="btn ghost" id="import-json">导入备份</button>
        <button class="btn ghost" id="import-csv">导入 CSV</button>
      </div>
      <input type="file" id="import-file" accept=".json" style="display:none">
      <input type="file" id="import-csv-file" accept=".csv,.txt" style="display:none">
    </div>
    <div class="card">
      <div class="card-title">危险操作</div>
      <button class="btn danger" id="reset-all">清空所有数据</button>
      <div class="hint">清空后不可恢复，请先导出备份。</div>
    </div>
  `;

  document.getElementById('export-json').addEventListener('click', async () => {
    const json = await store.exportAll();
    downloadFile('记账本备份.json', json, 'application/json');
    toast('备份已导出');
  });

  document.getElementById('export-csv').addEventListener('click', async () => {
    const csv = exportCSV();
    downloadFile('记账本账单.csv', csv, 'text/csv;charset=utf-8');
    toast('CSV 已导出');
  });

  document.getElementById('import-json').addEventListener('click', () => {
    document.getElementById('import-file').click();
  });
  document.getElementById('import-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      if (!confirm('导入将覆盖当前所有数据，确定继续吗？')) return;
      await store.importAll(text);
      await refreshData();
      toast('导入成功');
      renderBackup();
    } catch (err) {
      toast('导入失败：' + err.message);
    }
    e.target.value = '';
  });

  document.getElementById('import-csv').addEventListener('click', () => {
    document.getElementById('import-csv-file').click();
  });
  document.getElementById('import-csv-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const n = await importCSV(text);
      await refreshData();
      toast(`CSV 导入成功，共 ${n} 条`);
      renderBackup();
    } catch (err) {
      toast('CSV 导入失败：' + err.message);
    }
    e.target.value = '';
  });

  document.getElementById('reset-all').addEventListener('click', async () => {
    if (!confirm('确定清空所有数据吗？此操作不可恢复！')) return;
    if (!confirm('再次确认：真的要清空所有数据吗？')) return;
    await store.resetAll();
    await refreshData();
    toast('已清空');
    renderBackup();
  });
  bindBack();
}

// 防 CSV 公式注入：以 = + - @ 开头的文本字段加 ' 前缀，避免在 Excel 中被当公式执行
const csvCell = (s) => {
  const v = String(s ?? '');
  return /^[=+\-@]/.test(v) ? "'" + v : v;
};

function exportCSV() {
  const catMap = state.categories;
  const accMap = state.accounts;
  const rows = [['日期', '时间', '类型', '分类', '账户', '金额', '备注', '标签']];
  const tx = [...state.txCache].sort((a, b) => (a.date < b.date ? 1 : -1));
  tx.forEach((t) => {
    const cat = t.type === 'transfer' ? '转账' : (catMap[t.categoryId] ? catMap[t.categoryId].name : '未分类');
    const acc = t.type === 'transfer' ? `${accMap[t.accountId]?.name || ''}→${accMap[t.toAccountId]?.name || ''}` : (accMap[t.accountId]?.name || '');
    const typeName = t.type === 'income' ? '收入' : t.type === 'expense' ? '支出' : '转账';
    const sign = t.type === 'income' ? '' : '-';
    const tags = (t.tags || []).join(' ');
    rows.push([t.date, t.time || '', typeName, csvCell(cat), csvCell(acc), sign + t.amount, csvCell((t.note || '').replace(/,/g, '，')), csvCell((tags || '').replace(/,/g, '，'))]);
  });
  return rows.map((r) => r.map((c) => `"${c}"`).join(',')).join('\n');
}

// 解析 CSV 文本（支持引号包裹、转义），返回行数组
function parseCSV(text) {
  const rows = [];
  let row = [], field = '', inQ = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQ) {
      if (ch === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; }
        else inQ = false;
      } else field += ch;
    } else if (ch === '"') {
      inQ = true;
    } else if (ch === ',') {
      row.push(field); field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  row.push(field);
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

// 导入 CSV（不覆盖，追加为新账单）
async function importCSV(text) {
  const rows = parseCSV(text);
  if (rows.length < 2) throw new Error('没有可导入的数据');
  // 表头
  const header = rows[0].map((h) => String(h).trim());
  const col = {};
  ['日期', '时间', '类型', '分类', '账户', '金额', '备注', '标签'].forEach((name) => {
    col[name] = header.indexOf(name);
  });
  if (col['日期'] < 0 || col['金额'] < 0) throw new Error('CSV 列不匹配，请使用本应用导出的格式');

  const catByName = {};
  state.categories.forEach((c) => { catByName[c.name] = c; });
  const accByName = {};
  state.accounts.forEach((a) => { accByName[a.name] = a; });

  let count = 0;
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const get = (name) => (col[name] >= 0 ? (r[col[name]] || '').trim() : '');
    const date = get('日期');
    if (!/^\d{4}-\d{1,2}-\d{1,2}$/.test(date)) continue;
    const typeName = get('类型');
    const type = typeName === '收入' ? 'income' : typeName === '支出' ? 'expense' : typeName === '转账' ? 'transfer' : null;
    if (!type) continue;
    const amount = Math.abs(parseFloat(get('金额')));
    if (!amount || amount <= 0) continue;

    let tx = {
      id: uid(),
      type,
      amount: Math.round(amount * 100) / 100,
      date: date.replace(/(\d{4})-(\d{1,2})-(\d{1,2})/, (m, y, mo, d) => `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`),
      time: get('时间') || '',
      note: get('备注'),
      tags: get('标签') ? get('标签').split(/[\s,，]+/).filter(Boolean) : [],
      createdAt: Date.now(),
    };

    // 分类/账户按名称匹配，匹配不到则用默认
    const catName = get('分类');
    const cat = type === 'transfer' ? null : (catByName[catName] || state.categories.find((c) => c.type === type) || null);
    tx.categoryId = cat ? cat.id : null;
    const accStr = get('账户');
    if (type === 'transfer') {
      const [fromName, toName] = accStr.split('→').map((s) => s.trim());
      const from = accByName[fromName] || state.accounts[0];
      const to = accByName[toName] || state.accounts[1] || state.accounts[0];
      tx.accountId = from ? from.id : 'default';
      tx.toAccountId = to ? to.id : 'default';
    } else {
      const acc = accByName[accStr] || state.accounts[0];
      tx.accountId = acc ? acc.id : 'default';
    }

    await store.saveTransaction(tx);
    count++;
  }
  if (count === 0) throw new Error('没有匹配到可导入的账单数据');
  return count;
}

function downloadFile(filename, content, mime) {
  const blob = new Blob(['\uFEFF' + content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ---------- 关于 ----------
function renderAbout() {
  const content = document.getElementById('content');
  content.innerHTML = `
    ${pageHead('关于')}
    <div class="card" style="text-align:center">
      <div style="font-size:48px;margin-bottom:8px">📒</div>
      <div style="font-size:20px;font-weight:700">记账本</div>
      <div class="hint" style="margin-top:6px">本地记账 · 不上传云端</div>
      <div class="hint" style="margin-top:4px">版本 1.0.0</div>
    </div>
    <div class="menu-list">
      <div class="menu-item" data-about="addhome"><span class="m-ico" style="background:#d1fae5">📲</span><span class="m-label">添加到主屏幕</span><span class="m-arrow">›</span></div>
    </div>
    <div class="hint" style="text-align:center;padding:16px">所有数据仅保存在本机浏览器中<br>不连接服务器，不上传任何内容</div>
  `;
  content.querySelector('[data-about="addhome"]').addEventListener('click', async () => {
    // 浏览器支持安装（Android/桌面 Chrome）：直接弹出系统安装确认框
    if (install.deferredPrompt) {
      install.deferredPrompt.prompt();
      await install.deferredPrompt.userChoice;
      install.deferredPrompt = null;
      toast('安装成功，应用已添加到主屏幕');
      return;
    }
    // iOS Safari 没有安装事件，只能手动操作
    if (install.isIOS) {
      toast('点浏览器底部的「分享」→「添加到主屏幕」即可');
      return;
    }
    // 其他情况（已安装、或浏览器不支持）给出通用指引
    toast('在浏览器菜单中找到「添加到主屏幕」或「安装应用」即可');
  });
  bindBack();
}
