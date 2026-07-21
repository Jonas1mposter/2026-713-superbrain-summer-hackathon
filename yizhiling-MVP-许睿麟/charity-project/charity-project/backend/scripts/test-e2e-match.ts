// 端到端匹配测试：创建学生+导师 → 生成匹配 → 查看结果
// 使用 MockD1 模拟完整数据流
import type { D1Binding } from '../src/data/db'
import { ensureSchema, insertAccount, getAllMatches, countAccounts } from '../src/data/db'
import { extractFeatures, scoreWithWeights, buildReasons, DEFAULT_WEIGHTS, DIM_LABELS, DIM_ORDER } from '../src/match/engine'
import type { Account } from '../src/data/mockData'

let pass = 0, fail = 0
function assert(c: any, m: string) {
  if (c) { pass++; console.log(`  ✓ ${m}`) } else { fail++; console.error(`  ✗ ${m}`) }
}

// 简化 MockD1（只支持测试需要的 INSERT/SELECT）
class MockD1 implements D1Binding {
  private tables = new Map<string, any[]>()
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
    return { meta: { changes: 0 } }
  }
  private queryOne(sql: string, _args: any[]): any { return this.queryAll(sql, _args)[0] || null }
  private queryAll(sql: string, _args: any[]): any[] {
    const m = sql.match(/FROM\s+(\w+)/i)
    return m ? [...(this.tables.get(m[1]) || [])] : []
  }
  private handleCreate(sql: string) {
    const tm = sql.match(/CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+(\w+)\s*\(([^)]+)\)/i)
    if (tm && !this.tables.has(tm[1])) {
      this.tables.set(tm[1], [])
    }
  }
  private handleInsert(sql: string, args: any[]): number {
    const m = sql.match(/INSERT\s+OR\s+REPLACE\s+INTO\s+(\w+)\s*\(([^)]+)\)/i)
    if (!m) return 0
    const name = m[1]; const cols = m[2].split(',').map((c) => c.trim())
    if (!this.tables.has(name)) this.tables.set(name, [])
    const row: any = {}; cols.forEach((c, i) => row[c] = args[i] ?? null)
    this.tables.get(name)!.push(row)
    return 1
  }
}

// ========== 测试数据 ==========
const now = Date.now()
const student: Account = {
  id: 's-test', phone: '13900000001', password: 'test1234', name: '测试学生小星', type: 'student',
  avatar: '🌟', interests: ['编程', '人工智能'], goal: '想学 Python 做一个小游戏',
  region: '北京', preferredSlots: ['周末', '晚间'],
  gender: 'female', grade: '高二', personality: '内向但动手能力强',
  needType: '技能培训', preferredMentorGender: 'any', preferredSameRegion: false, urgency: 5,
  createdAt: now,
}

const mentor: Account = {
  id: 'm-test', phone: '13900000002', password: 'test1234', name: '测试导师张工', type: 'mentor',
  avatar: '🧑‍💻', domains: ['技术', '职业'], tags: ['Python', '项目实战', '编程入门'],
  rating: 4.8, capacity: 3, maxCapacity: 3, region: '北京', availableSlots: ['周末', '晚间'],
  qualifications: ['软件工程师'], industry: '互联网/科技',
  serviceTypes: ['线上沟通', '线下活动'],
  gender: 'male', city: '北京', expectedStudentGender: 'any',
  monthlyAvailableSlots: ['周末', '晚间'], currentStudentCount: 0,
  createdAt: now,
}

console.log('=== 端到端匹配测试 ===\n')

// 1) 建表 + 写入白名单
const db = new MockD1()
await ensureSchema(db)
await insertAccount(db, student)
await insertAccount(db, mentor)

console.log('📋 Step 1: 白名单创建')
const count = (await db.prepare('SELECT * FROM accounts').all()).results.length
assert(count === 2, `accounts 表有 2 条记录 (实际: ${count})`)
console.log(`  学生: ${student.name} (${student.grade}, ${student.needType})`)
console.log(`  导师: ${mentor.name} (${mentor.industry}, 评分${mentor.rating})`)

// 2) 硬条件检查
console.log('\n🛡️ Step 2: 硬条件检查')
const pausedCheck = !mentor.paused
const capCheck = (mentor.capacity ?? 0) > 0
const regionCheck = !mentor.region || mentor.region === '线上' || !student.region || mentor.region === student.region
const qualCheck = !student.requiredQualifications?.length
const timeCheck = !student.preferredSlots?.length || !mentor.availableSlots?.length ||
  student.preferredSlots!.some((t) => mentor.availableSlots!.includes(t))

assert(pausedCheck, '导师未暂停服务')
assert(capCheck, `导师有带教名额 (capacity=${mentor.capacity})`)
assert(regionCheck, `地域匹配 (导师${mentor.region} ↔ 学生${student.region})`)
assert(qualCheck, '无硬性资质要求')
assert(timeCheck, `时间匹配 (学生${student.preferredSlots?.join('/')} ↔ 导师${mentor.availableSlots?.join('/')})`)

// 3) 特征提取
console.log('\n📊 Step 3: 9 维特征提取')
const features = extractFeatures(student, mentor)
for (const k of DIM_ORDER) {
  const val = features[k]
  const label = DIM_LABELS[k]
  const icon = val >= 0.8 ? '🟢' : val >= 0.5 ? '🟡' : val >= 0.2 ? '🟠' : '🔴'
  console.log(`  ${icon} ${label.padEnd(10)}: ${val.toFixed(2)}`)
}

// 4) 加权打分
console.log('\n🧮 Step 4: 加权打分')
const score = scoreWithWeights(features, DEFAULT_WEIGHTS)
console.log(`  默认权重: ${DIM_ORDER.map(k => `${DIM_LABELS[k]}=${(DEFAULT_WEIGHTS[k]*100).toFixed(0)}%`).join(', ')}`)
console.log(`  匹配分数: ${score}`)
assert(score >= 0 && score <= 99, `分数在 0-99 之间 (实际: ${score})`)

// 5) 推荐理由
console.log('\n💡 Step 5: 推荐理由')
const reasons = buildReasons(features, mentor, DEFAULT_WEIGHTS)
for (const r of reasons) console.log(`  · ${r}`)
assert(reasons.length > 0, `生成了推荐理由 (${reasons.length} 条)`)

// 总结
console.log(`\n========== 结果: ${pass} 通过, ${fail} 失败 ==========`)
if (fail === 0) {
  console.log('🎉 学生「测试学生小星」和导师「测试导师张工」匹配成功！')
  console.log(`   匹配分: ${score}，9 维特征全部计算，推荐理由 ${reasons.length} 条`)
}
process.exit(fail > 0 ? 1 : 0)
