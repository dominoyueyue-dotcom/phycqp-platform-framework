import { translate } from './i18n.js';
import { parseCsv, toCsv } from './core/csv.js';
import { PreviewAdapter } from './core/preview-adapter.js';
import { HttpAdapter } from './core/http-adapter.js';
import { BaselineAdapter } from './core/baseline-adapter.js';
import { isNumeric } from './core/baselines.js';
import { metricChart } from './ui/chart.js';

const pages = ['workspace', 'data', 'runs', 'inference', 'analysis', 'settings'];
const marks = { workspace: '▦', data: '▤', runs: '◷', inference: '◎', analysis: '⌁', settings: '⚙' };
const app = document.querySelector('#app');
const requestedLanguage = new URL(location.href).searchParams.get('lang');
let savedLanguage; try { savedLanguage = localStorage.getItem('workspace-language'); } catch {}
const state = {
  lang: requestedLanguage === 'en' || (!requestedLanguage && savedLanguage === 'en') ? 'en' : 'zh',
  page: pages.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'workspace',
  adapter: new PreviewAdapter(), preview: true, local: false, target: '', features: [], capabilities: { methods: [{ id: 'interface-preview', labelKey: 'interfacePreview' }], inference: false },
  data: null, runName: '', parameters: '{}', methodId: 'interface-preview', base: '',
  current: null, runs: [], selected: new Set(), compare: false, result: null, artifacts: [], artifactId: '', inferenceResult: null,
  tab: 'progress', busy: false,
};
let pollHandle, pollPending = false, noticeHandle;
const t = key => translate(state.lang, key);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const active = run => ['queued', 'running', 'paused'].includes(run?.status);
const button = (key, action, disabled = false, kind = '', extra = '') => `<button class="button ${kind}" data-action="${action}" ${disabled ? 'disabled' : ''} ${extra}>${t(key)}</button>`;
const panel = (title, body, extra = '') => `<section class="panel ${extra}"><div class="panel-heading"><h2>${t(title)}</h2></div>${body}</section>`;
const empty = key => `<div class="empty"><span>◇</span><p>${t(key)}</p></div>`;
const fmtDate = value => value && Number.isFinite(new Date(value).getTime()) ? new Intl.DateTimeFormat(state.lang === 'zh' ? 'zh-CN' : 'en', { dateStyle: 'short', timeStyle: 'medium' }).format(new Date(value)) : '—';
const providerLabel = () => state.preview ? t('previewMode') : state.local ? t('basicBaselines') : t('privateService');
const modeNotice = () => state.preview ? t('previewNotice') : state.local ? t('localNotice') : t('connectedNotice');
const numericColumns = () => state.data?.rows.length ? state.data.columns.filter((_, i) => state.data.rows.every(row => isNumeric(row[i]))) : [];
function configureColumns() { const names = numericColumns(); if (!names.includes(state.target)) state.target = names.at(-1) || ''; state.features = names.filter(n => n !== state.target).slice(0, 30); }
const methodLabel = m => m.labelKey ? t(m.labelKey) : m.label;
const statusTag = status => `<span class="status ${esc(status || 'idle')}"><i></i>${t(status || 'idle')}</span>`;

