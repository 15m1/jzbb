// 手写 SVG 图表（饼图 / 环形图 / 折线 / 柱状），零依赖，离线可用
import { fmtMoney } from './util.js';

const NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}

// 环形/饼图 data: [{label, value, color}]
export function donut(container, data, opts = {}) {
  const { radius = 90, hole = 62, showLegend = true } = opts;
  container.innerHTML = '';
  const total = data.reduce((s, d) => s + (d.value || 0), 0);
  const size = radius * 2 + 40;

  const wrap = document.createElement('div');
  wrap.className = 'donut-wrap';

  const svg = el('svg', { viewBox: `0 0 ${size} ${size}`, width: size, height: size });
  const cx = size / 2, cy = size / 2;

  const C = 2 * Math.PI * radius;
  let acc = 0;
  const gaps = data.length > 1 ? 2 : 0;

  data.forEach((d) => {
    if (d.value <= 0) return;
    const frac = d.value / total;
    const len = Math.max(frac * C - gaps, 0);
    const offset = acc * C;
    const dash = `${len} ${C - len}`;
    const e = el('circle', {
      cx, cy, r: radius,
      fill: 'none',
      stroke: d.color,
      'stroke-width': radius - hole,
      'stroke-dasharray': dash,
      'stroke-dashoffset': -offset,
      transform: `rotate(-90 ${cx} ${cy})`,
    }, svg);
    if (len > 0.5) {
      e.style.opacity = '0';
      e.style.transition = 'opacity .6s ease';
      requestAnimationFrame(() => { e.style.opacity = '1'; });
    }
    acc += frac;
  });

  // 中心文字
  const center = el('text', { x: cx, y: cy - 4, 'text-anchor': 'middle', class: 'donut-center' }, svg);
  center.textContent = opts.centerTop || '';
  const centerSub = el('text', { x: cx, y: cy + 18, 'text-anchor': 'middle', class: 'donut-center-sub' }, svg);
  centerSub.textContent = opts.centerBottom || (total > 0 ? '¥' + fmtMoney(total).replace(/^\-/, '') : '暂无');

  wrap.appendChild(svg);

  if (showLegend && data.length) {
    const legend = document.createElement('div');
    legend.className = 'chart-legend';
    const sorted = [...data].sort((a, b) => b.value - a.value);
    sorted.forEach((d) => {
      const item = document.createElement('div');
      item.className = 'legend-item';
      const dot = document.createElement('span');
      dot.className = 'legend-dot';
      dot.style.background = d.color;
      const name = document.createElement('span');
      name.className = 'legend-name';
      name.textContent = d.label;
      const val = document.createElement('span');
      val.className = 'legend-val';
      const pct = total > 0 ? Math.round((d.value / total) * 100) : 0;
      val.textContent = `${fmtMoney(d.value)} · ${pct}%`;
      item.append(dot, name, val);
      legend.appendChild(item);
    });
    wrap.appendChild(legend);
  }

  container.appendChild(wrap);
  return wrap;
}

