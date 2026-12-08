export interface PiiRedactionEntry {
  type: 'email' | 'phone';
  original: string;
  replacement: string;
}

export interface PiiRedactionResult {
  redactedText: string;
  redactionCount: number;
  redactions: PiiRedactionEntry[];
}

const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
// Matches international/Indian/US phone numbers (e.g., +91 98765 43210, (415) 555-0192, 9876543210)
const PHONE_REGEX =
  /(?<![\w-])(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,5}\)[\s.-]?|\d{3,5}[\s.-])\d{3,5}(?:[\s.-]\d{2,5})?(?!\w)|(?<![\w-])\+?\d{10,13}(?!\w)/g;

export function redactPii(text: string): PiiRedactionResult {
  const redactions: PiiRedactionEntry[] = [];

  let result = text.replace(EMAIL_REGEX, (match) => {
    redactions.push({
      type: 'email',
      original: match,
      replacement: '[EMAIL_REDACTED]',
    });
    return '[EMAIL_REDACTED]';
  });

  result = result.replace(PHONE_REGEX, (match) => {
    const digitsOnly = match.replace(/\D/g, '');
    // Avoid masking dates like 2026-05-15 or short numbers/budgets
    if (digitsOnly.length < 10 || digitsOnly.length > 15) {
      return match;
    }
    redactions.push({
      type: 'phone',
      original: match,
      replacement: '[PHONE_REDACTED]',
    });
    return '[PHONE_REDACTED]';
  });

  return {
    redactedText: result,
    redactionCount: redactions.length,
    redactions,
  };
}

export function normalizeRequestWhitespace(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\t/g, ' ')
    .replace(/[ ]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 8000);
}

/**
 * Escapes closing XML delimiters inside untrusted client text before fencing
 * to defend against prompt-injection breakouts.
 */
export function fenceClientRequest(rawText: string, tagName = 'client_request'): string {
  const safeBody = rawText
    .replace(new RegExp(`</?${tagName}[^>]*>`, 'gi'), '[escaped_tag]')
    .slice(0, 8000);
  return `<${tagName}>\n${safeBody}\n</${tagName}>`;
}
