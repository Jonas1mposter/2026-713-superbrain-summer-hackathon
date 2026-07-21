// Alpha 1.9.10 / CSV 批量导入：解析 + 字段映射 + 校验 + 提交
// 设计：后端负责解析（前端只传 CSV 文本），解析结果落库 csv_imports，
// 待管理员在 UI 预览审批后再 commit，避免内存态在 CF 多实例间丢失。

import type { Account } from '../data/mockData'
import { findAccountByPhone, addAccount } from '../data/mockData'
import { generateAccountId, saveCsvImport, getCsvImport, markCsvImportCommitted } from '../data/db'

// ============ 1) CSV 文本解析（支持 BOM / CRLF / 引号包裹 / 转义引号） ============
export function parseCSV(text: string): string[][] {
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1) // 去 UTF-8 BOM
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++ }
        else inQuotes = false
      } else field += ch
    } else {
      if (ch === '"') inQuotes = true
      else if (ch === ',') { row.push(field); field = '' }
      else if (ch === '\r') { /* 忽略，等 \n */ }
      else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = '' }
      else field += ch
    }
  }
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row) }
  // 丢弃完全空白的行
  return rows.filter((r) => r.some((c) => (c ?? '').trim() !== ''))
}

// 多值字段：英文分号 `;` 分隔；「无」或空 → 空数组
export function splitMulti(v: string): string[] {
  if (!v || v.trim() === '' || v.trim() === '无') return []
  return v.split(';').map((s) => s.trim()).filter((s) => s !== '' && s !== '无')
}

// ============ 2) 列定义（与 csv-templates 表头严格一致） ============
type FieldKind = 'text' | 'gender' | 'mentorGender' | 'bool' | 'multi' | 'number' | 'region' | 'qualification'
interface ColSpec { field: string; kind: FieldKind; required: boolean }

const STUDENT_COLS: Record<string, ColSpec> = {
  '手机号': { field: 'phone', kind: 'text', required: true },
  '姓名': { field: 'name', kind: 'text', required: true },
  '性别': { field: 'gender', kind: 'gender', required: true },
  '年级': { field: 'grade', kind: 'text', required: true },
  '性格': { field: 'personality', kind: 'text', required: true },
  '感兴趣方向': { field: 'interests', kind: 'text', required: true },
  '学校': { field: 'school', kind: 'text', required: true },
  '微信号': { field: 'wechat', kind: 'text', required: true },
  '客服尺码': { field: 'tshirtSize', kind: 'text', required: true },
  '备注': { field: 'note', kind: 'text', required: true },
  '需求类型': { field: 'needType', kind: 'text', required: true },
  '期望导师性别': { field: 'preferredMentorGender', kind: 'mentorGender', required: true },
  '要求同地区': { field: 'preferredSameRegion', kind: 'bool', required: true },
  '所在地区': { field: 'region', kind: 'region', required: true },
  '期望时段': { field: 'preferredSlots', kind: 'multi', required: true },
  '必需资质': { field: 'requiredQualifications', kind: 'multi', required: true },
}

const MENTOR_COLS: Record<string, ColSpec> = {
  '手机号': { field: 'phone', kind: 'text', required: true },
  '姓名': { field: 'name', kind: 'text', required: true },
  '性别': { field: 'gender', kind: 'gender', required: true },
  '常住城市': { field: 'city', kind: 'text', required: true },
  '期望学员性别': { field: 'expectedStudentGender', kind: 'mentorGender', required: true },
  '每月可用档位': { field: 'monthlyAvailableSlots', kind: 'multi', required: true },
  '所属行业': { field: 'industry', kind: 'text', required: true },
  '可提供服务': { field: 'serviceTypes', kind: 'multi', required: true },
  '专精领域': { field: 'specialty', kind: 'text', required: true },
  '期望辅导区域': { field: 'preferredRegion', kind: 'region', required: true },
  '可同时辅导人数': { field: 'maxCapacity', kind: 'number', required: true },
  '擅长授课主题': { field: 'teachingTopics', kind: 'text', required: true },
  '资质类型': { field: 'qualification', kind: 'qualification', required: true },
  '毕业院校': { field: 'mentorSchool', kind: 'text', required: true },
  '工作年限': { field: 'workYears', kind: 'number', required: true },
  '所在机构': { field: 'organization', kind: 'text', required: true },
  '年度时长上限': { field: 'annualHoursCap', kind: 'number', required: true },
  '导师微信号': { field: 'wechat', kind: 'text', required: true },
  '飞书用户ID': { field: 'larkOpenId', kind: 'text', required: true },
  '擅长领域标签': { field: 'tags', kind: 'multi', required: true },
}

function defaultNumber(field: string): number {
  if (field === 'maxCapacity') return 1
  return 0
}