// 折线图 points: [{label, value}]
export function lineChart(container, points, opts = {}) {
  const { height = 180, color = '#3b82f6', fill = true } = opts;
  container.innerHTML = '';
  const W = 560, H = height;
  const padX = 10, padTop = 18, padBottom = 24;
  const maxV = Math.max(...points.map((p) => p.value), 1);
  const minV = Math.min(...points.map((p) => p.value), 0);
  const range = maxV - minV || 1;

  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', preserveAspectRatio: 'none' });
  const innerW = W - padX * 2;
  const innerH = H - padTop - padBottom;
  const n = points.length;

  const x = (i) => n > 1 ? padX + (innerW * i) / (n - 1) : padX + innerW / 2;
  const y = (v) => padTop + innerH - ((v - minV) / range) * innerH;

  if (fill && points.length > 1) {
    let d = `M ${x(0)} ${y(points[0].value)}`;
    points.forEach((p, i) => { d += ` L ${x(i)} ${y(p.value)}`; });
    d += ` L ${x(points.length - 1)} ${H - padBottom} L ${x(0)} ${H - padBottom} Z`;
    el('path', { d, fill: color, opacity: '0.12' }, svg);
  }

  let d = '';
  points.forEach((p, i) => {
    d += (i === 0 ? 'M' : ' L') + ` ${x(i)} ${y(p.value)}`;
  });
  if (points.length > 0) el('path', { d, fill: 'none', stroke: color, 'stroke-width': 3, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, svg);

  // 点
  points.forEach((p, i) => {
    el('circle', { cx: x(i), cy: y(p.value), r: 4, fill: color, stroke: '#fff', 'stroke-width': 2 }, svg);
  });

  // X 轴标签（抽样显示）
  const labelStep = Math.max(1, Math.ceil(n / 6));
  points.forEach((p, i) => {
    if (i % labelStep !== 0 && i !== n - 1) return;
    const t = el('text', { x: x(i), y: H - 6, 'text-anchor': 'middle', class: 'axis-label' }, svg);
    t.textContent = p.label;
  });

  container.appendChild(svg);
}

// 柱状图 data: [{label, value, color?}]，支持正负值（0 为基准线）
export function barChart(container, data, opts = {}) {
  const { height = 200, showValue = false } = opts;
  container.innerHTML = '';
  const W = 560, H = height;
  const padX = 14, padTop = showValue ? 26 : 14, padBottom = 26;
  const maxV = Math.max(...data.map((d) => d.value), 1);
  const minV = Math.min(...data.map((d) => d.value), 0);
  const range = (maxV - minV) || 1;
  const innerW = W - padX * 2;
  const innerH = H - padTop - padBottom;
  const n = data.length;
  const slot = innerW / n;
  const barW = Math.min(slot * 0.6, 48);

  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', preserveAspectRatio: 'none' });
  // 0 基准线位置
  const yBase = padTop + innerH - ((0 - minV) / range) * innerH;
  data.forEach((d, i) => {
    const x = padX + i * slot + (slot - barW) / 2;
    let y = yBase, h = 0;
    if (d.value >= 0) {
      h = (d.value / range) * innerH;
      y = yBase - h;
    } else {
      h = (-d.value / range) * innerH;
      y = yBase;
    }
    const rect = el('rect', { x, y, width: barW, height: h || 1, rx: 6, fill: d.color || '#3b82f6' }, svg);
    if (d.value > 0) {
      rect.style.opacity = '0';
      rect.style.transition = 'opacity .5s ease, transform .5s ease';
      rect.style.transformOrigin = `${x + barW / 2}px ${y}px`;
      requestAnimationFrame(() => { rect.style.opacity = '1'; });
    }
    if (showValue && d.value > 0) {
      const t = el('text', { x: x + barW / 2, y: y - 6, 'text-anchor': 'middle', class: 'axis-label' }, svg);
      t.textContent = d.value >= 10000 ? (d.value / 10000).toFixed(1) + 'w' : String(d.value);
    } else if (showValue && d.value < 0) {
      const t = el('text', { x: x + barW / 2, y: y + h + 14, 'text-anchor': 'middle', class: 'axis-label' }, svg);
      t.textContent = d.value <= -10000 ? (d.value / 10000).toFixed(1) + 'w' : String(d.value);
    }
    const lt = el('text', { x: x + barW / 2, y: H - 8, 'text-anchor': 'middle', class: 'axis-label' }, svg);
    lt.textContent = d.label;
  });
  // 基准虚线
  el('line', { x1: padX, y1: yBase, x2: W - padX, y2: yBase, stroke: '#9ca3af', 'stroke-width': 1, 'stroke-dasharray': '3 3', opacity: '0.4' }, svg);
  container.appendChild(svg);
}
