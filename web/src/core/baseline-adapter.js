export class BaselineAdapter {
  constructor() { this.runs = new Map(); this.workers = new Map(); this.results = new Map(); this.artifacts = new Map(); this.inferenceWorkers = new Set(); }
  async getCapabilities() { return { methods: [{ id: 'mean', labelKey: 'meanBaseline' }, { id: 'ridge', labelKey: 'ridgeBaseline' }, { id: 'knn', labelKey: 'knnBaseline' }], inference: true }; }
  event(run, messageKey) { run.events.push({ time: new Date().toISOString(), messageKey }); }
  async createRun(request) {
    const id = crypto.randomUUID(), run = { id, name: request.name, methodId: request.methodId, status: 'running', progress: 0, stage: 0, events: [], metrics: [], summary: {}, createdAt: new Date().toISOString() };
    this.event(run, 'baselineStarted'); this.runs.set(id, run);
    const worker = new Worker(new URL('./baseline-worker.js', import.meta.url), { type: 'module' }); this.workers.set(id, worker);
    const fail = key => { if (run.status === 'stopped') return; run.status = 'failed'; this.event(run, key); worker.terminate(); this.workers.delete(id); };
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') { run.progress = data.progress; run.stage = data.stage; if (run.events.at(-1)?.messageKey !== data.messageKey) this.event(run, data.messageKey); }
      else if (data.type === 'complete') {
        run.status = 'completed'; run.progress = 100; run.stage = 3; run.metrics = data.metrics; run.summary = data.summary; this.results.set(id, data.result); this.event(run, 'baselineCompleted');
        const artifactId = crypto.randomUUID(); this.artifacts.set(artifactId, { id: artifactId, name: run.name, model: data.model }); worker.terminate(); this.workers.delete(id);
      } else if (data.type === 'error') fail(data.message);
    };
    worker.onerror = () => fail('requestError'); worker.postMessage({ command: 'start', request }); return structuredClone(run);
  }
  async getRun(id) { const run = this.runs.get(id); if (!run) throw new Error('runMissing'); return structuredClone(run); }
  async controlRun(id, command) {
    const run = this.runs.get(id), worker = this.workers.get(id);
    if (!run || !worker) throw new Error('invalidTransition');
    if (command === 'stop' && ['running', 'paused'].includes(run.status)) { worker.terminate(); this.workers.delete(id); run.status = 'stopped'; }
    else if (command === 'pause' && run.status === 'running') { worker.postMessage({ command }); run.status = 'paused'; }
    else if (command === 'resume' && run.status === 'paused') { worker.postMessage({ command }); run.status = 'running'; }
    else if (command === 'step' && run.status === 'paused') worker.postMessage({ command });
    else throw new Error('invalidTransition');
    this.event(run, command === 'step' ? 'baselineStep' : run.status); return structuredClone(run);
  }
  async getResult(id) { return structuredClone(this.results.get(id) || { columns: [], rows: [], metrics: [] }); }
  async getArtifacts() { return [...this.artifacts.values()].map(({ id, name }) => ({ id, name })); }
  async infer({ artifactId, dataset }) {
    const artifact = this.artifacts.get(artifactId); if (!artifact) throw new Error('noSelection');
    return new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./baseline-worker.js', import.meta.url), { type: 'module' }); this.inferenceWorkers.add(worker);
      const close = () => { worker.terminate(); this.inferenceWorkers.delete(worker); };
      worker.onmessage = ({ data }) => { if (data.type === 'inference') { close(); resolve(data.result); } else if (data.type === 'error') { close(); reject(new Error(data.message)); } };
      worker.onerror = () => { close(); reject(new Error('requestError')); }; worker.postMessage({ command: 'infer', request: { model: artifact.model, dataset } });
    });
  }
  dispose() { for (const worker of [...this.workers.values(), ...this.inferenceWorkers]) worker.terminate(); this.workers.clear(); this.inferenceWorkers.clear(); this.runs.clear(); this.results.clear(); this.artifacts.clear(); }
}
