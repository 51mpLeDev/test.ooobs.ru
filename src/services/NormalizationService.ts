const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Normalize a Russian phone to +7XXXXXXXXXX or return null if invalid. */
export function normalizePhone(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length === 10) {
    return `+7${digits}`;
  }
  if (digits.length === 11 && digits.startsWith('7')) {
    return `+${digits}`;
  }
  if (digits.length === 11 && digits.startsWith('8')) {
    return `+7${digits.slice(1)}`;
  }
  return null;
}

/** Normalize email: trim + lowercase + basic validity check. */
export function normalizeEmail(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const email = String(raw).trim().toLowerCase();
  if (!email || !EMAIL_RE.test(email)) return null;
  return email;
}

export function uniqueSorted(values: string[]): string[] {
  return [...new Set(values)].sort();
}
