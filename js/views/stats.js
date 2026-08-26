// 统计：分类占比、收支趋势、账户分布、标签分析、报表
import * as store from '../store.js';
import { state, currentCatMap, currentAccountMap, bookTx } from '../app.js';
import { charts } from '../app.js';
import { fmtMoney, pad, parseDate, monthOf, fmtMonthZh, WEEKDAYS_CN, esc } from '../util.js';

let statsType = 'expense';
let statsView = 'category'; // category | trend | account | weekday | tag | report
let statsRange = 'month'; // month | year
let statsMonth = monthOf(new Date()); // 当前统计月份（可切换）
let statsYear = new Date().getFullYear(); // 报表视图的年份

export async function renderStats() {
  const content = document.getElementById('content');
  const tx = bookTx();
  const catMap = currentCatMap();

  const now = new Date();
  const curMonth = statsMonth;
  const curYear = now.getFullYear();
  const prevMonth = shiftMonth(curMonth, -1);

  // 月/年范围过滤
  const monthTx = tx.filter((t) => monthOf(parseDate(t.date)) === curMonth);
  const yearTx = tx.filter((t) => parseDate(t.date).getFullYear() === curYear);

  let income = 0, expense = 0;
  monthTx.forEach((t) => {
    if (t.type === 'income') income += t.amount;
    else if (t.type === 'expense') expense += t.amount;
  });

  // 上月支出（用于环比）
  let prevExpense = 0;
  tx.forEach((t) => {
    if (t.type === 'expense' && monthOf(parseDate(t.date)) === prevMonth) prevExpense += t.amount;
  });
  // 环比涨跌（expense 相对上月）
  const expenseDiff = prevExpense > 0 ? ((expense - prevExpense) / prevExpense) * 100 : null;

  // 本月总预算 + 进度
  const budgets = await store.listBudgets();
  const totalBudget = budgets.find((b) => !b.categoryId && b.month === curMonth);
  let budgetHtml = '';
  if (totalBudget) {
    const pct = totalBudget.limit > 0 ? (expense / totalBudget.limit) * 100 : 0;
    const over = expense > totalBudget.limit;
    const fc = pct >= 100 ? 'danger' : pct >= 80 ? 'warn' : '';
    budgetHtml = `
      <div class="stats-budget card">
        <div class="card-title">${fmtMonthZh(curMonth)}预算进度 ${over ? '<small>已超支</small>' : ''}</div>
        <div class="budget-progress">
          <div class="budget-bar"><div class="budget-fill ${fc}" style="width:${Math.min(pct, 100)}%"></div></div>
        </div>
        <div class="budget-meta">
          <span>已用 ${fmtMoney(expense)}</span>
          <span>${fmtMoney(totalBudget.limit)}</span>
        </div>
        <div class="budget-meta">
          <span style="color:${over ? 'var(--danger)' : pct >= 80 ? 'var(--warn)' : 'var(--text-2)'}">${over ? `超支 ${fmtMoney(expense - totalBudget.limit)}` : `剩余 ${fmtMoney(Math.max(totalBudget.limit - expense, 0))}`}</span>
        </div>
      </div>`;
  }

  // 日平均支出（本月已过天数，若非本月则用整月）
  const todayDay = curMonth === monthOf(now) ? now.getDate() : new Date(+curMonth.slice(0, 4), +curMonth.slice(5), 0).getDate();
  const avgExpense = todayDay > 0 ? expense / todayDay : 0;

  const renderMain = () => {
    if (statsView === 'category') renderCategory();
    else if (statsView === 'trend') renderTrend();
    else if (statsView === 'weekday') renderWeekday();
    else if (statsView === 'tag') renderTag();
    else if (statsView === 'report') renderReport();
    else renderAccount();
  };

  content.innerHTML = `
    ${statsView === 'report' ? `
      <div class="month-picker" style="margin-bottom:12px">
        <button class="mp-nav" id="mp-prev">‹</button>
        <div class="mp-label" id="mp-label">${statsYear} 年</div>
        <button class="mp-nav" id="mp-next">›</button>
      </div>
      ${statsYear !== now.getFullYear() ? `<button class="btn ghost" id="mp-today" style="margin-bottom:14px">回到今年</button>` : ''}
    ` : `
      <div class="month-picker" style="margin-bottom:12px">
        <button class="mp-nav" id="mp-prev">‹</button>
        <div class="mp-label" id="mp-label">${fmtMonthZh(curMonth)}</div>
        <button class="mp-nav" id="mp-next">›</button>
      </div>
      ${curMonth !== monthOf(now) ? `<button class="btn ghost" id="mp-today" style="margin-bottom:14px">回到本月</button>` : ''}
    `}
    ${statsView !== 'report' ? `
    <div class="stats-summary">
      <div class="stat-box in"><div class="sb-label">本月收入</div><div class="sb-val">${fmtMoney(income)}</div></div>
      <div class="stat-box out"><div class="sb-label">本月支出</div><div class="sb-val">${fmtMoney(expense)}</div></div>
      <div class="stat-box"><div class="sb-label">结余</div><div class="sb-val">${fmtMoney(income - expense)}</div></div>
    </div>
    <div class="stats-extra">
      <div class="se-item"><span class="se-l">日平均支出</span><span class="se-v">${fmtMoney(avgExpense)}</span></div>
      <div class="se-item"><span class="se-l">环比上月支出</span>
        <span class="se-v ${expenseDiff !== null && expenseDiff > 0 ? 'up' : expenseDiff !== null && expenseDiff < 0 ? 'down' : ''}">
          ${expenseDiff === null ? '—' : (expenseDiff > 0 ? '↑ ' : expenseDiff < 0 ? '↓ ' : '＝ ') + Math.abs(expenseDiff).toFixed(1) + '%'}
        </span>
      </div>
      <div class="se-item"><span class="se-l">统计天数</span><span class="se-v">${todayDay} 天</span></div>
    </div>
    ${budgetHtml}
    <div class="seg" id="type-seg">
      <button class="${statsType === 'expense' ? 'active' : ''}" data-t="expense">支出</button>
      <button class="${statsType === 'income' ? 'active' : ''}" data-t="income">收入</button>
    </div>
    ` : ''}
    <div class="chart-tabs" id="view-tabs">
      <button class="${statsView === 'category' ? 'active' : ''}" data-v="category">分类占比</button>
      <button class="${statsView === 'weekday' ? 'active' : ''}" data-v="weekday">星期分析</button>
      <button class="${statsView === 'trend' ? 'active' : ''}" data-v="trend">收支趋势</button>
      <button class="${statsView === 'account' ? 'active' : ''}" data-v="account">账户分布</button>
      <button class="${statsView === 'tag' ? 'active' : ''}" data-v="tag">标签分析</button>
      <button class="${statsView === 'report' ? 'active' : ''}" data-v="report">年度报表</button>
    </div>
    <div id="stats-body"></div>
  `;

  document.getElementById('mp-prev').addEventListener('click', () => {
    if (statsView === 'report') { statsYear -= 1; renderStats(); }
    else { statsMonth = shiftMonth(statsMonth, -1); renderStats(); }
  });
  document.getElementById('mp-next').addEventListener('click', () => {
    if (statsView === 'report') { statsYear += 1; renderStats(); }
    else { statsMonth = shiftMonth(statsMonth, 1); renderStats(); }
  });
  const mpToday = document.getElementById('mp-today');
  if (mpToday) mpToday.addEventListener('click', () => {
    if (statsView === 'report') statsYear = new Date().getFullYear();
    else statsMonth = monthOf(new Date());
    renderStats();
  });

  const typeSeg = document.getElementById('type-seg');
  if (typeSeg) typeSeg.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    statsType = b.dataset.t; renderStats();
  });
  document.getElementById('view-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    statsView = b.dataset.v; renderStats();
  });

  renderMain();
}

