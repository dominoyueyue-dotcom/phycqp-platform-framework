# Private-service adapter contract

This is a generic transport contract, not a computational implementation. Use the same interface for a separately deployed private service. The local browser baselines have their own adapter and do not call these endpoints.

The user supplies the service base URL explicitly. No service is contacted on initial load. Requests use JSON, omit credentials and have a 20-second response timeout. Cross-origin deployments must configure CORS themselves; any authentication belongs in a service/gateway you control.

## Endpoints

| Method | Relative path | Request / response |
| --- | --- | --- |
| GET | `/capabilities` | `{ methods: [{ id, label }], inference: boolean }` |
| POST | `/runs` | Receives `{ name, methodId, parameters, dataset: { columns, rows } }`; returns a run |
| GET | `/runs/:id` | Returns a run |
| POST | `/runs/:id/commands` | Receives `{ command }`; returns the updated run |
| GET | `/runs/:id/result` | Returns `{ columns, rows, metrics }` |
| GET | `/artifacts` | Returns an array of `{ id, name }` |
| POST | `/inference` | Receives `{ artifactId, dataset: { columns, rows } }`; returns `{ columns, rows }` |

`columns` contains header strings and `rows` contains arrays of values. The frontend does not know any domain-specific columns. `parameters` is an opaque user-supplied JSON object. There are no prefilled private methods or parameter recipes.

## Run shape

A run has:

- `id`: string.
- `name`: string.
- `status`: `queued`, `running`, `paused`, `completed`, `stopped`, or `failed`.
- `createdAt`: ISO timestamp.
- `stage`: integer 0–3, corresponding to generic prepare/execute/collect steps.
- `progress`: finite number 0–100.
- `events`: array of `{ time, message }`. Messages are rendered as text.
- `metrics`: array of `{ name, points: [{ step, value }] }`, with finite numeric points.
- `summary`: an object containing displayable scalar summary values.

A command is `pause`, `resume`, `step`, or `stop`. Only offer service methods supporting the documented lifecycle, or return a non-success HTTP response for an unsupported command. A long task should return a run promptly and allow subsequent polling. Run snapshots must include all event and metric points needed by the current view.

## Data handling

The public static server implements no compute endpoint and no storage/upload endpoint. Private-service actions send the current import only after explicit user action. Do not put secret fields or internal filesystem paths into public-facing responses. Serve downloadable private artifacts only through separately authorized endpoints; this frontend does not expose an automatic archive-download link.

Local-mode models and data are session-only. Building a production persistence/authentication layer is outside this framework.
