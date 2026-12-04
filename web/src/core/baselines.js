// Independently implemented, general-purpose textbook regression baselines.
// No domain features, external model packages, or pretrained parameters.
function solve(matrix, vector) {
  const a = matrix.map((row, i) => [...row, vector[i]]); const n = vector.length;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    if (Math.abs(a[pivot][col]) < 1e-12) throw new Error('singularSystem');
    [a[col], a[pivot]] = [a[pivot], a[col]];
    const divisor = a[col][col]; for (let k = col; k <= n; k++) a[col][k] /= divisor;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = a[row][col]; for (let k = col; k <= n; k++) a[row][k] -= factor * a[col][k];
    }
  }
  return a.map(row => row[n]);
}
export function fitBaseline(method, x, y, { regularization = 1, neighbors = 5 } = {}) {
  if (!['mean', 'ridge', 'knn'].includes(method)) throw new Error('methodRequired');
  if (!y.length || x.length !== y.length || y.some(v => !Number.isFinite(v))) throw new Error('numericRequired');
  const dimension = x[0]?.length || 0;
  if (method !== 'mean' && (!dimension || dimension > 30 || x.some(r => r.length !== dimension || r.some(v => !Number.isFinite(v))))) throw new Error('featureRequired');
  const average = y.reduce((sum, value) => sum + value, 0) / y.length;
  if (method === 'mean') return { method, average };
  const means = Array.from({ length: dimension }, (_, j) => x.reduce((sum, row) => sum + row[j], 0) / x.length);
  const scales = means.map((m, j) => Math.sqrt(x.reduce((sum, row) => sum + (row[j] - m) ** 2, 0) / x.length) || 1);
  const scaled = x.map(row => row.map((v, j) => (v - means[j]) / scales[j]));
  if (method === 'knn') {
    if (!Number.isInteger(neighbors) || neighbors < 1 || neighbors > 100) throw new Error('baselineOptions');
    return { method, average, means, scales, neighbors: Math.min(neighbors, y.length), samples: scaled, targets: [...y] };
  }
  if (!Number.isFinite(regularization) || regularization < 0) throw new Error('baselineOptions');
  const gram = Array.from({ length: dimension }, () => Array(dimension).fill(0)), rhs = Array(dimension).fill(0);
  for (let i = 0; i < scaled.length; i++) {
    for (let j = 0; j < dimension; j++) {
      rhs[j] += scaled[i][j] * (y[i] - average);
      for (let k = 0; k < dimension; k++) gram[j][k] += scaled[i][j] * scaled[i][k];
    }
  }
  for (let j = 0; j < dimension; j++) gram[j][j] += regularization;
  const coefficients = solve(gram, rhs);
  if (coefficients.some(v => !Number.isFinite(v))) throw new Error('numericRequired');
  return { method, average, means, scales, coefficients };
}
export function estimateBaseline(model, row) {
  if (model.method === 'mean') return model.average;
  if (row.length !== model.means.length || row.some(v => !Number.isFinite(v))) throw new Error('numericRequired');
  const scaled = row.map((v, j) => (v - model.means[j]) / model.scales[j]);
  if (model.method === 'ridge') return model.average + scaled.reduce((sum, v, j) => sum + v * model.coefficients[j], 0);
  if (model.method === 'knn') {
    const distances = model.samples.map((sample, i) => ({ index: i, distance: sample.reduce((sum, v, j) => sum + (v - scaled[j]) ** 2, 0) }));
    distances.sort((a, b) => a.distance - b.distance || a.index - b.index);
    return distances.slice(0, model.neighbors).reduce((sum, p) => sum + model.targets[p.index], 0) / model.neighbors;
  }
  throw new Error('methodRequired');
}
export function regressionMetrics(observed, estimated) {
  if (!observed.length || observed.length !== estimated.length || [...observed, ...estimated].some(v => !Number.isFinite(v))) throw new Error('numericRequired');
  const mean = observed.reduce((s, v) => s + v, 0) / observed.length;
  let squared = 0, absolute = 0, total = 0;
  for (let i = 0; i < observed.length; i++) { const error = estimated[i] - observed[i]; squared += error * error; absolute += Math.abs(error); total += (observed[i] - mean) ** 2; }
  return { RMSE: Math.sqrt(squared / observed.length), MAE: absolute / observed.length, R2: total > 0 ? 1 - squared / total : null };
}
export function holdoutIndices(length, fraction = .25, seed = 0) {
  if (length < 8 || !Number.isFinite(fraction) || fraction < .1 || fraction > .5 || !Number.isInteger(seed)) throw new Error('baselineOptions');
  let state = seed >>> 0; const order = Array.from({ length }, (_, i) => i);
  for (let i = length - 1; i > 0; i--) { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; const j = Math.floor(state / 4294967296 * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const size = Math.max(2, Math.floor(length * fraction)); return { train: order.slice(size), validation: order.slice(0, size).sort((a, b) => a - b) };
}
export const isNumeric = value => String(value ?? '').trim() !== '' && Number.isFinite(Number(value));
