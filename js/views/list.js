// 账单列表：按月查看，分组，编辑删除
import * as store from '../store.js';
import { state, refreshData, openRecord, toast, currentAccountMap, currentCatMap, getCurrentBookId, openImageViewer } from '../app.js';
import { fmtMoney, fmtDateZh, fmtDateShort, weekdayZh, pad, parseDate, monthOf, fmtMonthZh, debounce, esc, acSelectHtml, bindAcSelect } from '../util.js';

let listMonth = (() => monthOf(new Date()))();
// 时间范围：month | 3m | year | all | custom
let listRange = 'month';
let rangeStart = '';
let rangeEnd = '';
// 筛选状态
let filter = { keyword: '', type: '', categoryId: '', accountId: '', tag: '', min: '', max: '' };

// 判断账单是否匹配当前筛选
function matchFilter(t, catMap, accMap) {
  // 关键词：匹配备注 / 分类名 / 账户名 / 金额 / 标签
  if (filter.keyword) {
    const cat = catMap[t.categoryId];
    const acc = accMap[t.accountId] ? accMap[t.accountId].name : '';
    const acc2 = accMap[t.toAccountId] ? accMap[t.toAccountId].name : '';
    const kw = filter.keyword.toLowerCase();
    const hay = `${t.note || ''} ${cat ? cat.name : ''} ${acc} ${acc2} ${(t.tags || []).join(' ')} ${t.amount} ${t.date}`.toLowerCase();
    if (!hay.includes(kw)) return false;
  }
  if (filter.type && t.type !== filter.type) return false;
  if (filter.categoryId && t.categoryId !== filter.categoryId) return false;
  if (filter.accountId && t.accountId !== filter.accountId && t.toAccountId !== filter.accountId) return false;
  if (filter.tag && !(t.tags || []).some((x) => x.toLowerCase().includes(filter.tag.toLowerCase()))) return false;
  if (filter.min !== '' && t.amount < parseFloat(filter.min)) return false;
  if (filter.max !== '' && t.amount > parseFloat(filter.max)) return false;
  return true;
}

// 判断账单是否落在当前时间范围内
function inRange(t) {
  const d = t.date;
  if (listRange === 'month') return monthOf(parseDate(d)) === listMonth;
  if (listRange === 'custom') {
    if (rangeStart && d < rangeStart) return false;
    if (rangeEnd && d > rangeEnd) return false;
    return true;
  }
  const now = new Date();
  if (listRange === '3m') return parseDate(d) >= new Date(now.getFullYear(), now.getMonth() - 2, 1);
  if (listRange === 'year') return parseDate(d) >= new Date(now.getFullYear() - 1, now.getMonth(), 1);
  return true; // all
}

function rangeName() {
  return { month: '本月', '3m': '近三月', year: '近一年', all: '全部', custom: '区间' }[listRange] || '本月';
}

// 分组日期显示：非当年补年份，避免跨年混淆
function groupDateLabel(d) {
  const y = parseDate(d).getFullYear();
  return (y !== new Date().getFullYear() ? y + '年' : '') + fmtDateShort(d) + ' ' + weekdayZh(d);
}

