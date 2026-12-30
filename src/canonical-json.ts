// Version 1: JS number format/UTF-16 code-unit key order, no whitespace or BOM.
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'string' && !/[\uD800-\uDFFF]/u.test(value)) return JSON.stringify(value);
  if (typeof value === 'number' && Number.isFinite(value) && (!Number.isInteger(value) || Number.isSafeInteger(value))) return JSON.stringify(value);
  if (Array.isArray(value) && Object.keys(value).length === value.length) return `[${Array.from(value, canonicalJson).join(',')}]`;
  if (typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype) {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(key => `${canonicalJson(key)}:${canonicalJson(record[key])}`).join(',')}}`;
  }
  throw Error('EP02_CANONICAL');
}