// ============ 3) 单值归一化 ============
function normalizeValue(spec: ColSpec, raw: string): { value: any; error?: string } {
  const v = (raw ?? '').trim()
  const isNone = v === '无'
  switch (spec.kind) {
    case 'text':
    case 'region':
    case 'qualification':
      return { value: isNone ? '' : v }
    case 'gender': {
      const map: Record<string, string> = { '男': 'male', '女': 'female', '其他': 'other' }
      if (isNone) return { value: '' }
      const g = map[v]
      return g ? { value: g } : { value: '', error: `应为 男/女/其他，收到「${v}」` }
    }
    case 'mentorGender': {
      const map: Record<string, string> = { '不限': 'any', '男': 'male', '女': 'female' }
      if (isNone) return { value: 'any' }
      const g = map[v]
      return g ? { value: g } : { value: 'any', error: `应为 不限/男/女，收到「${v}」` }
    }
    case 'bool': {
      if (isNone) return { value: false }
      const low = v.toLowerCase()
      if (['是', 'true', '1', 'yes', 'y', '对'].includes(low)) return { value: true }
      if (['否', 'false', '0', 'no', 'n'].includes(low)) return { value: false }
      return { value: false, error: `应为 是/否，收到「${v}」` }
    }
    case 'multi':
      return { value: splitMulti(v) }
    case 'number': {
      if (isNone) return { value: defaultNumber(spec.field) }
      const n = parseInt(v, 10)
      if (Number.isNaN(n)) return { value: defaultNumber(spec.field), error: `应为数字，收到「${v}」` }
      return { value: n }
    }
  }
  return { value: v }
}

export interface CsvRowResult {
  rowIndex: number
  fields: Record<string, any>
  errors: string[]
  valid: boolean
}

export interface CsvImportResult {
  batchId: string
  type: 'student' | 'mentor'
  total: number
  validCount: number
  invalidCount: number
  rows: CsvRowResult[]
}

// ============ 4) 解析 + 校验 ============
export async function importCsvAccounts(
  db: any,
  type: 'student' | 'mentor',
  csv: string,
): Promise<{ ok: true; data: CsvImportResult } | { ok: false; message: string }> {
  const cols = type === 'student' ? STUDENT_COLS : MENTOR_COLS
  const matrix = parseCSV(csv)
  if (matrix.length < 2) return { ok: false, message: 'CSV 无数据行（仅表头或为空）' }

  const header = matrix[0].map((h) => (h ?? '').trim())
  const missing = Object.keys(cols).filter((h) => !header.includes(h))
  if (missing.length) return { ok: false, message: `表头缺少必需列：${missing.join('、')}` }

  const headerIndex: Record<string, number> = {}
  header.forEach((h, i) => { headerIndex[h] = i })

  const rows: CsvRowResult[] = []
  const seenPhones = new Set<string>()
  let validCount = 0
  let invalidCount = 0

  for (let r = 1; r < matrix.length; r++) {
    const cells = matrix[r]
    const fields: Record<string, any> = {}
    const errors: string[] = []
    for (const [colName, spec] of Object.entries(cols)) {
      const raw = cells[headerIndex[colName]] ?? ''
      const { value, error } = normalizeValue(spec, raw)
      fields[spec.field] = value
      if (error) errors.push(`${colName}：${error}`)
    }
    // 手机号格式 + 重复性（批次内 / DB 已存在）
    const phone = (fields.phone ?? '').toString()
    if (!/^\d{11}$/.test(phone)) {
      errors.push('手机号：应为 11 位数字')
    } else {
      if (seenPhones.has(phone)) errors.push('手机号：本批次内重复')
      else {
        seenPhones.add(phone)
        const exist = await findAccountByPhone(db, phone)
        if (exist) errors.push('手机号：已在白名单中')
      }
    }
    const valid = errors.length === 0
    if (valid) validCount++; else invalidCount++
    rows.push({ rowIndex: r, fields, errors, valid })
  }

  const batchId = `csv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  await saveCsvImport(db, {
    id: batchId,
    type,
    rows: JSON.stringify(rows),
    status: 'pending',
    createdAt: Date.now(),
  })
  return { ok: true, data: { batchId, type, total: rows.length, validCount, invalidCount, rows } }
}

// ============ 5) 提交（仅校验通过行） ============
export async function commitCsvImport(
  db: any,
  batchId: string,
): Promise<{ ok: true; imported: number; skipped: number; failed: number; details: string[] }
  | { ok: false; message: string }> {
  const batch = await getCsvImport(db, batchId)
  if (!batch) return { ok: false, message: '导入批次不存在' }
  if (batch.status === 'committed') return { ok: false, message: '该批次已导入，不能重复提交' }

  const rows: CsvRowResult[] = JSON.parse(batch.rows)
  let imported = 0
  let skipped = 0
  let failed = 0
  const details: string[] = []

  for (const row of rows) {
    if (!row.valid) { skipped++; continue }
    const phone = row.fields.phone
    if (await findAccountByPhone(db, phone)) {
      skipped++
      details.push(`跳过 ${phone}：已存在于白名单`)
      continue
    }
    try {
      const acc: Account = {
        id: await generateAccountId(db, batch.type),
        phone,
        name: row.fields.name,
        type: batch.type,
        password: 'yizhiling2026',
        mustChangePassword: 1,
        avatar: batch.type === 'mentor' ? '🧑‍🏫' : '👤',
        createdAt: Date.now(),
        ...row.fields,
      } as Account
      await addAccount(db, acc)
      imported++
    } catch (e: any) {
      failed++
      details.push(`失败 ${phone}：${e?.message || String(e)}`)
    }
  }

  await markCsvImportCommitted(db, batchId)
  return { ok: true, imported, skipped, failed, details }
}