function shiftMonth(ym, delta) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

// 星期几消费分析
function renderWeekday() {
  const body = document.getElementById('stats-body');
  const tx = bookTx();
  const curMonth = statsMonth;
  const weekSum = [0, 0, 0, 0, 0, 0, 0]; // 周日..周六
  const weekCount = [0, 0, 0, 0, 0, 0, 0];
  tx.forEach((t) => {
    if (monthOf(parseDate(t.date)) !== curMonth) return;
    if (t.type !== statsType) return;
    const wd = parseDate(t.date).getDay();
    weekSum[wd] += t.amount;
    weekCount[wd]++;
  });
  const total = weekSum.reduce((s, v) => s + v, 0);
  const max = Math.max(...weekSum, 1);
  const items = WEEKDAYS_CN.map((name, i) => {
    const v = weekSum[i];
    const pct = max > 0 ? (v / max) * 100 : 0;
    const share = total > 0 ? ((v / total) * 100) : 0;
    return `
      <div class="tx-item" style="padding:7px 0">
        <div class="tx-main">
          <div class="tx-name">${name}</div>
          <div class="wd-bar"><div class="wd-fill" style="width:${pct}%"></div></div>
        </div>
        <div style="text-align:right">
          <div class="tx-amount ${statsType}">${fmtMoney(v)}</div>
          <div style="font-size:11px;color:var(--text-3)">${weekCount[i] ? weekCount[i] + '笔 · ' : ''}${share.toFixed(0)}%</div>
        </div>
      </div>`;
  });
  body.innerHTML = `
    <div class="card">
      <div class="card-title">星期几${statsType === 'expense' ? '支出' : '收入'}最多 <small>${fmtMonthZh(curMonth)}</small></div>
      ${total > 0 ? items.join('') : `<div class="empty"><div class="e-ico">📅</div><p>本月暂无数据</p></div>`}
    </div>
  `;
}

