const SECRET_KEY = /(authorization|api[_-]?key|token|secret|password|cookie)/i;

export function redactSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSecrets);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, nested]) => [
      key,
      SECRET_KEY.test(key) ? '[REDACTED]' : redactSecrets(nested),
    ]),
  );
}
