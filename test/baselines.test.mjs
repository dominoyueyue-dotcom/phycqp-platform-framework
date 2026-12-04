import test from 'node:test';
import assert from 'node:assert/strict';
import { fitBaseline, estimateBaseline, regressionMetrics, holdoutIndices } from '../web/src/core/baselines.js';

test('mean baseline uses only fitted targets', () => {
  const model = fitBaseline('mean', [[], [], []], [2, 4, 6]);
  assert.equal(estimateBaseline(model, []), 4);
});
test('ridge solution matches a hand-solvable regularized problem', () => {
  const model = fitBaseline('ridge', [[0], [1], [2]], [1, 3, 5], { regularization: 1 });
  assert.ok(Math.abs(estimateBaseline(model, [3]) - 6) < 1e-10);
  assert.ok(Math.abs(estimateBaseline(model, [1]) - 3) < 1e-10);
});
test('ridge centers and handles a constant input with regularization', () => {
  const model = fitBaseline('ridge', [[2], [2], [2]], [1, 2, 3]);
  assert.equal(estimateBaseline(model, [2]), 2);
  assert.throws(() => fitBaseline('ridge', [[2], [2]], [1, 3], { regularization: 0 }), /singularSystem/);
});
test('nearest-neighbor regression averages the selected neighborhood', () => {
  const model = fitBaseline('knn', [[0], [1], [3], [10]], [0, 10, 30, 100], { neighbors: 2 });
  assert.equal(estimateBaseline(model, [2]), 20);
});
test('reported regression metrics match known values', () => {
  const result = regressionMetrics([1, 2, 3], [1, 2, 4]);
  assert.ok(Math.abs(result.RMSE - Math.sqrt(1 / 3)) < 1e-12);
  assert.equal(result.MAE, 1 / 3); assert.equal(result.R2, .5);
  assert.equal(regressionMetrics([2, 2], [2, 3]).R2, null);
});
test('holdout partitions are repeatable, exhaustive and disjoint', () => {
  const a = holdoutIndices(24), b = holdoutIndices(24);
  assert.deepEqual(a, b); assert.equal(a.validation.length, 6);
  assert.equal(new Set([...a.train, ...a.validation]).size, 24);
  assert.equal(a.train.filter(i => a.validation.includes(i)).length, 0);
  assert.throws(() => holdoutIndices(5), /baselineOptions/);
});
test('nonfinite values and invalid basic options are rejected', () => {
  assert.throws(() => fitBaseline('ridge', [[NaN]], [1]), /featureRequired/);
  assert.throws(() => fitBaseline('knn', [[0]], [1], { neighbors: 0 }), /baselineOptions/);
  assert.throws(() => regressionMetrics([1], [Infinity]), /numericRequired/);
});