// 分类占比
function renderCategory() {
  const body = document.getElementById('stats-body');
  const tx = state.txCache;
  const curMonth = monthOf(new Date());
  const catMap = currentCatMap();

  const agg = {};
  tx.forEach((t) => {
    if (monthOf(parseDate(t.date)) !== curMonth) return;
    if (t.type !== statsType) return;
    const cid = t.categoryId;
    if (!agg[cid]) agg[cid] = 0;
    agg[cid] += t.amount;
  });

  const data = Object.keys(agg).map((cid) => {
    const c = catMap[cid] || { name: '未分类', icon: '📦', color: '#9ca3af' };
    return { id: cid, label: c.name, value: agg[cid], color: c.color, icon: c.icon };
  }).sort((a, b) => b.value - a.value);

  const total = data.reduce((s, d) => s + d.value, 0);

  // 大额支出：本月单笔 >= 500 的支出（仅支出类型）
  // 上月同类型各分类金额（用于对比）
  const pm = shiftMonth(statsMonth, -1);
  const prevAgg = {};
  tx.forEach((t) => {
    if (monthOf(parseDate(t.date)) !== pm) return;
    if (t.type !== statsType) return;
    const cid = t.categoryId;
    if (!prevAgg[cid]) prevAgg[cid] = 0;
    prevAgg[cid] += t.amount;
  });

  // 分类对比区块：按分类 id 对比本月 vs 上月
  const compareHtml = data.length ? `
    <div class="card">
      <div class="card-title">对比上月 <small>本月 vs 上月</small></div>
      ${data.slice(0, 8).map((d) => {
        const curV = d.value;
        const prevV = d.id && prevAgg[d.id] ? prevAgg[d.id] : 0;
        const diffPct = prevV > 0 ? ((curV - prevV) / prevV) * 100 : (curV > 0 ? 100 : 0);
        const arrow = diffPct > 0 ? '↑' : diffPct < 0 ? '↓' : '＝';
        const cls = diffPct > 0 ? 'up' : diffPct < 0 ? 'down' : '';
        return `<div class="tx-item" style="padding:9px 0">
          <span class="tx-cat-ico" style="background:${d.color}22">${d.icon}</span>
          <div class="tx-main"><div class="tx-name">${esc(d.label)}</div><div class="tx-note">上月 ${fmtMoney(prevV)}</div></div>
          <div style="text-align:right"><div class="tx-amount ${statsType === 'expense' ? 'expense' : 'income'}">${fmtMoney(curV)}</div><div style="font-size:11px;color:${cls === 'up' ? 'var(--danger)' : cls === 'down' ? 'var(--income)' : 'var(--text-3)'}">${arrow} ${Math.abs(diffPct).toFixed(0)}%</div></div>
        </div>`;
      }).join('')}
    </div>` : '';

  const bigThreshold = 500;
  const bigTx = statsType === 'expense'
    ? tx.filter((t) => t.type === 'expense' && t.amount >= bigThreshold && monthOf(parseDate(t.date)) === curMonth)
        .sort((a, b) => b.amount - a.amount)
    : [];
  const bigHtml = bigTx.length ? `
    <div class="card">
      <div class="card-title">大额支出 <small>单笔 ≥ ${bigThreshold} 元</small></div>
      <div class="tx-list">${bigTx.slice(0, 8).map((t) => {
        const c = catMap[t.categoryId];
        return `<div class="tx-item" style="padding:9px 0">
          <span class="tx-cat-ico" style="background:${(c ? c.color : '#9ca3af')}22">${c ? c.icon : '📦'}</span>
          <div class="tx-main"><div class="tx-name">${c ? esc(c.name) : '未分类'}</div><div class="tx-note">${esc(t.note || '')} ${t.date || ''}</div></div>
          <div class="tx-amount expense">${fmtMoney(t.amount)}</div>
        </div>`;
      }).join('')}</div>
    </div>` : '';

  body.innerHTML = `
    <div class="card">
      <div class="card-title">${statsType === 'expense' ? '支出' : '收入'}分类占比 <small>本月</small></div>
      <div id="donut-box"></div>
    </div>
    ${bigHtml}
    ${compareHtml}
    ${data.length ? `<div class="card">
      <div class="card-title">分类排行</div>
      ${data.map((d) => {
        const pct = total > 0 ? Math.round((d.value / total) * 100) : 0;
        return `<div class="tx-item" style="padding:9px 0">
          <span class="tx-cat-ico" style="background:${d.color}22">${d.icon}</span>
          <div class="tx-main"><div class="tx-name">${esc(d.label)}</div></div>
          <div style="text-align:right"><div class="tx-amount ${statsType === 'expense' ? 'expense' : 'income'}">${fmtMoney(d.value)}</div><div style="font-size:11px;color:#9ca3af">${pct}%</div></div>
        </div>`;
      }).join('')}
    </div>` : `<div class="empty"><div class="e-ico">📊</div><p>本月暂无${statsType === 'expense' ? '支出' : '收入'}数据</p></div>`}
  `;

  charts.donut(document.getElementById('donut-box'), data, {
    centerTop: `${statsType === 'expense' ? '支出' : '收入'}`,
    centerBottom: total > 0 ? fmtMoney(total) : '',
  });
}

