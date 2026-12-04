// Transport contract only. Implement all computation behind a private service.
const statuses = new Set(['queued', 'running', 'paused', 'completed', 'stopped', 'failed']);
export function normalizeRun(raw) {
  if (!raw || typeof raw.id !== 'string' || !statuses.has(raw.status)) throw new Error('invalidResponse');
  return { ...raw, name: String(raw.name || raw.id), events: Array.isArray(raw.events) ? raw.events : [], metrics: Array.isArray(raw.metrics) ? raw.metrics : [], summary: raw.summary && typeof raw.summary === 'object' ? raw.summary : {}, progress: Number.isFinite(raw.progress) ? Math.max(0, Math.min(100, raw.progress)) : 0 };
}
export class HttpAdapter {
  constructor(base, { fetcher = globalThis.fetch.bind(globalThis), origin = globalThis.location?.origin || 'http://localhost' } = {}) {
    const url = new URL(base, origin);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('invalidUrl');
    this.base = url.href.replace(/\/$/, ''); this.fetcher = fetcher;
  }
  async request(route, init = {}) {
    const response = await this.fetcher(this.base + route, { ...init, credentials: 'omit', headers: { 'Content-Type': 'application/json', ...init.headers }, signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(`serviceError:${response.status}`);
    return response.json();
  }
  async getCapabilities() {
    const raw = await this.request('/capabilities');
    if (!Array.isArray(raw.methods) || raw.methods.some(m => typeof m.id !== 'string' || typeof m.label !== 'string')) throw new Error('invalidResponse');
    return raw;
  }
  async createRun(payload) { return normalizeRun(await this.request('/runs', { method: 'POST', body: JSON.stringify(payload) })); }
  async getRun(id) { return normalizeRun(await this.request(`/runs/${encodeURIComponent(id)}`)); }
  async controlRun(id, command) { return normalizeRun(await this.request(`/runs/${encodeURIComponent(id)}/commands`, { method: 'POST', body: JSON.stringify({ command }) })); }
  async getResult(id) { return this.request(`/runs/${encodeURIComponent(id)}/result`); }
  async getArtifacts() { const raw = await this.request('/artifacts'); if (!Array.isArray(raw)) throw new Error('invalidResponse'); return raw; }
  async infer(payload) { return this.request('/inference', { method: 'POST', body: JSON.stringify(payload) }); }
  dispose() {}
}
