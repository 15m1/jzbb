// 小米 MiMo 多模态识别：拍票据 → 提取账单字段
// 文档：https://platform.xiaomimimo.com  OpenAI 兼容接口
import { getSettings } from './settings.js';

const BASE = 'https://api.xiaomimimo.com/v1';
const MODEL = 'mimo-v2.5';

// 图片压缩到 maxSize（宽高最大值），返回 base64 dataURL（JPEG）
export function compressImage(file, maxSize = 1280, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('图片格式不支持'));
      img.onload = () => {
        let { width, height } = img;
        const scale = Math.min(1, maxSize / Math.max(width, height));
        width = Math.round(width * scale);
        height = Math.round(height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// 调用 MiMo，识别票据并返回结构化字段
// 返回：{ type, amount, note, date, category, tags }
export async function recognizeReceipt(imageDataUrl) {
  const apiKey = (getSettings().mimoApiKey || '').trim();
  if (!apiKey) throw new Error('请先在「我的 → 设置」中填写 MiMo API Key');

  const prompt = [
    '你是记账助手。请识别这张票据/截图中的消费信息，只输出 JSON，不要任何其他文字。',
    'JSON 字段如下：',
    '- type: 收入还是支出，填 "expense" 或 "income"',
    '- amount: 金额数字（数字类型，两位小数）',
    '- category: 消费分类（如 餐饮、交通、购物），若无法判断则填 "其他"',
    '- note: 一句话备注（如 美团外卖、超市购物），没有则填空字符串',
    '- date: 日期 YYYY-MM-DD，票据上没有则填当前日期',
    '- tags: 标签数组（如 ["外卖"]），没有则填空数组',
    '请确保是合法的 JSON。',
  ].join('\n');

  const resp = await fetch(`${BASE}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: imageDataUrl } },
          ],
        },
      ],
      temperature: 0.1,
    }),
  });

  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    if (resp.status === 401) throw new Error('API Key 无效，请检查设置');
    throw new Error(`识别失败（${resp.status}）：${text.slice(0, 120)}`);
  }

  const data = await resp.json();
  const content = data?.choices?.[0]?.message?.content || '';
  // 提取 JSON（模型可能带 markdown 代码块）
  const m = content.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('识别结果无法解析');
  const parsed = JSON.parse(m[0]);

  return {
    type: parsed.type === 'income' ? 'income' : 'expense',
    amount: Number(parsed.amount) || 0,
    category: String(parsed.category || '').trim(),
    note: String(parsed.note || '').trim(),
    date: /^\d{4}-\d{2}-\d{2}$/.test(parsed.date || '') ? parsed.date : '',
    tags: Array.isArray(parsed.tags) ? parsed.tags.map(String).filter(Boolean) : [],
  };
}
