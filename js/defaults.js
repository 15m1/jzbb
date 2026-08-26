// 首次启动时写入默认账户与默认分类（含一级/二级分类结构）
import * as db from './db.js';
import { sid } from './util.js';

export const DEFAULT_ACCOUNT_ID = 'default';

// 一级分类：餐饮、交通、购物、居住、娱乐、医疗、教育、人情、通讯、旅行、其他
// 二级分类挂在 parentId 之下
export async function ensureDefaults() {
  const accs = await db.getAll('accounts');
  if (!accs.length) {
    await db.putMany('accounts', [
      { id: DEFAULT_ACCOUNT_ID, name: '现金', type: 'cash', icon: '💵', color: '#10b981', sort: 1 },
      { id: sid(), name: '银行卡', type: 'bank', icon: '💳', color: '#3b82f6', sort: 2 },
      { id: sid(), name: '支付宝', type: 'e-wallet', icon: '📱', color: '#22c55e', sort: 3 },
      { id: sid(), name: '微信', type: 'e-wallet', icon: '💬', color: '#06b6d4', sort: 4 },
    ]);
  }

  const cats = await db.getAll('categories');
  if (!cats.length) {
    // 全新安装：写入默认两级分类
    const built = buildDefaultCategoryTree();
    await db.putMany('categories', built);
  } else if (cats.some((c) => c.parentId === undefined)) {
    // 旧版本迁移：旧分类无 parentId 字段，为一级分类补充二级分类（保留原 id 以免账单失效）
    const migrate = await buildMigrationCategories(cats);
    await db.putMany('categories', migrate);
  }

  // 账本：无账本时创建默认账本，并给旧账单/周期账单补 bookId
  const ledgers = await db.getAll('ledgers');
  let defaultLedger = ledgers[0];
  if (!ledgers.length) {
    defaultLedger = { id: sid(), name: '个人账本', icon: '📒', color: '#10b981', sort: 1, createdAt: Date.now() };
    await db.put('ledgers', defaultLedger);
  }
  const txs = await db.getAll('transactions');
  if (txs.some((t) => !t.bookId)) {
    for (const t of txs) {
      if (!t.bookId) { t.bookId = defaultLedger.id; await db.put('transactions', t); }
    }
  }
  const recs = await db.getAll('recurring');
  if (recs.some((r) => !r.bookId)) {
    for (const r of recs) {
      if (!r.bookId) { r.bookId = defaultLedger.id; await db.put('recurring', r); }
    }
  }

  // 预设记账模板（仅当 templates 为空时写入，需按分类名匹配）
  const tpls = await db.getAll('templates');
  if (!tpls.length) {
    const allCats = await db.getAll('categories');
    const findCat = (names) => {
      for (const n of names) {
        const c = allCats.find((x) => x.name === n);
        if (c) return c;
      }
      return null;
    };
    const defaults = [
      { name: '早餐', icon: '🥣', type: 'expense', amount: 15, catNames: ['早餐', '餐饮'], note: '' },
      { name: '午餐', icon: '🍚', type: 'expense', amount: 30, catNames: ['午餐', '餐饮'], note: '' },
      { name: '晚餐', icon: '🍜', type: 'expense', amount: 40, catNames: ['晚餐', '餐饮'], note: '' },
      { name: '外卖', icon: '🥡', type: 'expense', amount: 35, catNames: ['外卖', '餐饮'], note: '' },
      { name: '咖啡', icon: '☕', type: 'expense', amount: 25, catNames: ['零食饮料', '餐饮'], note: '' },
      { name: '打车', icon: '🚗', type: 'expense', amount: 20, catNames: ['打车', '交通出行'], note: '' },
      { name: '地铁', icon: '🚇', type: 'expense', amount: 5, catNames: ['公交地铁', '交通出行'], note: '' },
      { name: '电影', icon: '🎬', type: 'expense', amount: 45, catNames: ['电影', '娱乐休闲'], note: '' },
    ];
    const tplArr = [];
    defaults.forEach((d, i) => {
      const cat = findCat(d.catNames);
      tplArr.push({
        id: sid(),
        name: d.name,
        icon: d.icon,
        type: d.type,
        amount: d.amount,
        categoryId: cat ? cat.id : '',
        note: d.note,
        sort: i,
      });
    });
    await db.putMany('templates', tplArr);
  }
}

