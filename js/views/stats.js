// 统计：分类占比、收支趋势、账户分布
import * as store from '../store.js';
import { state, currentCatMap, currentAccountMap } from '../app.js';
import { charts } from '../app.js';
import { fmtMoney, pad, parseDate, monthOf, fmtMonthZh } from '../util.js';

let statsType = 'expense';
let statsView = 'category'; // category | trend | account
let statsRange = 'month'; // month | year

export async function renderStats() {
  const content = document.getElementById('content');
  const tx = state.txCache;
  const catMap = currentCatMap();

  const now = new Date();
  const curMonth = monthOf(now);
  const curYear = now.getFullYear();
  const prevMonth = (() => {
    const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  })();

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
        <div class="card-title">本月预算进度 ${over ? '<small>已超支</small>' : ''}</div>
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

  // 日平均支出（本月至今）
  const todayDay = now.getDate();
  const avgExpense = todayDay > 0 ? expense / todayDay : 0;

  const renderMain = () => {
    if (statsView === 'category') renderCategory();
    else if (statsView === 'trend') renderTrend();
    else renderAccount();
  };

  content.innerHTML = `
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
      <div class="se-item"><span class="se-l">本月已过天数</span><span class="se-v">${todayDay} 天</span></div>
    </div>
    ${budgetHtml}
    <div class="seg" id="type-seg">
      <button class="${statsType === 'expense' ? 'active' : ''}" data-t="expense">支出</button>
      <button class="${statsType === 'income' ? 'active' : ''}" data-t="income">收入</button>
    </div>
    <div class="chart-tabs" id="view-tabs">
      <button class="${statsView === 'category' ? 'active' : ''}" data-v="category">分类占比</button>
      <button class="${statsView === 'trend' ? 'active' : ''}" data-v="trend">收支趋势</button>
      <button class="${statsView === 'account' ? 'active' : ''}" data-v="account">账户分布</button>
    </div>
    <div id="stats-body"></div>
  `;

  document.getElementById('type-seg').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    statsType = b.dataset.t; renderStats();
  });
  document.getElementById('view-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    statsView = b.dataset.v; renderStats();
  });

  renderMain();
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
  const nowD = new Date();
  const pm = (() => { const d = new Date(nowD.getFullYear(), nowD.getMonth() - 1, 1); return `${d.getFullYear()}-${pad(d.getMonth()+1)}`; })();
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
          <div class="tx-main"><div class="tx-name">${d.label}</div><div class="tx-note">上月 ${fmtMoney(prevV)}</div></div>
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
          <div class="tx-main"><div class="tx-name">${c ? c.name : '未分类'}</div><div class="tx-note">${t.note || ''} ${t.date || ''}</div></div>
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
          <div class="tx-main"><div class="tx-name">${d.label}</div></div>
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
  const tx = state.txCache;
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
  const tx = state.txCache;
  const curMonth = monthOf(new Date());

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
        <div class="tx-main"><div class="tx-name">${a.name}</div></div>
        <div class="tx-amount income">${fmtMoney(net[a.id] || 0)}</div>
      </div>`).join('')}
    </div>
  `;

  charts.donut(document.getElementById('acct-donut'), data, {
    centerTop: '账户总余额',
    centerBottom: fmtMoney(data.reduce((s, d) => s + d.value, 0)),
  });
}
