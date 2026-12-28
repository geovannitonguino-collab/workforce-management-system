/** Builds CSV text: every value is quoted and inner quotes are doubled, so commas, quotes and line breaks stay in their column. */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return rows.map(row => row.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
}