function notify(message) {
  const el = document.querySelector('#notice'); clearTimeout(noticeHandle); el.textContent = message; el.hidden = false;
  noticeHandle = setTimeout(() => { el.hidden = true; }, 5000);
}
function explain(error) {
  const key = String(error?.message || 'requestError');
  return key.startsWith('serviceError:') ? `${t('serviceError')} (${key.split(':')[1]})` : translate(state.lang, key) !== key ? t(key) : t('requestError');
}
async function perform(fn) {
  if (state.busy) return;
  state.busy = true; render();
  try { await fn(); } catch (error) { notify(explain(error)); }
  finally { state.busy = false; render(); }
}
function table(data) {
  const columns = Array.isArray(data?.columns) ? data.columns.slice(0, 10) : [];
  const rows = Array.isArray(data?.rows) ? data.rows.filter(Array.isArray).slice(0, 20) : [];
  if (!columns.length) return empty('resultsEmpty');
  return `<div class="table-scroll"><table><thead><tr>${columns.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${columns.map((_, i) => `<td>${esc(row[i])}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="micro">${t('previewLimit')}</p>`;
}
function dataStrip() {
  return `<section class="panel data-strip"><span class="data-icon">▤</span><div><strong>${state.data ? esc(state.data.name) : t('emptyData')}</strong><p>${state.data ? `${state.data.rows.length.toLocaleString()} ${t('rows')} · ${state.data.columns.length} ${t('columns')}` : t('localOnly')}</p></div><div class="button-row">${button('viewData', 'viewData')}${button('importCsv', 'import', state.busy, 'secondary')}</div></section>`;
}
function progressPanel() {
  const run = state.current; const stages = ['prepare', 'execute', 'collect'];
  return `<section class="panel controls"><div class="button-row">${button('start', 'start', state.busy || active(run) || !state.methodId, 'primary')}${button('pause', 'pause', state.busy || run?.status !== 'running')}${button('resume', 'resume', state.busy || run?.status !== 'paused')}${button('step', 'step', state.busy || run?.status !== 'paused')}${button('stop', 'stop', state.busy || !active(run), 'danger')}${button('reset', 'reset', state.busy || active(run))}</div><div class="control-foot"><span>${providerLabel()}</span>${statusTag(run?.status)}</div></section>
  <section class="stage-list" aria-label="${t('progress')}">${stages.map((key, i) => `<div class="stage ${(run?.stage ?? 0) > i ? 'done' : (run?.stage ?? -1) === i && active(run) ? 'current' : ''}"><span>${(run?.stage ?? 0) > i ? '✓' : i + 1}</span><strong>${t(key)}</strong></div>`).join('')}</section>
  <div class="stats">${[['status', t(run?.status || 'idle')], ['progress', `${Math.round(run?.progress || 0)}%`], ['eventCount', run?.events.length || 0], ['rowCount', state.data?.rows.length || 0]].map(([key, value]) => `<article class="stat"><span>${t(key)}</span><strong>${esc(value)}</strong></article>`).join('')}</div>`;
}
function configuration() {
  const locked = state.busy || active(state.current);
  return `<aside class="panel config"><div class="panel-heading"><h2>${t('configuration')}</h2><span class="pill">${t('editable')}</span></div><label for="run-name">${t('runName')}</label><input id="run-name" data-field="runName" value="${esc(state.runName)}" placeholder="${t('runNamePlaceholder')}" ${locked ? 'disabled' : ''} maxlength="120"><label for="method">${t('method')}</label><select id="method" data-field="methodId" ${locked ? 'disabled' : ''}>${state.capabilities.methods.map(m => `<option value="${esc(m.id)}" ${m.id === state.methodId ? 'selected' : ''}>${esc(methodLabel(m))}</option>`).join('') || `<option value="">${t('methodRequired')}</option>`}</select>${state.local ? `<label for="target">${t('target')}</label><select id="target" data-field="target" ${locked ? 'disabled' : ''}>${numericColumns().map(c => `<option value="${esc(c)}" ${c === state.target ? 'selected' : ''}>${esc(c)}</option>`).join('') || `<option value="">${t('numericEmpty')}</option>`}</select>${state.methodId !== 'mean' ? `<label>${t('features')}</label><div class="features">${numericColumns().filter(c => c !== state.target).map(c => `<label><input type="checkbox" data-feature="${esc(c)}" ${state.features.includes(c) ? 'checked' : ''} ${locked ? 'disabled' : ''}>${esc(c)}</label>`).join('')}</div>` : ''}<p class="micro baseline-note">${t('baselineHint')}</p>` : ''}<label for="parameters">${t('parameters')}</label><textarea id="parameters" data-field="parameters" spellcheck="false" rows="7" ${locked ? 'disabled' : ''}>${esc(state.parameters)}</textarea><p class="micro">${t('parametersHint')}</p><div class="divider"></div><label>${t('provider')}</label><strong class="provider-name">${providerLabel()}</strong>${button('openSettings', 'settings')}${button('useBaselines', 'baselines', locked || state.local)}<p class="micro">${modeNotice()}</p></aside>`;
}
function monitor() {
  let body;
  if (state.tab === 'progress') body = metricChart(state.current?.metrics, t('metricEmpty'));
  else if (state.tab === 'results') body = `${Object.keys(state.current?.summary || {}).length ? `<div class="stats">${Object.entries(state.current.summary).map(([key, value]) => `<article class="stat"><span>${esc(key)}</span><strong>${value == null ? '—' : typeof value === 'number' ? Number(value.toPrecision(4)) : esc(value)}</strong></article>`).join('')}</div>` : ''}${table(state.result)}<div class="button-row">${button('exportCsv', 'exportCsv', !state.result?.columns?.length)}</div>`;
  else body = state.current?.events.length ? `<ol class="event-log">${state.current.events.map(e => `<li><time>${esc(fmtDate(e.time))}</time><span>${esc(e.messageKey ? t(e.messageKey) : e.message)}</span></li>`).join('')}</ol>` : empty('logsEmpty');
  return `<section class="panel monitor"><div class="monitor-heading"><div class="tabs" role="tablist">${[['progress', 'trainingTab'], ['results', 'resultsTab'], ['log', 'logTab']].map(([tab, key]) => `<button role="tab" aria-selected="${state.tab === tab}" class="${state.tab === tab ? 'selected' : ''}" data-action="tab" data-tab="${tab}">${t(key)}</button>`).join('')}</div>${button('exportRun', 'exportRun', !state.current)}</div>${state.current ? `<progress max="100" value="${state.current.progress}" aria-label="${t('progress')}"></progress>` : ''}<div class="monitor-content">${body}</div></section>`;
}
function workspaceView() { return `${dataStrip()}<div class="workspace-grid"><div>${progressPanel()}${monitor()}</div>${configuration()}</div>`; }
function dataView() {
  return `${dataStrip()}${panel('data', `<div class="content-pad"><div class="callout">${t('dataHint')} ${t('localOnly')}</div>${state.data ? `${table(state.data)}<div class="button-row">${button('clearData', 'clearData', active(state.current), 'danger')}</div>` : empty('dataEmpty')}</div>`)}`;
}
function runHistory() {
  const list = state.runs.length ? `<div class="table-scroll"><table><thead><tr><th>${t('select')}</th><th>${t('name')}</th><th>${t('status')}</th><th>${t('created')}</th><th></th></tr></thead><tbody>${state.runs.map(run => `<tr><td><input type="checkbox" data-select-run="${esc(run.id)}" ${state.selected.has(run.id) ? 'checked' : ''} aria-label="${t('select')} ${esc(run.name)}"></td><td>${esc(run.name)}</td><td>${statusTag(run.status)}</td><td>${esc(fmtDate(run.createdAt))}</td><td>${button('open', 'openRun', false, '', `data-id="${esc(run.id)}"`)}</td></tr>`).join('')}</tbody></table></div>` : empty('runsEmpty');
  const chosen = state.runs.filter(run => state.selected.has(run.id));
  const keys = [...new Set(chosen.flatMap(run => Object.keys(run.summary || {})))];
  const comparison = state.compare ? `<div class="compare-block"><h3>${t('confirmSelection')}</h3><p class="micro">${t('compareHint')}</p>${keys.length ? table({ columns: [t('name'), ...keys], rows: chosen.map(run => [run.name, ...keys.map(k => run.summary[k] ?? '—')]) }) : empty('summaryEmpty')}</div>` : '';
  return panel('runs', `<div class="content-pad"><p class="micro">${t('runsHint')}</p><div class="button-row">${button('compare', 'compare')}${button('exportSelected', 'exportSelected')}</div>${list}${comparison}</div>`);
}
function inferenceView() {
  const enabled = !state.preview && state.capabilities.inference;
  return `<div class="two-column">${panel('inference', `<div class="content-pad"><p class="micro">${t('inferenceHint')}</p><label for="artifact">${t('artifact')}</label><select id="artifact" data-field="artifactId"><option value="">${t('artifactEmpty')}</option>${state.artifacts.map(a => `<option value="${esc(a.id)}" ${a.id === state.artifactId ? 'selected' : ''}>${esc(a.name || a.id)}</option>`).join('')}</select><div class="button-row">${button('refreshArtifacts', 'artifacts', !enabled || state.busy)}${button('requestInference', 'infer', !enabled || state.busy || !state.artifactId, 'primary')}</div><p class="micro">${enabled ? t('inferenceConsent') : t('serviceRequired')}</p></div>`)}${panel('resultsTab', `<div class="content-pad">${table(state.inferenceResult)}</div>`)}</div>`;
}
function analysisView() {
  return `<section class="slot-grid">${[['chartSlot', 'chartSlotHint', '⌁'], ['tableSlot', 'tableSlotHint', '▤'], ['panelSlot', 'panelSlotHint', '▦']].map(([title, hint, mark]) => `<article class="panel slot"><span>${mark}</span><h2>${t(title)}</h2><p>${t(hint)}</p></article>`).join('')}</section>${panel('trainingTab', metricChart(state.current?.metrics, t('metricEmpty')))}${panel('resultsTab', `<div class="content-pad">${table(state.result)}</div>`)}`;
}
function settingsView() {
  return `<div class="two-column">${panel('settings', `<div class="content-pad"><p>${t('settingsHint')}</p><label for="base-url">${t('baseUrl')}</label><input id="base-url" data-field="base" value="${esc(state.base)}" placeholder="/api" spellcheck="false"><p class="micro">${t('serviceAddressHint')}</p><div class="button-row">${button('connect', 'connect', state.busy || active(state.current), 'primary')}${button('useBaselines', 'baselines', state.busy || active(state.current) || state.local)}${button('disconnect', 'disconnect', state.busy || active(state.current))}</div><div class="divider"></div><h3>${t('connection')}</h3><p>${state.preview ? t('notConnected') : state.local ? t('localNotice') : t('connected')}</p><p class="micro">${t('methodCount')}: ${state.preview ? '—' : state.capabilities.methods.length}</p></div>`)}${panel('boundaryTitle', `<div class="content-pad"><div class="boundary"><span>${t('browserLayer')}</span><b>↓</b><span>${t('adapterLayer')}</span><b>↓</b><span>${t('serviceLayer')}</span></div><p class="micro">${t('boundaryHint')}</p></div>`)}</div>`;
}
const headings = { workspace: ['workspaceTitle', 'workspaceHint'], data: ['dataTitle', 'dataHint'], runs: ['runsTitle', 'runsHint'], inference: ['inferenceTitle', 'inferenceHint'], analysis: ['analysisTitle', 'analysisHint'], settings: ['settingsTitle', 'settingsHint'] };
function render() {
  document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en'; document.title = t('brand');
  const [heading, hint] = headings[state.page];
  const view = { workspace: workspaceView, data: dataView, runs: runHistory, inference: inferenceView, analysis: analysisView, settings: settingsView }[state.page]();
  app.innerHTML = `<aside class="sidebar"><a class="brand" href="#workspace"><span class="brand-mark">◈</span><strong>${t('brand')}<small>${t('subtitle')}</small></strong></a><div class="nav-label">WORKSPACE</div><nav aria-label="${t('menuLabel')}">${pages.map(page => `<a href="#${page}" class="${page === state.page ? 'active' : ''}" ${page === state.page ? 'aria-current="page"' : ''}><span>${marks[page]}</span>${t(page)}</a>`).join('')}</nav><div class="sidebar-foot"><span class="status-dot"></span>${t('framework')}<small>${t('liveOnly')}</small></div></aside><div class="shell"><header class="topbar"><div>${t('brand')}<span>/</span><strong>${t(state.page)}</strong></div><div class="top-actions"><span class="pill">${providerLabel()}</span><div class="language-switch"><button data-action="language" data-lang="zh" aria-pressed="${state.lang === 'zh'}">中文</button><button data-action="language" data-lang="en" aria-pressed="${state.lang === 'en'}">EN</button></div></div></header><main id="main" tabindex="-1"><div class="page-title"><div><span class="eyebrow">EXPERIMENT WORKSPACE</span><h1>${t(heading)}</h1><p>${t(hint)}</p></div><span class="version">v1.0</span></div><div class="mode-note ${state.preview ? '' : 'connected'}"><span>ⓘ</span>${modeNotice()}</div>${view}</main><footer><span>${t('brand')} · ${t('framework')}</span><span>${t('localSession')}</span></footer></div><input id="file-input" type="file" accept=".csv,text/csv" hidden>`;
}
function saveRun(run) {
  state.current = run; const index = state.runs.findIndex(r => r.id === run.id);
  if (index === -1) state.runs.unshift(run); else state.runs[index] = run;
}
function endPolling() { clearInterval(pollHandle); pollHandle = undefined; }
function beginPolling() {
  endPolling();
  pollHandle = setInterval(async () => {
    if (pollPending || !state.current || state.busy) return;
    pollPending = true;
    try {
      const run = await state.adapter.getRun(state.current.id); saveRun(run);
      if (!active(run)) { endPolling(); if (run.status === 'completed') state.result = await state.adapter.getResult(run.id); }
      render();
    } catch (error) { endPolling(); notify(explain(error)); }
    finally { pollPending = false; }
  }, 650);
}
function download(name, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type })); const link = document.createElement('a'); link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
}
async function importFile(file) {
  if (!file) return;
  if (file.size > 2 * 1024 * 1024) { notify(t('fileLimit')); return; }
  await perform(async () => { const parsed = parseCsv(await file.text()); state.data = { ...parsed, name: file.name }; configureColumns(); notify(t('imported')); });
}
async function action(name, element) {
  if (name === 'language') { state.lang = element.dataset.lang; try { localStorage.setItem('workspace-language', state.lang); } catch {} const url = new URL(location.href); url.searchParams.set('lang', state.lang); history.replaceState(null, '', url); render(); return; }
  if (name === 'import') { document.querySelector('#file-input').click(); return; }
  if (name === 'viewData' || name === 'settings') { location.hash = name === 'viewData' ? 'data' : 'settings'; return; }
  if (name === 'tab') { state.tab = element.dataset.tab; render(); return; }
  if (name === 'clearData') { state.data = null; render(); notify(t('cleared')); return; }
  if (name === 'reset') { state.current = null; state.result = null; state.tab = 'progress'; render(); return; }
  if (name === 'compare') { if (!state.selected.size) return notify(t('chooseRuns')); state.compare = true; render(); return; }
  if (name === 'exportRun') return download('run-record.json', JSON.stringify(state.current, null, 2));
  if (name === 'exportSelected') { if (!state.selected.size) return notify(t('chooseRuns')); return download('selected-runs.json', JSON.stringify(state.runs.filter(r => state.selected.has(r.id)), null, 2)); }
  if (name === 'exportCsv') return download('output.csv', toCsv(state.result.columns, state.result.rows), 'text/csv;charset=utf-8');
  await perform(async () => {
    if (name === 'start') {
      let parameters; try { parameters = JSON.parse(state.parameters); } catch { throw new Error('invalidJson'); }
      if (!parameters || typeof parameters !== 'object' || Array.isArray(parameters)) throw new Error('invalidJson');
      if (!state.methodId) throw new Error('methodRequired');
      if (!state.preview && !state.data?.rows.length) throw new Error('dataRequired');
      state.result = null;
      saveRun(await state.adapter.createRun({ name: state.runName.trim() || `Run ${state.runs.length + 1}`, methodId: state.methodId, parameters: state.local ? { ...parameters, target: state.target, features: state.features } : parameters, dataset: state.preview ? undefined : { columns: state.data.columns, rows: state.data.rows } }));
      beginPolling();
    } else if (['pause', 'resume', 'step', 'stop'].includes(name)) {
      saveRun(await state.adapter.controlRun(state.current.id, name)); if (!active(state.current)) endPolling();
    } else if (name === 'connect') {
      if (!state.base.trim()) throw new Error('invalidUrl');
      const adapter = new HttpAdapter(state.base.trim()); const capabilities = await adapter.getCapabilities();
      state.adapter.dispose(); endPolling(); state.adapter = adapter; state.preview = false; state.local = false; state.parameters = '{}'; state.capabilities = capabilities; state.methodId = capabilities.methods[0]?.id || ''; state.current = null; state.runs = []; state.selected.clear(); state.result = null; state.artifacts = []; state.artifactId = ''; state.inferenceResult = null; notify(t('connected'));
    } else if (name === 'disconnect') {
      state.adapter.dispose(); endPolling(); state.adapter = new PreviewAdapter(); state.preview = true; state.local = false; state.parameters = '{}'; state.capabilities = await state.adapter.getCapabilities(); state.methodId = 'interface-preview'; state.current = null; state.runs = []; state.result = null; state.selected.clear(); state.artifacts = []; state.artifactId = ''; state.inferenceResult = null; notify(t('previewRestored'));
    } else if (name === 'baselines') {
      state.adapter.dispose(); endPolling(); state.adapter = new BaselineAdapter(); state.preview = false; state.local = true; state.capabilities = await state.adapter.getCapabilities(); state.methodId = 'mean'; state.parameters = '{}'; state.current = null; state.runs = []; state.result = null; state.selected.clear(); state.artifacts = []; state.artifactId = ''; state.inferenceResult = null; configureColumns(); notify(t('localNotice'));
    } else if (name === 'artifacts') state.artifacts = await state.adapter.getArtifacts();
    else if (name === 'infer') { if (!state.data?.rows.length) throw new Error('dataRequired'); state.inferenceResult = await state.adapter.infer({ artifactId: state.artifactId, dataset: { columns: state.data.columns, rows: state.data.rows } }); }
    else if (name === 'openRun') { state.current = state.runs.find(r => r.id === element.dataset.id); state.result = await state.adapter.getResult(state.current.id); location.hash = 'workspace'; }
  });
}
document.addEventListener('click', event => { const el = event.target.closest('[data-action]'); if (el && !el.disabled) void action(el.dataset.action, el); });
document.addEventListener('input', event => { const key = event.target.dataset.field; if (key) state[key] = event.target.value; });
document.addEventListener('change', event => {
  if (event.target.id === 'file-input') void importFile(event.target.files[0]);
  if (event.target.dataset.field === 'target') { configureColumns(); render(); }
  if (['methodId', 'artifactId'].includes(event.target.dataset.field)) render();
  const feature = event.target.dataset.feature; if (feature) { event.target.checked ? state.features.push(feature) : state.features = state.features.filter(c => c !== feature); }
  const id = event.target.dataset.selectRun; if (id) { event.target.checked ? state.selected.add(id) : state.selected.delete(id); }
});
addEventListener('hashchange', () => { state.page = pages.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'workspace'; render(); });
addEventListener('pagehide', () => { state.adapter.dispose(); endPolling(); });
render();
