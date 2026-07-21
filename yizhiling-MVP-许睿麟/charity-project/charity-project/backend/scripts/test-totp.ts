// TOTP 算法单元测试 —— 用 RFC 6238 附录 B 官方测试向量
// 验证 Base32 编码 / HMAC-SHA1 / Dynamic Truncation / 6 位格式化各环节

import {
  generateTOTP,
  verifyTOTP,
  generateSecret,
  generateOtpAuthUri,
} from '../src/data/totp.ts'

let pass = 0
let fail = 0
function assert(cond: any, msg: string) {
  if (cond) { pass++; console.log(`  ✓ ${msg}`) }
  else { fail++; console.error(`  ✗ ${msg}`) }
}

console.log('1) generateSecret')
const secret = generateSecret(20)
assert(secret.length === 32, `生成 32 字符 Base32 密钥 (实际: ${secret.length})`)
assert(/^[A-Z2-7]+$/.test(secret), `仅含 Base32 字符 [A-Z2-7] (实际: ${secret})`)
const secret2 = generateSecret(20)
assert(secret !== secret2, '两次生成密钥不同（随机性）')

console.log('\n2) generateTOTP 当前时间')
const nowCounter = Math.floor(Date.now() / 30000)
const code = await generateTOTP(secret, nowCounter)
assert(/^\d{6}$/.test(code), `当前时间生成 6 位数字码 (实际: ${code})`)

console.log('\n3) verifyTOTP 验证刚生成的码')
const valid = await verifyTOTP(secret, code)
assert(valid, 'verifyTOTP 通过自己刚生成的码')

console.log('\n4) verifyTOTP 拒绝错误码')
const wrong = await verifyTOTP(secret, '000000')
assert(!wrong, 'verifyTOTP 拒绝 "000000"（恰好匹配的概率为百万分之一）')
const wrong2 = await verifyTOTP(secret, 'abcdef')
assert(!wrong2, 'verifyTOTP 拒绝非数字码 "abcdef"')

console.log('\n5) RFC 6238 官方测试向量（8 位截取后 6 位）')
// RFC 6238 Appendix B 测试向量：
//   secret = "12345678901234567890" (20 bytes ASCII) → Base32 编码
//   8 位码 → 取后 6 位
const rfcSecret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
const rfcTests = [
  { time: 59,           expected6: '287082',  raw8: '94287082' },
  { time: 1111111109,   expected6: '081804',  raw8: '07081804' },
  { time: 1111111111,   expected6: '050471',  raw8: '14050471' },
  { time: 1234567890,   expected6: '005924',  raw8: '89005924' },
  { time: 2000000000,   expected6: '279037',  raw8: '69279037' },
]
for (const t of rfcTests) {
  const counter = Math.floor(t.time / 30)
  const got = await generateTOTP(rfcSecret, counter)
  assert(
    got === t.expected6,
    `T=${t.time} (8位=${t.raw8}) 期望 ${t.expected6} 实际 ${got}`
  )
}

console.log('\n6) verifyTOTP window 容差（基于真实时间）')
// 验证码在前后 30 秒的 ±1 window 内都应被接受
for (const offset of [-1, 0, 1]) {
  const c = await generateTOTP(secret, nowCounter + offset)
  const ok = await verifyTOTP(secret, c)
  assert(ok, `offset=${offset} (counter=${nowCounter + offset}) 码 ${c} 应验证通过`)
}
// 超出 window 的码应被拒绝
const tooFar = await generateTOTP(secret, nowCounter - 5)
const tooFarOk = await verifyTOTP(secret, tooFar)
assert(!tooFarOk, `offset=-5 超出 window 应被拒绝 (码=${tooFar})`)

console.log('\n7) otpauth URI 格式')
const uri = generateOtpAuthUri(secret, 'admin', 'CharityAdmin')
assert(uri.startsWith('otpauth://totp/'), 'URI 协议正确')
assert(uri.includes('secret=' + secret), 'URI 含 secret 参数')
assert(uri.includes('issuer=CharityAdmin'), 'URI 含 issuer 参数')
assert(uri.includes('digits=6'), 'URI 指定 6 位')
assert(uri.includes('period=30'), 'URI 指定 30 秒周期')

console.log('\n8) 边界情况')
// 长时间前后极端 counter
const farFuture = await generateTOTP(secret, 2 ** 40)
assert(/^\d{6}$/.test(farFuture), `超大 counter 仍生成 6 位码 (实际: ${farFuture})`)
const farPast = await generateTOTP(secret, 0)
assert(/^\d{6}$/.test(farPast), `counter=0 仍生成 6 位码 (实际: ${farPast})`)

console.log(`\n========== TOTP 测试结果: ${pass} 通过, ${fail} 失败 ==========`)
process.exit(fail > 0 ? 1 : 0)
