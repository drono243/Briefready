export const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_DOCX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_PDF_PAGES = 30;
export const MAX_DRAFT_BYTES = 400 * 1024; // 400 KB
export const MAX_DRAFT_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

/**
 * Removes NUL and ASCII control characters except newline (\n) and tab (\t),
 * converts CRLF/CR to LF, and normalizes Unicode to NFC.
 */
export function sanitizePlainText(input: string): string {
  return input
    .normalize('NFC')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

/**
 * Removes all control characters including newlines for single-line fields.
 */
export function sanitizeSingleLine(input: string, maxLength: number): string {
  return input
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}
