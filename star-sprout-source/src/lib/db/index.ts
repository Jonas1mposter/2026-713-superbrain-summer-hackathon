// ===== Turso HTTP 数据库（云端持久化）=====
// 直接通过 Turso Pipeline REST API 查询

const TURSO_HTTP = 'https://111-jw1029.aws-ap-northeast-1.turso.io';
const TURSO_TOKEN = 'eyJhbGciOiJFZERTQSIsInR5cCI6IkpXVCJ9.eyJpYXQiOjE3ODQxODk3NzAsImlkIjoiMDE5ZjY4YWEtYTgwMS03NTdkLTg5ZGItNzRkZWQ3YmU0NTI5Iiwia2lkIjoiOVlueUhvME9NaVY5NmFnQURXVW9KM001Rm9OSkNsb0tQUzhKZ2NodlBmOCIsInJpZCI6IjA4OGFiZTE1LTI2NTEtNGE2My1iMzAxLTNiNGQ0OTk2NDU0YSJ9.lldBAW8bWD8sII9A9Ykid5h7PVniMwd3HlqtXwbwV7LSqLMCZQ2Sbfsj-EHUceehtPacZ70ONMRpFcGFOkGDAw';

async function turso(sql: string, params?: unknown[]): Promise<Array<Record<string, unknown>>> {
  const args = params ? params.map(a => {
    if (a === null || a === undefined) return { type: 'null' as const };
    if (typeof a === 'number') return { type: 'float' as const, value: a };
    return { type: 'text' as const, value: String(a) };
  }) : [];

  const res = await fetch(`${TURSO_HTTP}/v2/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TURSO_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests: [{ type: 'execute', stmt: { sql, args } }, { type: 'close' }] }),
  });
  if (!res.ok) throw new Error(`Turso ${res.status}`);
  const data = await res.json() as {
    results: Array<{
      type: string; error?: { message: string };
      response?: { result?: { cols?: Array<{ name: string }>; rows?: Array<Array<{ type: string; value: string }>> } };
    }>;
  };
  const r = data.results[0];
  if (r?.type === 'error') throw new Error(r.error?.message || 'SQL error');

  const cols = r?.response?.result?.cols || [];
  const rows = r?.response?.result?.rows || [];

  // 将 [[{type,value},...],...] 转为 [{col:value,...},...]
  return rows.map((row: Array<{ type: string; value: string }>) => {
    const obj: Record<string, unknown> = {};
    cols.forEach((col: { name: string }, i: number) => {
      const cell = row[i];
      if (!cell) { obj[col.name] = null; return; }
      if (cell.type === 'float') { obj[col.name] = parseFloat(cell.value); return; }
      if (cell.type === 'null') { obj[col.name] = null; return; }
      obj[col.name] = cell.value;
    });
    return obj;
  });
}

// thenable QueryBuilder
class QB {
  t = ''; c = '*'; w = ''; p: unknown[] = []; o = ''; d = 'ASC'; l = 0;
  select(t: string) { this.t = t; return this; }
  fields(...cols: string[]) { this.c = cols.join(', '); return this; }
  where(clause: string, params?: unknown[]) { this.w = clause; this.p = params || []; return this; }
  orderBy(col: string, dir: string) { this.o = col; this.d = dir; return this; }
  limit(n: number) { this.l = n; return this; }
  then<T>(resolve: (v: Array<Record<string, unknown>>) => T, reject?: (e: unknown) => T) {
    let s = `SELECT ${this.c} FROM ${this.t}`;
    if (this.w) s += ` WHERE ${this.w}`;
    if (this.o) s += ` ORDER BY ${this.o} ${this.d}`;
    if (this.l > 0) s += ` LIMIT ${this.l}`;
    return turso(s, this.p.length > 0 ? this.p : undefined).then(resolve, reject);
  }
}

export const db = {
  select: (table: string) => new QB().select(table),
  insert: (table: string, values: Record<string, unknown>) => {
    const ks = Object.keys(values);
    return turso(`INSERT INTO ${table} (${ks.join(', ')}) VALUES (${ks.map(() => '?').join(', ')})`, Object.values(values));
  },
  update: (table: string, values: Record<string, unknown>, whereClause: string, params?: unknown[]) => {
    const sets = Object.keys(values).map(k => `${k} = ?`);
    return turso(`UPDATE ${table} SET ${sets.join(', ')} WHERE ${whereClause}`, [...Object.values(values), ...(params || [])]);
  },
  delete: (table: string, whereClause: string, params?: unknown[]) =>
    turso(`DELETE FROM ${table} WHERE ${whereClause}`, params),
};

export function generateId(): string { return Date.now().toString(36) + Math.random().toString(36).substring(2, 9); }
export function generateToken(): string { return 'tok_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 16); }
