// 首页：总览 + 快捷记账 + 今日/最近账单
import * as store from '../store.js';
import { state, refreshData, switchTab, openRecord, openRecordWithTemplate, toast, currentAccountMap, currentCatMap, install, renderInstallHookInto, getCurrentBookId, openImageViewer, openActionMenu } from '../app.js';
import { showTemplateForm } from './more.js';
import { fmtMoney, todayStr, fmtDateShort, weekdayZh, monthOf, esc } from '../util.js';

export async function renderHome() {
  const content = document.getElementById('content');
  const accounts = state.accounts;
  const tx = state.txCache.filter((t) => t.bookId === getCurrentBookId());
  const catMap = currentCatMap();

  // 总资产 = 各账户（用初始余额 + 相关交易），简化：统计账单中的收入支出净额 + 初始余额
  let balance = 0;
  accounts.forEach((a) => { balance += (a.initialBalance || 0); });

  // 本月收支
  const m = monthOf(new Date());
  let monthIncome = 0, monthExpense = 0;
  tx.forEach((t) => {
    if (monthOf(parseDateFromStr(t.date)) !== m) return;
    if (t.type === 'income') monthIncome += t.amount;
    else if (t.type === 'expense') monthExpense += t.amount;
  });

  // 总资产：初始余额 + 所有收入 - 所有支出（含转账不作处理）
  tx.forEach((t) => {
    if (t.type === 'income') balance += t.amount;
    else if (t.type === 'expense') balance -= t.amount;
  });

  // 今日账单
  const today = todayStr();
  const todayTx = tx.filter((t) => t.date === today);

  const accMap = currentAccountMap();
  const tagHtml = (t) => (t.tags && t.tags.length ? ' ' + t.tags.map((x) => `<span class="tx-tag">#${esc(x)}</span>`).join('') : '');
  const attachHtml = (t) => (t.attach ? `<button class="tx-attach" data-attach="${t.id}">🖼️</button>` : '');
  const itemHtml = (t) => {
    const cat = t.type === 'transfer' ? null : catMap[t.categoryId];
    const accName = (id) => (accMap[id] ? accMap[id].name : '');
    const label = t.type === 'transfer' ? `转账 ${esc(accName(t.accountId))}→${esc(accName(t.toAccountId))}` : esc(cat ? cat.name : '未分类');
    const ico = t.type === 'transfer' ? '🔄' : (cat ? cat.icon : '📦');
    const color = t.type === 'transfer' ? '#6b7280' : (cat ? cat.color : '#9ca3af');
    const cls = t.type;
    const sign = t.type === 'income' ? '+' : t.type === 'transfer' ? '' : '-';
    const amt = t.type === 'transfer' ? fmtMoney(t.amount) : (sign + fmtMoney(t.amount));
    return `
      <div class="tx-item" data-id="${t.id}">
        <span class="tx-cat-ico" style="background:${color}22">${ico}</span>
        <div class="tx-main">
          <div class="tx-name">${label}</div>
          <div class="tx-note">${esc(t.note || (accMap[t.accountId]?.name || ''))}${tagHtml(t)}</div>
        </div>
        ${attachHtml(t)}
        <div class="tx-actions">
          <button class="icon-btn" data-edit="${t.id}">✏️</button>
          <button class="icon-btn" data-del="${t.id}">🗑️</button>
        </div>
        <div class="tx-amount ${cls}">${amt}</div>
      </div>`;
  };

  const recent = [...tx].sort((a, b) => (b.date + (b.time || '')) < (a.date + (a.time || '')) ? -1 : 1).slice(0, 8);

  // 本月总预算：（当月总预算，若无则取任意月份最近的一个 categoryId==null 预算）
  const budgets = await store.listBudgets();
  const curMonthStr = m;
  const totalBudget = budgets.find((b) => !b.categoryId && b.month === curMonthStr);
  // 是否超支：有任一预算（总/分类）超支
  let overallOver = 0;
  budgets.filter((b) => b.month === curMonthStr).forEach((b) => {
    const spent = b.categoryId ? (catExpenseForMonth(b.categoryId) || 0) : monthExpense;
    if (spent > b.limit) overallOver = Math.max(overallOver, spent - b.limit);
  });
  let budgetProgressHtml = '';
  if (totalBudget) {
    const pct = totalBudget.limit > 0 ? (monthExpense / totalBudget.limit) * 100 : 0;
    const over = monthExpense > totalBudget.limit;
    const fillColor = pct >= 100 ? 'danger' : pct >= 80 ? 'warn' : '';
    budgetProgressHtml = `
      <div class="card budget-home-card">
        <div class="card-title">本月预算 <small>${over ? '已超支！' : '进度 ' + Math.min(pct, 100).toFixed(0) + '%'}</small></div>
        <div class="budget-progress">
          <div class="budget-bar"><div class="budget-fill ${fillColor}" style="width:${Math.min(pct, 100)}%"></div></div>
        </div>
        <div class="budget-meta">
          <span>已用 ${fmtMoney(monthExpense)}</span>
          <span>${fmtMoney(totalBudget.limit)}</span>
        </div>
        <div class="budget-meta">
          <span style="color:${over ? 'var(--danger)' : pct >= 80 ? 'var(--warn)' : 'var(--text-2)'}">${over ? `超支 ${fmtMoney(monthExpense - totalBudget.limit)}` : `剩余 ${fmtMoney(Math.max(totalBudget.limit - monthExpense, 0))}`}</span>
        </div>
      </div>`;
  }

  content.innerHTML = `
    <div id="install-hook"></div>
    ${overallOver ? `<div class="overbudget-banner">⚠️ 本月支出已超预算！共超支 ${fmtMoney(overallOver)}</div>` : ''}
    <div class="overview-card">
      <div class="overview-label">总资产（¥）</div>
      <div class="overview-balance">${fmtMoney(balance)}</div>
      <div class="overview-rows">
        <div class="overview-row"><div class="l">本月收入</div><div class="v in">${fmtMoney(monthIncome)}</div></div>
        <div class="overview-row"><div class="l">本月支出</div><div class="v out">${fmtMoney(monthExpense)}</div></div>
      </div>
    </div>

    ${budgetProgressHtml}

    <div class="quick-actions">
      <button class="quick-btn" data-q="expense"><span class="q-ico">🍜</span><span class="q-label">记支出</span></button>
      <button class="quick-btn" data-q="income"><span class="q-ico">💰</span><span class="q-label">记收入</span></button>
      <button class="quick-btn" data-q="transfer"><span class="q-ico">🔄</span><span class="q-label">转账</span></button>
    </div>

    ${state.templates.length ? `
    <div class="card">
      <div class="card-title">常用模板 <small>点一下记账 · 长按管理</small></div>
      <div class="tpl-grid">
        ${state.templates.slice(0, 8).map((tp) => `
          <button class="tpl-cell" data-tpl="${tp.id}">
            <span class="tpl-ico">${tp.icon}</span>
            <span class="tpl-name">${esc(tp.name)}</span>
            <span class="tpl-amt">¥${fmtMoney(tp.amount)}</span>
          </button>`).join('')}
      </div>
    </div>` : ''}

    <div class="card">
      <div class="card-title">今日账单 <small>${fmtDateShort(today)} ${weekdayZh(today)}</small></div>
      ${todayTx.length ? `<div class="tx-list">${todayTx.map(itemHtml).join('')}</div>` : `<div class="empty"><div class="e-ico">📭</div><p>今天还没有记录</p></div>`}
    </div>

    <div class="card">
      <div class="card-title">最近记录</div>
      ${recent.length ? `<div class="tx-list">${recent.map(itemHtml).join('')}</div>` : `<div class="empty"><div class="e-ico">🗒️</div><p>还没有账单，点 + 记一笔</p></div>`}
    </div>
  `;

  content.querySelectorAll('.quick-btn').forEach((b) => {
    b.addEventListener('click', () => {
      openRecord(null);
      // 预选类型
      setTimeout(() => {
        const t = b.dataset.q;
        const btn = document.querySelector(`#type-switch button[data-t="${t}"]`);
        if (btn) btn.click();
      }, 50);
    });
  });

  content.querySelectorAll('.tpl-cell').forEach((b) => {
    // 长按手势（兼容 iOS/Android）：500ms 触发管理菜单
    let longPressTimer = null;
    let longPressTriggered = false;
    b.addEventListener('touchstart', (e) => {
      longPressTriggered = false;
      longPressTimer = setTimeout(() => {
        longPressTriggered = true;
        if (navigator.vibrate) navigator.vibrate(15);
        openTplMenu(b.dataset.tpl);
      }, 500);
    }, { passive: true });
    b.addEventListener('touchend', () => clearTimeout(longPressTimer));
    b.addEventListener('touchmove', () => clearTimeout(longPressTimer));
    // 桌面/安卓 Chrome 长按
    b.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      openTplMenu(b.dataset.tpl);
    });
    b.addEventListener('click', () => {
      if (longPressTriggered) { longPressTriggered = false; return; }
      const tpl = state.templates.find((x) => x.id === b.dataset.tpl);
      if (tpl) openRecordWithTemplate(tpl);
    });
  });

  content.querySelectorAll('.tx-item').forEach((item) => {
    item.addEventListener('click', (e) => {
      if (e.target.closest('.icon-btn')) return;
      const t = tx.find((x) => x.id === item.dataset.id);
      if (t) openRecord(t);
    });
  });

  // 首页账单：编辑 / 删除
  content.querySelectorAll('[data-edit]').forEach((b) => {
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const t = tx.find((x) => x.id === b.dataset.edit);
      if (t) openRecord(t);
    });
  });
  content.querySelectorAll('[data-del]').forEach((b) => {
    b.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = b.dataset.del;
      if (confirm('确定删除这条账单吗？')) {
        await store.deleteTransaction(id);
        await refreshData();
        toast('已删除');
        renderHome();
      }
    });
  });

  // 凭证缩略图：查看大图，不进入编辑
  content.querySelectorAll('[data-attach]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const t = tx.find((x) => x.id === btn.dataset.attach);
      if (t && t.attach) openImageViewer(t.attach);
    });
  });

  // 安装引导
  renderInstallHook();
}