export async function renderList() {
  const content = document.getElementById('content');
  const tx = state.txCache.filter((t) => t.bookId === getCurrentBookId());
  const catMap = currentCatMap();
  const accMap = currentAccountMap();

  // 当前时间范围内的账单
  const rangeTx = tx.filter((t) => inRange(t));
  // 应用搜索/筛选
  const filtered = rangeTx.filter((t) => matchFilter(t, catMap, accMap));
  let income = 0, expense = 0;
  filtered.forEach((t) => {
    if (t.type === 'income') income += t.amount;
    else if (t.type === 'expense') expense += t.amount;
  });

  // 按日期分组
  const groups = {};
  filtered.forEach((t) => {
    if (!groups[t.date]) groups[t.date] = { list: [], income: 0, expense: 0 };
    groups[t.date].list.push(t);
    if (t.type === 'income') groups[t.date].income += t.amount;
    else if (t.type === 'expense') groups[t.date].expense += t.amount;
  });
  const dates = Object.keys(groups).sort((a, b) => (a < b ? 1 : -1));
  const hasFilter = filter.keyword || filter.type || filter.categoryId || filter.accountId || filter.tag || filter.min !== '' || filter.max !== '';

  // 分类/账户筛选选项
  const fCatOptions = [{ value: '', icon: '▫️', label: '全部' }, ...state.categories.map((c) => ({ value: c.id, icon: c.icon, label: c.name }))];
  const fAccOptions = [{ value: '', icon: '▫️', label: '全部' }, ...state.accounts.map((a) => ({ value: a.id, icon: a.icon, label: a.name }))];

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
          <div class="tx-note">${esc(t.note || (t.time ? t.time : accName(t.accountId)))}${tagHtml(t)}</div>
        </div>
        ${attachHtml(t)}
        <div class="tx-actions">
          <button class="icon-btn" data-edit="${t.id}">✏️</button>
          <button class="icon-btn" data-del="${t.id}">🗑️</button>
        </div>
        <div class="tx-amount ${cls}">${amt}</div>
      </div>`;
  };

  content.innerHTML = `
    <div class="list-ranges">
      <div class="range-chips" id="range-chips">
        ${[['month','本月'],['3m','近三月'],['year','近一年'],['all','全部'],['custom','自定义']].map(([v, t]) =>
          `<button class="chip ${listRange === v ? 'active' : ''}" data-r="${v}">${t}</button>`).join('')}
      </div>
      ${listRange === 'month' ? `
        <div class="month-picker" style="margin-bottom:0">
          <button class="mp-nav" id="mp-prev">‹</button>
          <div class="mp-label" id="mp-label">${fmtMonthZh(listMonth)}</div>
          <button class="mp-nav" id="mp-next">›</button>
        </div>` :
      listRange === 'custom' ? `
        <div class="range-picker">
          <input class="input" type="date" id="range-start" value="${rangeStart}">
          <span>至</span>
          <input class="input" type="date" id="range-end" value="${rangeEnd}">
        </div>` :
      `<div class="range-label-row">
          <span class="range-label">${rangeName()}账单</span>
          <button class="btn ghost" id="mp-today" style="width:auto;padding:7px 14px">回到本月</button>
        </div>`}
    </div>

    <div class="list-searchbar">
      <div class="search-box">
        <span class="s-ico">🔍</span>
        <input class="search-input" id="list-keyword" placeholder="搜索备注、分类、金额…" value="${filter.keyword}">
        ${filter.keyword ? '<button class="s-clear" id="kw-clear">✕</button>' : ''}
      </div>
      <button class="filter-btn ${hasFilter ? 'on' : ''}" id="filter-toggle">
        <span>筛选</span><span class="fb-dot">${hasFilter ? '•' : ''}</span>
      </button>
    </div>

    <div class="filter-panel" id="filter-panel" ${hasFilter ? '' : 'hidden'}>
      <div class="filter-row">
        <label>类型</label>
        <div class="filter-chips" id="f-type">
          ${[['', '全部'], ['expense', '支出'], ['income', '收入'], ['transfer', '转账']].map(([v, t]) => `<button class="chip ${filter.type === v ? 'active' : ''}" data-v="${v}">${t}</button>`).join('')}
        </div>
      </div>
      <div class="filter-row">
        <label>分类</label>${acSelectHtml('f-cat', fCatOptions, filter.categoryId)}
      </div>
      <div class="filter-row">
        <label>账户</label>${acSelectHtml('f-acc', fAccOptions, filter.accountId)}
      </div>
      <div class="filter-row">
        <label>标签</label>
        <input class="input" id="f-tag" placeholder="如：外卖" value="${filter.tag}">
      </div>
      <div class="filter-row">
        <label>金额</label>
        <div class="f-range">
          <input class="input" id="f-min" type="tel" inputmode="decimal" placeholder="最低" value="${filter.min}">
          <span>至</span>
          <input class="input" id="f-max" type="tel" inputmode="decimal" placeholder="最高" value="${filter.max}">
        </div>
      </div>
      <button class="btn ghost" id="filter-reset">重置</button>
    </div>

    <div class="stats-summary" style="margin-bottom:14px">
      <div class="stat-box in"><div class="sb-label">${hasFilter ? '筛选中收入' : rangeName() + '收入'}</div><div class="sb-val">${fmtMoney(income)}</div></div>
      <div class="stat-box out"><div class="sb-label">${hasFilter ? '筛选中支出' : rangeName() + '支出'}</div><div class="sb-val">${fmtMoney(expense)}</div></div>
      <div class="stat-box"><div class="sb-label">结余</div><div class="sb-val">${fmtMoney(income - expense)}</div></div>
    </div>
    ${dates.length ? dates.map((d) => `
      <div class="card">
        <div class="tx-group-title">
          <span class="gday">${groupDateLabel(d)}</span>
          <span>${groups[d].income > 0 ? '收 ' + fmtMoney(groups[d].income) : ''} ${groups[d].expense > 0 ? '支 ' + fmtMoney(groups[d].expense) : ''}</span>
        </div>
        <div class="tx-list">${groups[d].list.map(itemHtml).join('')}</div>
      </div>`).join('')
    : `<div class="empty"><div class="e-ico">🗒️</div><p>${hasFilter ? '没有匹配的账单' : `${rangeName()}内还没有账单`}</p></div>`}
  `;

  // 搜索框
  const kwInput = document.getElementById('list-keyword');
  if (kwInput) {
    const applyKw = () => { filter.keyword = kwInput.value.trim(); renderList(); };
    kwInput.addEventListener('input', debounce(applyKw, 350));
    kwInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { filter.keyword = kwInput.value.trim(); renderList(); } });
  }
  const kwClear = document.getElementById('kw-clear');
  if (kwClear) kwClear.addEventListener('click', () => { filter.keyword = ''; renderList(); });

  // 筛选面板开关
  const panel = document.getElementById('filter-panel');
  const toggle = document.getElementById('filter-toggle');
  if (toggle) toggle.addEventListener('click', () => { if (panel) panel.hidden = !panel.hidden; });

  // 类型 chips
  document.querySelectorAll('#f-type .chip').forEach((chip) => {
    chip.addEventListener('click', () => { filter.type = chip.dataset.v; renderList(); });
  });
  // 分类 / 账户 / 金额
  bindAcSelect('f-cat', fCatOptions);
  bindAcSelect('f-acc', fAccOptions);
  const fCat = document.getElementById('f-cat');
  if (fCat) fCat.addEventListener('change', () => { filter.categoryId = fCat.value; renderList(); });
  const fAcc = document.getElementById('f-acc');
  if (fAcc) fAcc.addEventListener('change', () => { filter.accountId = fAcc.value; renderList(); });
  const fTag = document.getElementById('f-tag');
  if (fTag) {
    const applyTag = () => { filter.tag = fTag.value.trim(); renderList(); };
    fTag.addEventListener('input', debounce(applyTag, 350));
    fTag.addEventListener('keydown', (e) => { if (e.key === 'Enter') applyTag(); });
  }
  const fMin = document.getElementById('f-min');
  if (fMin) fMin.addEventListener('change', () => { filter.min = fMin.value; renderList(); });
  const fMax = document.getElementById('f-max');
  if (fMax) fMax.addEventListener('change', () => { filter.max = fMax.value; renderList(); });
  // 重置
  const resetBtn = document.getElementById('filter-reset');
  if (resetBtn) resetBtn.addEventListener('click', () => {
    filter = { keyword: '', type: '', categoryId: '', accountId: '', tag: '', min: '', max: '' };
    renderList();
  });

  // 时间范围切换
  content.querySelectorAll('#range-chips .chip').forEach((chip) => {
    chip.addEventListener('click', () => { listRange = chip.dataset.r; renderList(); });
  });
  const rs = document.getElementById('range-start');
  const re = document.getElementById('range-end');
  if (rs) rs.addEventListener('change', () => { rangeStart = rs.value; renderList(); });
  if (re) re.addEventListener('change', () => { rangeEnd = re.value; renderList(); });
  const mpPrev = document.getElementById('mp-prev');
  const mpNext = document.getElementById('mp-next');
  if (mpPrev) mpPrev.addEventListener('click', () => { listMonth = shiftMonth(listMonth, -1); renderList(); });
  if (mpNext) mpNext.addEventListener('click', () => { listMonth = shiftMonth(listMonth, 1); renderList(); });
  const mpToday = document.getElementById('mp-today');
  if (mpToday) mpToday.addEventListener('click', () => { listRange = 'month'; listMonth = monthOf(new Date()); renderList(); });

  content.querySelectorAll('.tx-item').forEach((item) => {
    item.addEventListener('click', (e) => {
      if (e.target.closest('.icon-btn')) return;
      const t = tx.find((x) => x.id === item.dataset.id);
      if (t) openRecord(t);
    });
  });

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
        renderList();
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
}

function shiftMonth(ym, delta) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
