// Compare text that the native verifiers treat as the same field contents.
// Only line-ending representation may differ; every other character must
// still match. This keeps CRLF/LF host behavior from becoming a false edit.
export function sameExactText(a, b) {
  if (a === b) return true
  return a.replace(/\r\n/g, '\n').replace(/\r/g, '\n') ===
    b.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}