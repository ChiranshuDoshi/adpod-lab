const NS = 'http://www.w3.org/2000/svg';
const tip = document.getElementById('tip');

export function h(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function s(tag, attrs = {}, text) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  return node;
}

function hover(node, text) {
  node.addEventListener('pointermove', (e) => {
    tip.textContent = text;
    tip.hidden = false;
    tip.style.left = `${Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8)}px`;
    tip.style.top = `${Math.max(8, e.clientY - tip.offsetHeight - 10)}px`;
  });
  node.addEventListener('pointerleave', () => { tip.hidden = true; });
}

export function legend(series) {
  return h('div', { className: 'legend' }, ...series.map((x) => {
    const key = h('i');
    key.style.background = x.color;
    return h('span', {}, key, x.label);
  }));
}

/** Bar with a rounded data end and a square foot on the baseline. */
const barPath = (x, y, w, hh, r = Math.min(4, w)) => `M${x},${y}h${w - r}a${r},${r} 0 0 1 ${r},${r}v${hh - 2 * r}a${r},${r} 0 0 1 ${-r},${r}h${r - w}z`;

/**
 * Grouped horizontal bars.
 * @param {{label: string, values: Record<string, number|null>}[]} groups
 */
export function barChart({ groups, series, format, max }) {
  const [width, left, right, bar] = [560, 150, 60, 16];
  const groupH = series.length * (bar + 2) + 16;
  const height = groups.length * groupH;
  const top = max ?? Math.max(...groups.flatMap((g) => Object.values(g.values)), 0);
  const svg = s('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img' });
  groups.forEach((g, gi) => {
    const y0 = gi * groupH + 8;
    svg.append(s('text', { x: left - 10, y: y0 + (series.length * (bar + 2)) / 2 + 3, 'text-anchor': 'end' }, g.label));
    series.forEach((x, i) => {
      const value = g.values[x.id];
      if (value === null || value === undefined) return;
      const y = y0 + i * (bar + 2);
      const w = top ? (value / top) * (width - left - right) : 0;
      if (w > 0.5) svg.append(s('path', { d: barPath(left, y, w, bar), fill: x.color }));
      svg.append(s('text', { x: left + w + 6, y: y + 12, class: 'value' }, format(value)));
      const hit = s('rect', { x: left, y: y - 1, width: width - left, height: bar + 2, class: 'hit' });
      hover(hit, `${g.label}\n${x.label}: ${format(value)}`);
      svg.append(hit);
    });
  });
  svg.append(s('line', { x1: left, x2: left, y1: 0, y2: height, class: 'grid' }));
  return svg;
}

export function lineChart({ days, series, valueOf, format, ticks }) {
  // A narrow drawing on phones keeps the text readable once the SVG is scaled.
  const [width, height, left, right, top, bottom] = [innerWidth < 800 ? 420 : 1100, 240, 42, 68, 10, 26];
  const [lo, hi] = [ticks[0], ticks.at(-1)];
  const x = (i) => left + (days.length === 1 ? 0.5 : i / (days.length - 1)) * (width - left - right);
  const y = (v) => top + (1 - (v - lo) / (hi - lo)) * (height - top - bottom);
  const svg = s('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img' });
  for (const t of ticks) {
    svg.append(s('line', { x1: left, x2: width - right, y1: y(t), y2: y(t), class: 'grid' }));
    svg.append(s('text', { x: left - 8, y: y(t) + 4, 'text-anchor': 'end' }, format(t)));
  }
  const step = Math.ceil(days.length / (width < 800 ? 4 : 7));
  days.forEach((d, i) => { if (i % step === 0) svg.append(s('text', { x: x(i), y: height - 6, 'text-anchor': 'middle' }, d.slice(5))); });
  for (const line of series) {
    const points = days.map((d, i) => [i, valueOf(line.id, d)]).filter(([, v]) => v !== null);
    if (!points.length) continue;
    svg.append(s('polyline', { points: points.map(([i, v]) => `${x(i)},${y(v)}`).join(' '), fill: 'none', stroke: line.color, 'stroke-width': 2, 'stroke-linejoin': 'round' }));
    const [i, v] = points.at(-1);
    svg.append(s('circle', { cx: x(i), cy: y(v), r: 4, fill: line.color, stroke: 'var(--surface)', 'stroke-width': 2 }));
    svg.append(s('text', { x: x(i) + 10, y: y(v) + 4, class: 'value' }, line.label));
  }
  const cross = s('line', { y1: top, y2: height - bottom, stroke: 'var(--muted)', visibility: 'hidden' });
  svg.append(cross);
  days.forEach((d, i) => {
    const w = (width - left - right) / days.length;
    const hit = s('rect', { x: x(i) - w / 2, y: 0, width: w, height, class: 'hit' });
    hover(hit, [d, ...series.map((l) => { const v = valueOf(l.id, d); return `${l.label}: ${v === null ? 'no data' : format(v)}`; })].join('\n'));
    hit.addEventListener('pointerenter', () => { cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible'); });
    hit.addEventListener('pointerleave', () => cross.setAttribute('visibility', 'hidden'));
    svg.append(hit);
  });
  return svg;
}

export function dataTable(rows) {
  if (!rows.length) return '';
  const keys = Object.keys(rows[0]);
  const show = (v) => (v === null ? '' : typeof v === 'number' && !Number.isInteger(v) ? v.toFixed(4) : String(v));
  return h('details', {}, h('summary', { textContent: 'Show data' }), h('div', { className: 'scroll' }, h('table', {},
    h('tr', {}, ...keys.map((k) => h('th', { textContent: k.replaceAll('_', ' ') }))),
    ...rows.map((r) => h('tr', {}, ...keys.map((k) => h('td', { textContent: show(r[k]) })))))));
}