// 收支趋势
function renderTrend() {
  const body = document.getElementById('stats-body');
  const tx = bookTx();
  const now = new Date();
  const isYear = statsRange === 'year';

  // 近6月或近30天
  let labels = [], values = [];
  const data = { income: [], expense: [] };

  if (isYear) {
    // 近12个月
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const ym = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
      labels.push(`${d.getMonth() + 1}月`);
      data.income.push(0); data.expense.push(0);
      tx.forEach((t) => {
        if (monthOf(parseDate(t.date)) !== ym) return;
        if (t.type === 'income') data.income[data.income.length - 1] += t.amount;
        else if (t.type === 'expense') data.expense[data.expense.length - 1] += t.amount;
      });
    }
  } else {
    // 本月每天
    const curYm = monthOf(now);
    const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    for (let d = 1; d <= days; d++) {
      const day = `${curYm}-${pad(d)}`;
      labels.push(String(d));
      data.income.push(0); data.expense.push(0);
      tx.forEach((t) => {
        if (t.date !== day) return;
        if (t.type === 'income') data.income[data.income.length - 1] += t.amount;
        else if (t.type === 'expense') data.expense[data.expense.length - 1] += t.amount;
      });
    }
  }

  body.innerHTML = `
    <div class="chart-tabs" id="range-tabs" style="margin-top:0">
      <button class="${!isYear ? 'active' : ''}" data-r="month">本月</button>
      <button class="${isYear ? 'active' : ''}" data-r="year">近一年</button>
    </div>
    <div class="card">
      <div class="card-title">支出趋势</div>
      <div id="line-expense"></div>
    </div>
    <div class="card">
      <div class="card-title">收入趋势</div>
      <div id="line-income"></div>
    </div>
  `;

  document.getElementById('range-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    statsRange = b.dataset.r; renderTrend();
  });

  charts.lineChart(document.getElementById('line-expense'), labels.map((l, i) => ({ label: l, value: data.expense[i] })), { color: '#ef4444' });
  charts.lineChart(document.getElementById('line-income'), labels.map((l, i) => ({ label: l, value: data.income[i] })), { color: '#10b981' });
}

