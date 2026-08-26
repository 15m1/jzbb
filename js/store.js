// 业务数据 API：账户 / 分类 / 账单 / 预算 / 周期账单
import * as db from './db.js';
import { uid } from './util.js';

// ---------- 账户 ----------
export async function listAccounts() {
  const list = await db.getAll('accounts');
  return list.sort((a, b) => (a.sort || 0) - (b.sort || 0));
}

export async function saveAccount(acc) {
  acc.updatedAt = Date.now();
  return db.put('accounts', acc);
}

export async function deleteAccount(id) {
  // 删除账户前，将相关账单移到默认账户（id 固定 'default'）
  const txs = await db.getAll('transactions');
  const affected = txs.filter((t) => t.accountId === id || t.toAccountId === id);
  for (const t of affected) {
    if (t.accountId === id) t.accountId = 'default';
    if (t.toAccountId === id) t.toAccountId = 'default';
    await db.put('transactions', t);
  }
  return db.del('accounts', id);
}

// ---------- 分类 ----------
export async function listCategories() {
  const list = await db.getAll('categories');
  return list.sort((a, b) => (a.sort || 0) - (b.sort || 0));
}

export async function getCategoriesByType(type) {
  const list = await listCategories();
  return list.filter((c) => c.type === type);
}

export async function saveCategory(cat) {
  return db.put('categories', cat);
}

export async function deleteCategory(id) {
  // 级联删除其二级分类（parentId === id）
  const all = await listCategories();
  const children = all.filter((c) => c.parentId === id);
  for (const ch of children) await db.del('categories', ch.id);
  return db.del('categories', id);
}

// ---------- 账单 ----------
export async function listTransactions() {
  return db.getAll('transactions');
}

export async function saveTransaction(t) {
  t.updatedAt = Date.now();
  return db.put('transactions', t);
}

export async function getTransaction(id) {
  return db.get('transactions', id);
}

export async function deleteTransaction(id) {
  return db.del('transactions', id);
}

// ---------- 预算 ----------
export async function listBudgets() {
  return db.getAll('budgets');
}

export async function saveBudget(b) {
  return db.put('budgets', b);
}

export async function deleteBudget(id) {
  return db.del('budgets', id);
}

// ---------- 周期账单 ----------
export async function listRecurring() {
  return db.getAll('recurring');
}

export async function saveRecurring(r) {
  return db.put('recurring', r);
}

export async function deleteRecurring(id) {
  return db.del('recurring', id);
}

// ---------- 记账模板 ----------
export async function listTemplates() {
  const list = await db.getAll('templates');
  return list.sort((a, b) => (a.sort || 0) - (b.sort || 0));
}

export async function saveTemplate(t) {
  return db.put('templates', t);
}

export async function deleteTemplate(id) {
  return db.del('templates', id);
}

// ---------- 账本 ----------
export async function listLedgers() {
  const list = await db.getAll('ledgers');
  return list.sort((a, b) => (a.sort || 0) - (b.sort || 0));
}

export async function saveLedger(l) {
  l.updatedAt = Date.now();
  return db.put('ledgers', l);
}

export async function deleteLedger(id) {
  return db.del('ledgers', id);
}

// 依据周期生成下一笔账单的日期
export function nextOccurrence(r, fromDate) {
  const base = fromDate ? new Date(fromDate) : new Date();
  const next = new Date(base);
  switch (r.freq) {
    case 'daily': next.setDate(next.getDate() + 1); break;
    case 'weekly': next.setDate(next.getDate() + 7); break;
    case 'monthly':
      next.setMonth(next.getMonth() + 1);
      break;
    case 'yearly': next.setFullYear(next.getFullYear() + 1); break;
    default: break;
  }
  return next;
}

// 由周期账单生成一笔账单，并推进其 nextDate
export async function generateFromRecurring(r, onDate) {
  const t = {
    id: uid(),
    type: r.type,
    amount: r.amount,
    categoryId: r.categoryId,
    accountId: r.accountId,
    bookId: r.bookId || null,
    date: onDate,
    note: r.note || '',
    tags: r.tags || [],
    recurringId: r.id,
    createdAt: Date.now(),
  };
  await db.put('transactions', t);
  r.nextDate = nextOccurrence(r, onDate);
  await db.put('recurring', r);
  return t;
}

// ---------- 数据备份（导出 / 导入 / 清空） ----------
export async function exportAll() {
  const data = {
    app: 'jizhang-local',
    version: 3,
    exportedAt: new Date().toISOString(),
    accounts: await db.getAll('accounts'),
    categories: await db.getAll('categories'),
    transactions: await db.getAll('transactions'),
    budgets: await db.getAll('budgets'),
    recurring: await db.getAll('recurring'),
    templates: await db.getAll('templates'),
    ledgers: await db.getAll('ledgers'),
  };
  return JSON.stringify(data, null, 2);
}

export async function importAll(json) {
  const data = JSON.parse(json);
  if (!data || data.app !== 'jizhang-local') throw new Error('文件格式不正确，不是本应用导出的备份');
  await db.clear('accounts');
  await db.clear('categories');
  await db.clear('transactions');
  await db.clear('budgets');
  await db.clear('recurring');
  await db.clear('templates');
  await db.clear('ledgers');
  if (data.accounts) await db.putMany('accounts', data.accounts);
  if (data.categories) await db.putMany('categories', data.categories);
  if (data.transactions) await db.putMany('transactions', data.transactions);
  if (data.budgets) await db.putMany('budgets', data.budgets);
  if (data.recurring) await db.putMany('recurring', data.recurring);
  if (data.templates) await db.putMany('templates', data.templates);
  if (data.ledgers) await db.putMany('ledgers', data.ledgers);
}

export async function resetAll() {
  await db.clear('accounts');
  await db.clear('categories');
  await db.clear('transactions');
  await db.clear('budgets');
  await db.clear('recurring');
  await db.clear('templates');
  await db.clear('ledgers');
}
