export function normalizeFirebasePrivateKey(value: string): string {
  const trimmed = value.trim()
  const quote = trimmed[0]
  const isWrappedInQuotes = (quote === '"' || quote === "'") && trimmed.endsWith(quote)
  const unwrapped = isWrappedInQuotes ? trimmed.slice(1, -1) : trimmed

  return unwrapped.replace(/\r\n?/g, '\n').replace(/\\+n/g, '\n')
}
