// match_config 单元测试 —— 高 ROI #4 配套
// 验证 getMatchConfig 首次访问返回默认值 + setMatchConfig 后能读到新值

import { ensureSchema, getMatchConfig, setMatchConfig, type D1Binding } from '../src/data/db.ts'
import { DEFAULT_MATCH_CONFIG } from '../src/data/db.ts'

let pass = 0, fail = 0
function assert(c: any, m: string) { if (c) { pass++; console.log(`  ✓ ${m}`) } else { fail++; console.error(`  ✗ ${m}`) } }

// 复用 scripts/test-accounts-match.ts 里的 MockD1
class MockD1 implements D1Binding {
  private tables = new Map<string, any[]>()
  private schemas = new Map<string, string[]>()
  prepare(sql: string) {
    const self = this
    const b = {
      _sql: sql, _bindings: [] as any[],
      bind(...args: any[]) { this._bindings = args; return this },
      async run() { return self.exec(this._sql, this._bindings) },
      async first() { return self.queryOne(this._sql, this._bindings) },
      async all() { return { results: self.queryAll(this._sql, this._bindings) } },
    }
    return b
  }
  async batch(stmts: any[]) { for (const s of stmts) await s.run() }
  private exec(sql: string, args: any[]): any {
    const s = sql.trim()
    if (/^CREATE\s+/i.test(s)) { this.handleCreate(s); return { meta: { changes: 0 } } }
    if (/^INSERT/i.test(s)) return { meta: { changes: this.handleInsert(s, args) } }
    if (/^UPDATE/i.test(s)) return { meta: { changes: this.handleUpdate(s, args) } }
    if (/^DELETE/i.test(s)) return { meta: { changes: this.handleDelete(s, args) } }
    return { meta: { changes: 0 } }
  }
  private queryOne(sql: string, args: any[]): any { return this.queryAll(sql, args)[0] }
  private queryAll(sql: string, args: any[]): any[] {
    const s = sql.trim()
    if (/^SELECT\s+COUNT/i.test(s)) {
      const m = s.match(/FROM\s+(\w+)/i); if (m) return [{ n: (this.tables.get(m[1]) || []).length }]
      return []
    }
    if (/^SELECT\s+\*/i.test(s)) {
      const m = s.match(/FROM\s+(\w+)/i); if (!m) return []
      let r = [...(this.tables.get(m[1]) || [])]
      const wm = s.match(/WHERE\s+id\s*=\s*\?/i)
      if (wm) r = r.filter((x) => x.id === args[0])
      return r
    }
    return []
  }
  private handleCreate(sql: string) {
    const tm = sql.match(/CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+(\w+)\s*\(([^)]+)\)/i)
    if (tm) {
      const name = tm[1]
      if (!this.tables.has(name)) {
        const cols = tm[2].split(',').map((c) => c.trim().split(/\s+/)[0]).filter(Boolean)
        this.tables.set(name, []); this.schemas.set(name, cols)
      }
    }
  }
  private handleInsert(sql: string, args: any[]): number {
    const m = sql.match(/INSERT\s+OR\s+REPLACE\s+INTO\s+(\w+)\s*\(([^)]+)\)\s*VALUES\s*\(([^)]+)\)/i)
    if (!m) return 0
    const name = m[1]; const cols = m[2].split(',').map((c) => c.trim())
    if (!this.tables.has(name)) { this.tables.set(name, []); this.schemas.set(name, cols) }
    const tbl = this.tables.get(name)!
    const row: any = {}; cols.forEach((c, i) => row[c] = args[i])
    const idx = tbl.findIndex((r) => r.id === row.id)
    if (idx >= 0) tbl[idx] = row; else tbl.push(row)
    return 1
  }
  private handleUpdate(sql: string, args: any[]): number {
    const m = sql.match(/UPDATE\s+(\w+)\s+SET\s+([^]+?)\s+WHERE\s+(\w+)\s*=\s*\?/i)
    if (!m) return 0
    const tbl = this.tables.get(m[1]) || []
    const sets = m[2].split(',').map((s) => s.trim().split('=')[0].trim())
    const wv = args[args.length - 1]
    let n = 0
    for (const r of tbl) if (r[m[3]] === wv) { sets.forEach((c, i) => r[c] = args[i]); n++ }
    return n
  }
  private handleDelete(sql: string, args: any[]): number {
    const m = sql.match(/DELETE\s+FROM\s+(\w+)(?:\s+WHERE\s+(\w+)\s*=\s*\?)?/i)
    if (!m) return 0
    const tbl = this.tables.get(m[1]) || []
    if (!m[2]) { this.tables.set(m[1], []); return tbl.length }
    const before = tbl.length
    this.tables.set(m[1], tbl.filter((r) => r[m[2]] !== args[0]))
    return before - this.tables.get(m[1])!.length
  }
}

console.log('=== match_config 单元测试 ===\n')

const db = new MockD1()
await ensureSchema(db)

console.log('1) 首次访问：返回默认值并自动插入 default 行')
const cfg0 = await getMatchConfig(db)
assert(cfg0.strongMin === 80, `默认 strongMin=80 (实际: ${cfg0.strongMin})`)
assert(cfg0.cautionMax === 60, `默认 cautionMax=60 (实际: ${cfg0.cautionMax})`)
assert(cfg0.topN === 3, `默认 topN=3 (实际: ${cfg0.topN})`)
assert(JSON.stringify(cfg0) === JSON.stringify(DEFAULT_MATCH_CONFIG), '与 DEFAULT_MATCH_CONFIG 一致')

console.log('\n2) setMatchConfig 更新部分字段')
const cfg1 = await setMatchConfig(db, { topN: 5 })
assert(cfg1.topN === 5, `topN 更新为 5 (实际: ${cfg1.topN})`)
assert(cfg1.strongMin === 80, '未传 strongMin 保持原值 80')
assert(cfg1.cautionMax === 60, '未传 cautionMax 保持原值 60')

console.log('\n3) 再次 getMatchConfig 能读到更新后的值')
const cfg2 = await getMatchConfig(db)
assert(cfg2.topN === 5, `topN 持久化生效 (实际: ${cfg2.topN})`)

console.log('\n4) setMatchConfig 多字段更新')
const cfg3 = await setMatchConfig(db, { strongMin: 75, cautionMax: 55, topN: 4 })
assert(cfg3.strongMin === 75, `strongMin 更新为 75`)
assert(cfg3.cautionMax === 55, `cautionMax 更新为 55`)
assert(cfg3.topN === 4, `topN 更新为 4`)

console.log('\n5) 边界值：极端阈值')
const cfg4 = await setMatchConfig(db, { strongMin: 100, cautionMax: 0, topN: 1 })
assert(cfg4.strongMin === 100, 'strongMin=100（极端）')
assert(cfg4.topN === 1, 'topN=1（极端）')

console.log(`\n========== match_config 测试: ${pass} 通过, ${fail} 失败 ==========`)
process.exit(fail > 0 ? 1 : 0)
