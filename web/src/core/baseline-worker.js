import { fitBaseline, estimateBaseline, regressionMetrics, holdoutIndices, isNumeric } from './baselines.js';
let paused = false, allowance = 0, wake;
const yieldControl = () => new Promise(resolve => setTimeout(resolve, 0));
async function checkpoint() {
  await yieldControl();
  while (paused && allowance === 0) await new Promise(resolve => { wake = resolve; });
  if (allowance > 0) allowance--;
}
const report = (progress, stage, messageKey) => postMessage({ type: 'progress', progress, stage, messageKey });
function numericMatrix(dataset, features) {
  const indices = features.map(name => dataset.columns.indexOf(name));
  if (indices.some(i => i < 0)) throw new Error('featureRequired');
  return dataset.rows.map(row => indices.map(i => { if (!isNumeric(row[i])) throw new Error('numericRequired'); return Number(row[i]); }));
}
async function train(request) {
  const { dataset, methodId, parameters = {} } = request;
  if (!dataset || !Array.isArray(dataset.rows) || dataset.rows.length < 8 || dataset.rows.length > 5000) throw new Error('baselineOptions');
  const targetIndex = dataset.columns.indexOf(parameters.target);
  if (targetIndex < 0) throw new Error('targetRequired');
  const features = methodId === 'mean' ? [] : parameters.features;
  if (!Array.isArray(features) || features.length > 30 || new Set(features).size !== features.length || features.includes(parameters.target)) throw new Error('featureRequired');
  const x = numericMatrix(dataset, features);
  const y = dataset.rows.map(row => { if (!isNumeric(row[targetIndex])) throw new Error('numericRequired'); return Number(row[targetIndex]); });
  const split = holdoutIndices(y.length, parameters.validationFraction ?? .25, parameters.splitSeed ?? 0);
  report(15, 0, 'baselinePrepared'); await checkpoint();
  const model = fitBaseline(methodId, split.train.map(i => x[i]), split.train.map(i => y[i]), parameters);
  model.features = features; model.target = parameters.target;
  report(40, 1, 'baselineFitted'); await checkpoint();
  const observed = [], estimated = [], rows = [], points = [];
  for (let n = 0; n < split.validation.length; n++) {
    const i = split.validation[n], value = estimateBaseline(model, x[i]);
    observed.push(y[i]); estimated.push(value); rows.push([i + 1, y[i], value, value - y[i]]);
    if ((n + 1) % 20 === 0 || n + 1 === split.validation.length) {
      points.push({ step: n + 1, value: regressionMetrics(observed, estimated).RMSE });
      report(40 + 55 * (n + 1) / split.validation.length, 2, 'baselineEvaluating'); await checkpoint();
    }
  }
  const summary = { ...regressionMetrics(observed, estimated), trainingRows: split.train.length, validationRows: split.validation.length };
  const metrics = [{ name: 'Validation RMSE by evaluated rows', points }];
  postMessage({ type: 'complete', model, summary, metrics, result: { columns: ['row', 'observed', 'estimated', 'residual'], rows, metrics } });
}
async function infer({ model, dataset }) {
  const x = numericMatrix(dataset, model.features), rows = [];
  for (let i = 0; i < x.length; i++) { rows.push([i + 1, estimateBaseline(model, x[i])]); if (i % 20 === 0) await checkpoint(); }
  postMessage({ type: 'inference', result: { columns: ['row', 'estimated'], rows } });
}
self.onmessage = event => {
  const { command } = event.data;
  if (command === 'pause') paused = true;
  else if (command === 'resume') { paused = false; wake?.(); }
  else if (command === 'step') { paused = true; allowance++; wake?.(); }
  else if (command === 'start' || command === 'infer') {
    (command === 'start' ? train(event.data.request) : infer(event.data.request)).catch(error => postMessage({ type: 'error', message: error.message || 'requestError' }));
  }
};
