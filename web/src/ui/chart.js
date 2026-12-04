const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export function metricChart(series, emptyMessage) {
  const cleaned = (series || []).slice(0, 8).map(s => ({ name: String(s.name || ''), points: (Array.isArray(s.points) ? s.points : []).slice(-2000).filter(p => Number.isFinite(p.step) && Number.isFinite(p.value)) })).filter(s => s.points.length);
  if (!cleaned.length) return `<div class="chart-empty"><span class="chart-symbol">⌁</span><p>${esc(emptyMessage)}</p></div>`;
  const points = cleaned.flatMap(s => s.points);
  const minX = Math.min(...points.map(p => p.step)), maxX = Math.max(...points.map(p => p.step));
  const minY = Math.min(...points.map(p => p.value)), maxY = Math.max(...points.map(p => p.value));
  const x = v => 40 + (v - minX) / (maxX - minX || 1) * 600;
  const y = v => 220 - (v - minY) / (maxY - minY || 1) * 180;
  return `<svg class="metric-chart" viewBox="0 0 680 260" role="img" aria-label="${esc(cleaned.map(s => s.name).join(', '))}"><path d="M40 30V220H650" class="chart-axis"/>${[40,85,130,175,220].map(v => `<path d="M40 ${v}H650" class="chart-grid"/>`).join('')}${cleaned.map((s, i) => `<polyline class="series series-${i}" points="${s.points.map(p => `${x(p.step).toFixed(2)},${y(p.value).toFixed(2)}`).join(' ')}"/>`).join('')}${cleaned.map(s => { const p = s.points.at(-1); return `<circle class="dot" cx="${x(p.step)}" cy="${y(p.value)}" r="3"/>`; }).join('')}<text x="40" y="245">${minX}</text><text x="610" y="245">${maxX}</text><text x="2" y="40">${maxY.toPrecision(3)}</text><text x="2" y="220">${minY.toPrecision(3)}</text></svg><div class="legend">${cleaned.map((s, i) => `<span class="key-${i}">● ${esc(s.name)}</span>`).join('')}</div>`;
}
