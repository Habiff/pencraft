import fs from 'node:fs'
const source = fs.readFileSync(new URL('../../extension/content.js', import.meta.url), 'utf8')
const rule = source.match(/\.btile\s*\{([^}]*)\}/)?.[1]
if (!rule) throw new Error('real .btile rule missing')
for (const token of ['width: 24px', 'height: 24px', 'border-radius: 10px', 'border: 1px solid rgba(134, 239, 172, 0.55)']) {
  if (!rule.includes(token)) throw new Error('missing ' + token)
}
if (!source.includes('const PEN_SIZE = 24')) throw new Error('PEN_SIZE not compact')
if (rule.includes('width: 32px') || rule.includes('border: 0')) throw new Error('old badge sizing remains')
console.log('PASS real extension compact pen: 24x24, restrained green border, PEN_SIZE 24')
