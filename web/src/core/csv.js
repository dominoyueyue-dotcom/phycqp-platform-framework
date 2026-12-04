// Format handling only. Imported values remain strings; no expressions execute.
export function parseCsv(input, { maxRows = 5000, maxColumns = 300 } = {}) {
  const text = String(input).replace(/^\uFEFF/, '');
  if (!text.trim()) throw new Error('csvEmpty');
  const records = []; let row = [], value = '', quoted = false, closed = false;
  const cell = () => { row.push(value); value = ''; closed = false; if (row.length > maxColumns) throw new Error('csvLimit'); };
  const record = () => { cell(); if (row.some(v => v !== '')) records.push(row); row = []; if (records.length > maxRows + 1) throw new Error('csvLimit'); };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { value += '"'; i++; }
      else if (c === '"') { quoted = false; closed = true; }
      else value += c;
    } else if (c === ',') cell();
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; record(); }
    else if (c === '"' && value === '' && !closed) quoted = true;
    else if (closed && /\s/.test(c)) continue;
    else if (closed || c === '"') throw new Error('csvInvalid');
    else value += c;
  }
  if (quoted) throw new Error('csvInvalid');
  if (row.length || value || closed) record();
  const columns = records.shift()?.map(v => v.trim());
  if (!columns?.length || columns.some(v => !v) || new Set(columns).size !== columns.length) throw new Error('csvHeader');
  if (records.some(r => r.length !== columns.length)) throw new Error('csvWidth');
  return { columns, rows: records };
}

export function toCsv(columns, rows) {
  const quote = v => {
    let s = String(v ?? '');
    // Treat spreadsheet formulas as plain text when users export CSV.
    if (typeof v === 'string' && /^[\s]*[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
  };
  return [columns, ...rows].map(r => r.map(quote).join(',')).join('\r\n');
}
