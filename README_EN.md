# PhyCQP Platform Framework for Continual Soft Sensing

[中文](README.md)

A standalone bilingual experiment workspace with generic pages, lifecycle controls, charts, run records and a private-service adapter contract. Three independently implemented standard baselines are included: **mean regression, ridge regression and k-nearest-neighbors regression**.

No datasets, pretrained models, research results, papers, domain-specific features, proprietary methods or historical configurations are included. The initial workspace is empty. Interface-preview mode produces no computed results.

## Run

Use Node.js 22+ and a modern browser supporting ES modules and Web Workers. No dependency installation is required.

```sh
npm start
```

On Windows, `start.cmd` is also available.

Open the local URL printed by the server, normally `http://127.0.0.1:5173`. `PORT` overrides the port. The server exposes only files in `web/`.

## Execution modes

| Mode | Behavior | Data destination |
| --- | --- | --- |
| Interface preview | Start, pause, resume, advance and stop a UI lifecycle; no computation | No data sent |
| Browser baselines | Fit standard baselines, evaluate a holdout and run session-local inference | Browser memory |
| Private service | Submit requests using the generic adapter contract | Your explicitly configured service |

Choose **Use basic baselines**, import your own numeric CSV, select the target, input columns and method, then start a run. Importing a file does not upload it. Content is sent only when you explicitly start a private-service run or request private-service inference.

## Included baselines

- **Mean**: training-target mean.
- **Ridge**: training-only feature standardization, a fitted intercept and L2-regularized coefficients. The intercept is not regularized.
- **kNN**: training-only feature standardization, Euclidean neighbors and unweighted target averaging.

Generic defaults are `validationFraction: 0.25`, `splitSeed: 0`, `regularization: 1`, and `neighbors: 5`. These can be overridden in the JSON parameter editor. The column selectors define the target and features. Scaling and fitting use only the training partition. The holdout supplies RMSE, MAE and R²; constant-target R² is null. The process chart tracks validation rows evaluated, not training epochs.

CSV limits: 2 MB, 5000 rows, 300 columns. Baselines require at least 8 rows and at most 30 numeric input columns. Selected values must be nonempty and finite. Quoted commas, quoted newlines and a UTF-8 BOM are supported. Classification encoding, missing-value imputation, sequential-task learning and parameter search are not implemented.

Completed baseline models stay in page memory and appear in the inference artifact list. Reloading the page or switching execution mode clears local models. Inference uses the current import and the fitted model's input columns.

## Interface and extension points

The workspace includes Data, Runs, Inference, Analysis and Settings pages, plus Chinese/English switching through the top-right control or `?lang=en`. Only the language preference persists. Imported data, service URLs, runs and models do not persist.

The Analysis page provides presentation containers only. Advanced computations belong in a separate private project/service. Browser-delivered code is visible to visitors; never bundle private implementations or secrets into frontend assets or frontend build variables.

See [docs/ADAPTER_PROTOCOL.md](docs/ADAPTER_PROTOCOL.md) for the transport contract. No remote service, telemetry, credentials or dataset downloads are bundled. The HTTP adapter omits credentials; authentication and authorization belong in your own service or same-origin gateway.

```text
Browser interface
  ├─ Interface preview (no computation)
  ├─ Standard baseline adapter → browser worker
  └─ HTTP adapter → separately deployed private service
```

## Check

```sh
npm run check
npm test
```

Tests use only small inputs constructed in code. There are no dataset fixtures, model files, training-environment dependencies or database requirements.

## License

[MIT](LICENSE).