function parseDateFromStr(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

// 某分类本月支出（仅当前账本）
function catExpenseForMonth(categoryId) {
  const m = monthOf(new Date());
  const bid = getCurrentBookId();
  return state.txCache.reduce((sum, t) => {
    if (t.bookId !== bid) return sum;
    if (t.type === 'expense' && t.categoryId === categoryId && monthOf(parseDateFromStr(t.date)) === m) return sum + t.amount;
    return sum;
  }, 0);
}

// 首页模板操作菜单（长按触发）
function openTplMenu(id) {
  const tpl = state.templates.find((x) => x.id === id);
  if (!tpl) return;
  openActionMenu({
    title: tpl.name,
    items: [
      { key: 'use', icon: '⚡', label: '立即记账', onTap: () => openRecordWithTemplate(tpl) },
      { key: 'edit', icon: '✏️', label: '编辑模板', onTap: () => showTemplateForm(tpl) },
      {
        key: 'del', icon: '🗑️', label: '删除模板', danger: true, onTap: async () => {
          if (confirm(`删除模板「${tpl.name}」？`)) {
            await store.deleteTemplate(id);
            await refreshData();
            toast('已删除');
            renderHome();
          }
        },
      },
    ],
  });
}

function renderInstallHook() {
  const hook = document.getElementById('install-hook');
  if (!hook) return;
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (isStandalone) return;
  const dismissed = localStorage.getItem('install_banner_dismissed');
  if (dismissed) return;

  const isIOS = install.isIOS;
  // iOS 无 beforeinstallprompt，直接显示引导
  if (isIOS) {
    renderInstallHookInto(hook);
    return;
  }
  // 桌面/Android：等 beforeinstallprompt 事件（install.canInstall）
  const tryShow = () => {
    if (install.canInstall && install.deferredPrompt) renderInstallHookInto(hook);
  };
  if (install.canInstall) { tryShow(); }
  else {
    // 事件可能稍后触发；加个轮询兜底，避免永久等待
    const timer = setInterval(() => {
      if (install.canInstall) {
        clearInterval(timer);
        tryShow();
      }
    }, 500);
    setTimeout(() => clearInterval(timer), 10000);
  }
}
