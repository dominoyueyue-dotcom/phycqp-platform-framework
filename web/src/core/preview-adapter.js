// UI lifecycle preview only: no training, inference, scores, or generated data.
export class PreviewAdapter {
  constructor({ automatic = true } = {}) { this.runs = new Map(); this.timers = new Map(); this.automatic = automatic; }
  async getCapabilities() { return { methods: [{ id: 'interface-preview', labelKey: 'interfacePreview' }], inference: false }; }
  async createRun(request) {
    const id = crypto.randomUUID();
    const run = { id, name: request.name, methodId: 'interface-preview', status: 'running', stage: 0, progress: 0, createdAt: new Date().toISOString(), events: [], metrics: [], summary: {} };
    this.runs.set(id, run); this.addEvent(run, 'previewStarted');
    if (this.automatic) this.timers.set(id, setInterval(() => this.advance(id), 1700));
    return structuredClone(run);
  }
  addEvent(run, messageKey) { run.events.push({ time: new Date().toISOString(), messageKey }); }
  advance(id) {
    const run = this.runs.get(id);
    if (!run || run.status !== 'running') return;
    run.stage++; run.progress = run.stage / 3 * 100; this.addEvent(run, 'previewStep');
    if (run.stage >= 3) { run.status = 'completed'; this.addEvent(run, 'previewCompleted'); this.clearTimer(id); }
  }
  clearTimer(id) { clearInterval(this.timers.get(id)); this.timers.delete(id); }
  async getRun(id) { const run = this.runs.get(id); if (!run) throw new Error('runMissing'); return structuredClone(run); }
  async controlRun(id, command) {
    const run = this.runs.get(id); if (!run) throw new Error('runMissing');
    if (command === 'pause' && run.status === 'running') { run.status = 'paused'; this.addEvent(run, 'paused'); }
    else if (command === 'resume' && run.status === 'paused') { run.status = 'running'; this.addEvent(run, 'running'); }
    else if (command === 'step' && run.status === 'paused') { run.status = 'running'; this.advance(id); if (run.status !== 'completed') run.status = 'paused'; }
    else if (command === 'stop' && ['running', 'paused'].includes(run.status)) { run.status = 'stopped'; this.clearTimer(id); this.addEvent(run, 'stopped'); }
    else throw new Error('invalidTransition');
    return structuredClone(run);
  }
  async getResult() { return { columns: [], rows: [], metrics: [] }; }
  async getArtifacts() { return []; }
  dispose() { for (const id of this.timers.keys()) this.clearTimer(id); }
}