// 账户分布
function renderAccount() {
  const body = document.getElementById('stats-body');
  const accounts = state.accounts;
  const tx = bookTx();
  const curMonth = statsMonth;

  // 各账户本月收支净额
  const net = {};
  accounts.forEach((a) => { net[a.id] = a.initialBalance || 0; });
  tx.forEach((t) => {
    if (monthOf(parseDate(t.date)) !== curMonth) return;
    if (t.type === 'income') net[t.accountId] = (net[t.accountId] || 0) + t.amount;
    else if (t.type === 'expense') net[t.accountId] = (net[t.accountId] || 0) - t.amount;
    else if (t.type === 'transfer') {
      net[t.accountId] = (net[t.accountId] || 0) - t.amount;
      net[t.toAccountId] = (net[t.toAccountId] || 0) + t.amount;
    }
  });

  const data = accounts.map((a) => ({ label: `${a.icon} ${a.name}`, value: Math.max(net[a.id] || 0, 0), color: a.color }));

  body.innerHTML = `
    <div class="card">
      <div class="card-title">账户余额分布</div>
      <div id="acct-donut"></div>
    </div>
    <div class="card">
      <div class="card-title">账户明细</div>
      ${accounts.map((a) => `<div class="tx-item" style="padding:9px 0">
        <span class="tx-cat-ico" style="background:${a.color}22">${a.icon}</span>
        <div class="tx-main"><div class="tx-name">${esc(a.name)}</div></div>
        <div class="tx-amount income">${fmtMoney(net[a.id] || 0)}</div>
      </div>`).join('')}
    </div>
  `;

  charts.donut(document.getElementById('acct-donut'), data, {
    centerTop: '账户总余额',
    centerBottom: fmtMoney(data.reduce((s, d) => s + d.value, 0)),
  });
}

// ---------- 标签分析 ----------
const TAG_COLORS = ['#f97316', '#3b82f6', '#ec4899', '#8b5cf6', '#f59e0b', '#ef4444', '#14b8a6', '#06b6d4', '#6366f1', '#10b981', '#22c55e', '#84cc16'];

function renderTag() {
  const body = document.getElementById('stats-body');
  const tx = bookTx();
  const curMonth = statsMonth;

  // 按标签聚合：一笔账单的金额计入其每个标签
  const agg = {}, count = {};
  tx.forEach((t) => {
    if (monthOf(parseDate(t.date)) !== curMonth) return;
    if (t.type !== statsType) return;
    const tags = (t.tags || []).map((x) => String(x).trim()).filter(Boolean);
    if (!tags.length) return;
    tags.forEach((tg) => {
      agg[tg] = (agg[tg] || 0) + t.amount;
      count[tg] = (count[tg] || 0) + 1;
    });
  });

  const keys = Object.keys(agg).sort((a, b) => agg[b] - agg[a]);
  const total = keys.reduce((s, k) => s + agg[k], 0);
  const colorOf = (i) => TAG_COLORS[i % TAG_COLORS.length];

  body.innerHTML = `
    ${keys.length ? `<div class="card">
      <div class="card-title">${statsType === 'expense' ? '支出' : '收入'}标签占比 <small>${fmtMonthZh(curMonth)}</small></div>
      <div id="tag-donut"></div>
    </div>` : ''}
    ${keys.length ? `<div class="card">
      <div class="card-title">标签排行</div>
      ${keys.map((k, i) => {
        const pct = total > 0 ? Math.round((agg[k] / total) * 100) : 0;
        return `<div class="tx-item" style="padding:9px 0">
          <span class="tx-cat-ico" style="background:${colorOf(i)}22">#</span>
          <div class="tx-main"><div class="tx-name">${esc(k)}</div><div class="tx-note">${count[k]} 笔</div></div>
          <div style="text-align:right"><div class="tx-amount ${statsType}">${fmtMoney(agg[k])}</div><div style="font-size:11px;color:var(--text-3)">${pct}%</div></div>
        </div>`;
      }).join('')}
    </div>` : `<div class="empty"><div class="e-ico">🏷️</div><p>${fmtMonthZh(curMonth)}还没有标签，记账时可给账单加标签</p></div>`}
  `;

  if (keys.length) {
    charts.donut(document.getElementById('tag-donut'), keys.map((k, i) => ({ label: k, value: agg[k], color: colorOf(i) })), {
      centerTop: `${statsType === 'expense' ? '支出' : '收入'}标签`,
      centerBottom: total > 0 ? fmtMoney(total) : '',
    });
  }
}

