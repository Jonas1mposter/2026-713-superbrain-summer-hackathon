// TOTP (RFC 6238) —— 基于 HMAC-SHA1 的 6 位动态密码
// Cloudflare Workers / D1 环境实现
// 标准协议：任何遵循 RFC 6238 的 Authenticator app 都可兼容

const B32_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

// 生成 Base32 编码的随机密钥（默认 20 字节 = 32 Base32 字符，160 bit 强度）
// 标准 Base32 编码：每 5 bit 编码为 1 个字符（A-Z + 2-7），不用简单的"1 字节 = 1 字符"
export function generateSecret(byteLen = 20): string {
  const arr = new Uint8Array(byteLen)
  crypto.getRandomValues(arr)
  // 标准 Base32 编码（5 bit → 1 字符），确保 Authenticator 扫码后字节数一致
  let bits = 0
  let value = 0
  let out = ''
  for (const b of arr) {
    value = (value << 8) | b
    bits += 8
    while (bits >= 5) {
      bits -= 5
      out += B32_CHARS[(value >>> bits) & 0x1f]
    }
  }
  // 处理剩余位（不足 5 bit 时左填充 0）
  if (bits > 0) out += B32_CHARS[(value << (5 - bits)) & 0x1f]
  return out
}

// 生成 otpauth URI（Authenticator app 扫码用的标准格式）
export function generateOtpAuthUri(secret: string, account: string, issuer: string): string {
  const label = `${issuer}:${account}`
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: 'SHA1',
    digits: '6',
    period: '30',
  })
  return `otpauth://totp/${encodeURIComponent(label)}?${params.toString()}`
}

// Base32 解码（HMAC 需要原始字节，不能直接用字符串）
function base32Decode(s: string): Uint8Array {
  s = s.toUpperCase().replace(/=+$/, '').replace(/\s/g, '')
  const bytes: number[] = []
  let bits = 0
  let value = 0
  for (const c of s) {
    const idx = B32_CHARS.indexOf(c)
    if (idx === -1) throw new Error('invalid_base32')
    value = (value << 5) | idx
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return new Uint8Array(bytes)
}

// 64 位整数 → 8 字节大端
function intToBytes(n: number): Uint8Array {
  const bytes = new Uint8Array(8)
  // JS 数字安全范围 2^53，counter 到 2039 年前不会溢出
  let v = BigInt(n)
  for (let i = 7; i >= 0; i--) {
    bytes[i] = Number(v & 0xffn)
    v >>= 8n
  }
  return bytes
}

// Web Crypto HMAC-SHA1（Cloudflare Workers 原生支持）
async function hmacSha1(keyBytes: Uint8Array, message: Uint8Array): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes as BufferSource,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  )
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, message as BufferSource)
  return new Uint8Array(sig)
}

// 计算指定 counter 的 TOTP 码（6 位数字）
export async function generateTOTP(secretB32: string, counter: number): Promise<string> {
  const keyBytes = base32Decode(secretB32)
  const msg = intToBytes(counter)
  const hmac = await hmacSha1(keyBytes, msg)
  // Dynamic Truncation (RFC 4226 §5.4)
  const offset = hmac[19] & 0x0f
  const code = (
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff)
  ) % 1_000_000
  return code.toString().padStart(6, '0')
}

// 验证 TOTP 码（允许 ±window 个 30 秒步长，吸收两端时钟漂移）
export async function verifyTOTP(secretB32: string, code: string, window = 1): Promise<boolean> {
  if (!/^\d{6}$/.test(code)) return false
  const counter = Math.floor(Date.now() / 30000)
  for (let i = -window; i <= window; i++) {
    const c = await generateTOTP(secretB32, counter + i)
    if (c === code) return true
  }
  return false
}