// 构造默认两级分类树，返回分类数组（含 parentId）
function buildDefaultCategoryTree() {
  const expenseParents = [
    ['餐饮', '🍜', '#f97316'],
    ['交通出行', '🚌', '#3b82f6'],
    ['购物消费', '🛍️', '#ec4899'],
    ['居住物业', '🏠', '#8b5cf6'],
    ['娱乐休闲', '🎮', '#f59e0b'],
    ['医疗健康', '💊', '#ef4444'],
    ['学习教育', '📚', '#14b8a6'],
    ['人情往来', '🎁', '#f43f5e'],
    ['其他支出', '📦', '#6b7280'],
  ];
  const expenseChildren = {
    '餐饮': ['早餐', '午餐', '晚餐', '外卖', '零食饮料', '聚餐'],
    '交通出行': ['公交地铁', '打车', '加油', '停车', '高铁飞机'],
    '购物消费': ['日用品', '服饰', '数码', '美妆', '家居'],
    '居住物业': ['房租', '水电燃气', '物业费', '家居维修'],
    '娱乐休闲': ['电影', '游戏', '旅游', '运动健身', '会员订阅'],
    '医疗健康': ['药品', '门诊', '住院', '体检'],
    '学习教育': ['书刊', '网课', '培训'],
    '人情往来': ['红包', '礼物', '请客'],
  };
  const incomeParents = [
    ['工资薪酬', '💰', '#10b981'],
    ['投资收益', '📈', '#0ea5e9'],
    ['兼职外快', '💼', '#84cc16'],
    ['其他收入', '🧧', '#14b8a6'],
  ];
  const incomeChildren = {
    '工资薪酬': ['月薪', '年终奖', '补贴'],
    '投资收益': ['基金', '股票', '利息', '分红'],
    '兼职外快': ['副业', '稿费', '奖金'],
  };

  const catsArr = [];
  let sort = 0;
  const add = (list, children, type) => {
    list.forEach((p) => {
      const pid = sid();
      catsArr.push({ id: pid, type, name: p[0], icon: p[1], color: p[2], parentId: '', sort: sort++ });
      (children[p[0]] || []).forEach((cname, ci) => {
        catsArr.push({ id: sid(), type, name: cname, icon: p[1], color: p[2], parentId: pid, sort: ci });
      });
    });
  };
  add(expenseParents, expenseChildren, 'expense');
  add(incomeParents, incomeChildren, 'income');
  return catsArr;
}

// 旧版迁移：保留旧一二级分类原 id，按名称匹配补充二级分类
function buildMigrationCategories(oldCats) {
  const normalized = oldCats.map((c) => ({ ...c, parentId: c.parentId || '' }));
  const expenseChildren = {
    '餐饮': ['早餐', '午餐', '晚餐', '外卖', '零食饮料', '聚餐'],
    '交通': ['公交地铁', '打车', '加油', '停车', '高铁飞机'],
    '交通出行': ['公交地铁', '打车', '加油', '停车', '高铁飞机'],
    '购物': ['日用品', '服饰', '数码', '美妆', '家居'],
    '购物消费': ['日用品', '服饰', '数码', '美妆', '家居'],
    '居住': ['房租', '水电燃气', '物业费', '家居维修'],
    '居住物业': ['房租', '水电燃气', '物业费', '家居维修'],
    '娱乐': ['电影', '游戏', '旅游', '运动健身', '会员订阅'],
    '娱乐休闲': ['电影', '游戏', '旅游', '运动健身', '会员订阅'],
    '医疗': ['药品', '门诊', '住院', '体检'],
    '医疗健康': ['药品', '门诊', '住院', '体检'],
    '教育': ['书刊', '网课', '培训'],
    '学习教育': ['书刊', '网课', '培训'],
    '人情': ['红包', '礼物', '请客'],
    '人情往来': ['红包', '礼物', '请客'],
  };
  const incomeChildren = {
    '工资': ['月薪', '年终奖', '补贴'],
    '工资薪酬': ['月薪', '年终奖', '补贴'],
    '奖金': ['年终奖', '绩效'],
    '理财': ['基金', '股票', '利息', '分红'],
    '投资收益': ['基金', '股票', '利息', '分红'],
    '兼职': ['副业', '稿费', '奖金'],
    '兼职外快': ['副业', '稿费', '奖金'],
  };

  const result = [];
  let sort = 999;
  const findParent = (type, name) => normalized.find((c) => c.type === type && !c.parentId && c.name === name);
  normalized.forEach((c) => {
    result.push(c);
    const childrenMap = c.type === 'expense' ? expenseChildren : incomeChildren;
    const kids = childrenMap[c.name] || [];
    kids.forEach((cname, ci) => {
      result.push({ id: sid(), type: c.type, name: cname, icon: c.icon, color: c.color, parentId: c.id, sort: sort++ });
    });
  });
  return result;
}