// ---------- 年度报表 ----------
async function renderReport() {
  const body = document.getElementById('stats-body');
  const tx = bookTx();
  const year = statsYear;

  // 全年各月收支
  const monthly = [];
  for (let m = 1; m <= 12; m++) {
    monthly.push({ ym: `${year}-${pad(m)}`, income: 0, expense: 0 });
  }
  tx.forEach((t) => {
    const d = parseDate(t.date);
    if (d.getFullYear() !== year) return;
    const idx = Number(d.getMonth());
    if (t.type === 'income') monthly[idx].income += t.amount;
    else if (t.type === 'expense') monthly[idx].expense += t.amount;
  });

  let income = 0, expense = 0;
  monthly.forEach((m) => { income += m.income; expense += m.expense; });
  const balance = income - expense;
  const days = (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)) ? 366 : 365;
  const avgExpense = expense / days;

  const maxExp = monthly.reduce((best, m, i) => (m.expense > monthly[best].expense ? i : best), 0);
  const maxInc = monthly.reduce((best, m, i) => (m.income > monthly[best].income ? i : best), 0);
  const maxExpMonth = monthly[maxExp].expense > 0 ? `${Number(monthly[maxExp].ym.slice(5))}月` : '—';
  const maxIncMonth = monthly[maxInc].income > 0 ? `${Number(monthly[maxInc].ym.slice(5))}月` : '—';

  // 预算执行：该年各月总预算 vs 实际支出
  const budgets = await store.listBudgets();
  const budgetRows = monthly.map((m, i) => {
    const b = budgets.find((x) => !x.categoryId && x.month === m.ym);
    if (!b) return null;
    const pct = b.limit > 0 ? (m.expense / b.limit) * 100 : 0;
    return { label: `${i + 1}月`, limit: b.limit, spent: m.expense, pct };
  }).filter(Boolean);

  const balanceData = monthly.map((m) => ({
    label: `${m.ym.slice(5)}月`,
    value: m.income - m.expense,
    color: (m.income - m.expense) >= 0 ? '#10b981' : '#ef4444',
  }));

  body.innerHTML = `
    <div class="stats-summary" style="margin-bottom:14px">
      <div class="stat-box in"><div class="sb-label">全年收入</div><div class="sb-val">${fmtMoney(income)}</div></div>
      <div class="stat-box out"><div class="sb-label">全年支出</div><div class="sb-val">${fmtMoney(expense)}</div></div>
      <div class="stat-box"><div class="sb-label">结余</div><div class="sb-val">${fmtMoney(balance)}</div></div>
    </div>
    <div class="stats-extra" style="margin-bottom:14px">
      <div class="se-item"><span class="se-l">日均支出</span><span class="se-v">${fmtMoney(avgExpense)}</span></div>
      <div class="se-item"><span class="se-l">支出最高月</span><span class="se-v">${maxExpMonth}</span></div>
      <div class="se-item"><span class="se-l">收入最高月</span><span class="se-v">${maxIncMonth}</span></div>
    </div>
    <div class="card">
      <div class="card-title">各月支出走势</div>
      <div id="r-expense-line"></div>
    </div>
    <div class="card">
      <div class="card-title">各月收入走势</div>
      <div id="r-income-line"></div>
    </div>
    <div class="card">
      <div class="card-title">月度结余</div>
      <div id="r-balance-bar"></div>
    </div>
    <div class="card">
      <div class="card-title">预算执行 <small>${year} 年</small></div>
      ${budgetRows.length ? budgetRows.map((r) => {
        const over = r.spent > r.limit;
        const fc = r.pct >= 100 ? 'danger' : r.pct >= 80 ? 'warn' : '';
        return `<div class="tx-item" style="padding:9px 0">
          <div class="tx-main">
            <div class="tx-name">${r.label}</div>
            <div class="budget-progress" style="margin-top:4px"><div class="budget-bar"><div class="budget-fill ${fc}" style="width:${Math.min(r.pct, 100)}%"></div></div></div>
          </div>
          <div style="text-align:right">
            <div class="tx-amount ${over ? 'expense' : ''}">${fmtMoney(r.spent)} / ${fmtMoney(r.limit)}</div>
            <div style="font-size:11px;color:${over ? 'var(--danger)' : r.pct >= 80 ? 'var(--warn)' : 'var(--text-3)'}">${over ? '超支 ' + fmtMoney(r.spent - r.limit) : r.pct.toFixed(0) + '%'}</div>
          </div>
        </div>`;
      }).join('') : `<div class="empty"><div class="e-ico">🎯</div><p>${year} 年还没有设置月预算</p></div>`}
    </div>
  `;

  charts.lineChart(document.getElementById('r-expense-line'), monthly.map((m) => ({ label: `${m.ym.slice(5)}月`, value: m.expense })), { color: '#ef4444' });
  charts.lineChart(document.getElementById('r-income-line'), monthly.map((m) => ({ label: `${m.ym.slice(5)}月`, value: m.income })), { color: '#10b981' });
  charts.barChart(document.getElementById('r-balance-bar'), balanceData, { showValue: true });
}
