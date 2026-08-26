// 微信 / 支付宝账单导入解析器（纯本地解析，不上传）
// 返回统一记录：{ date, time, type, amount, note, tagText }
// type: 'expense' | 'income'

// 简单 CSV 解析（支持引号包裹、转义），返回行数组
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

// 定位表头行：该行需包含 names 中所有关键字
function findHeader(rows, names) {
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (names.every((n) => row.some((c) => String(c).includes(n)))) return i;
  }
  return -1;
}

function parseAmount(s) {
  const n = parseFloat(String(s).replace(/[¥￥,，\s]/g, ''));
  return Math.round(n * 100) / 100;
}

// 归一化日期 "2024-1-2" -> "2024-01-02"
function normDate(d) {
  const m = String(d).match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) return '';
  return `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
}

// 识别文件编码：优先 UTF-8，出现乱码则回退 GBK
export async function decodeBillFile(file) {
  const buf = await file.arrayBuffer();
  let text;
  try { text = new TextDecoder('utf-8').decode(buf); }
  catch { text = new TextDecoder().decode(buf); }
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  // UTF-8 解码出来全是替换符说明实际是 GBK 编码（如微信导出文件）
  const sample = text.replace(/\s/g, '').slice(0, 200);
  if (sample.includes('\uFFFD') && sample.replace(/\uFFFD/g, '').length < 20) {
    try { return new TextDecoder('gbk').decode(buf).replace(/^\uFEFF/, ''); }
    catch { /* keep utf-8 */ }
  }
  return text;
}

// ---------- 微信支付账单 ----------
// 表头：交易时间, 交易类型, 交易对方, 商品, 收/支, 金额(元), 支付方式, 当前状态, 交易单号, 商户单号, 备注
export function parseWechat(text) {
  const rows = parseCSV(text);
  const hi = findHeader(rows, ['交易时间', '收/支', '金额(元)']);
  if (hi < 0) throw new Error('未识别到微信账单格式（请确认是从微信支付导出的账单文件）');
  const header = rows[hi].map((h) => String(h).trim());
  const idx = {
    time: header.findIndex((h) => h.includes('交易时间')),
    type: header.findIndex((h) => h.includes('交易类型')),
    peer: header.findIndex((h) => h.includes('交易对方')),
    goods: header.findIndex((h) => h.includes('商品')),
    flow: header.findIndex((h) => h.includes('收/支')),
    amount: header.findIndex((h) => h.includes('金额(元)')),
    status: header.findIndex((h) => h.includes('当前状态')),
    note: header.findIndex((h) => h.includes('备注')),
  };

  const out = [];
  for (let i = hi + 1; i < rows.length; i++) {
    const r = rows[i];
    if (idx.flow < 0 || idx.amount < 0) continue;
    const flow = (r[idx.flow] || '').trim();
    if (flow !== '收入' && flow !== '支出') continue; // 忽略"其他"
    // 忽略已退款（避免重复记账）——金额为 0 的退款单跳过
    const amount = parseAmount(r[idx.amount]);
    if (!amount || amount <= 0) continue;
    const dt = (r[idx.time] || '').trim();
    const date = normDate(dt);
    if (!date) continue;
    const time = dt.includes(' ') ? dt.split(' ')[1].slice(0, 5) : '';
    const peer = (r[idx.peer] || '').trim();
    const goods = (r[idx.goods] || '').trim();
    const ttype = (r[idx.type] || '').trim();
    // 备注优先，其次商品名，再其次交易对方
    let note = (r[idx.note] || '').trim();
    if (!note) note = goods || peer;
    // 标签：交易对方 + 交易类型
    const tagText = [peer, ttype].filter(Boolean).join(' ');
    out.push({ date, time, type: flow === '收入' ? 'income' : 'expense', amount, note, tagText });
  }
  if (!out.length) throw new Error('文件里没有找到可导入的收入/支出记录');
  return out;
}

// ---------- 支付宝账单 ----------
// 表头：交易号, 商家订单号, 交易创建时间, 付款时间, ..., 类型, 交易对方, 商品名称, 金额（元）, 收/支, 交易状态, ..., 备注, 资金状态
export function parseAlipay(text) {
  const rows = parseCSV(text);
  const hi = findHeader(rows, ['收/支', '金额（元）']);
  if (hi < 0) throw new Error('未识别到支付宝账单格式（请确认是从支付宝导出的账单文件）');
  const header = rows[hi].map((h) => String(h).trim());
  const pick = (...names) => {
    for (const n of names) {
      const k = header.findIndex((h) => h.includes(n));
      if (k >= 0) return k;
    }
    return -1;
  };
  const idx = {
    time: pick('交易创建时间', '交易时间', '付款时间'),
    peer: pick('交易对方'),
    goods: pick('商品名称', '商品'),
    flow: pick('收/支'),
    amount: pick('金额（元）', '金额'),
    status: pick('交易状态'),
    note: pick('备注'),
  };

  const out = [];
  for (let i = hi + 1; i < rows.length; i++) {
    const r = rows[i];
    if (idx.flow < 0 || idx.amount < 0) continue;
    const flow = (r[idx.flow] || '').trim();
    if (flow !== '收入' && flow !== '支出') continue; // 忽略"不计收支"
    const amount = parseAmount(r[idx.amount]);
    if (!amount || amount <= 0) continue;
    // 跳过"交易关闭"等未成功的记录
    const status = (r[idx.status] || '').trim();
    if (status && /关闭|失败|创建中/.test(status)) continue;
    const dt = (r[idx.time] || '').trim();
    const date = normDate(dt);
    if (!date) continue;
    const time = dt.includes(' ') ? dt.split(' ')[1].slice(0, 5) : '';
    const peer = (r[idx.peer] || '').trim();
    const goods = (r[idx.goods] || '').trim();
    const ttype = (r[header.findIndex((h) => h.includes('类型'))] || '').trim();
    let note = (r[idx.note] || '').trim();
    if (!note) note = goods || peer;
    const tagText = [peer, ttype].filter(Boolean).join(' ');
    out.push({ date, time, type: flow === '收入' ? 'income' : 'expense', amount, note, tagText });
  }
  if (!out.length) throw new Error('文件里没有找到可导入的收入/支出记录');
  return out;
}
