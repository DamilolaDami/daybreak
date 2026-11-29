/**
 * Pattern scrubber for logs and diagnostics. Belt and braces on top of the
 * pino redaction list: catches secrets that ended up inside strings.
 */
const PATTERNS: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[REDACTED_PEM]'],
  [/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[REDACTED_JWT]'],
  [/\bsk-[\w-]{8,}/g, '[REDACTED_KEY]'],
  [/\bAIza[\w-]{20,}/g, '[REDACTED_KEY]'],
  [/\b(Bearer)\s+[\w.~+/-]+=*/gi, '$1 [REDACTED]'],
];

export function redactSecrets(text: string): string {
  return PATTERNS.reduce((t, [re, sub]) => t.replace(re, sub), text);
}
