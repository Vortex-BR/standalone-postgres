export interface NormalizedPhone {
  original: string;
  normalized: string;
  valid: boolean;
}

export function normalizeBrazilianPhone(value: string): NormalizedPhone {
  const original = value;
  let digits = value.replace(/\D/g, '');

  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    digits = digits.slice(2);
  }

  const areaCode = Number(digits.slice(0, 2));
  const validLength = digits.length === 10 || digits.length === 11;
  const validAreaCode = areaCode >= 11 && areaCode <= 99;
  const validSubscriber = digits.length === 10
    ? /^[2-5]\d{7}$/.test(digits.slice(2))
    : /^9\d{8}$/.test(digits.slice(2));
  const valid = validLength && validAreaCode && validSubscriber;

  return {
    original,
    normalized: valid ? `55${digits}` : digits,
    valid,
  };
}
