import { describe, it, expect } from 'vitest';
import { toCsv } from '@/lib/csv';

describe('toCsv', () => {
  it('keeps names with commas and quotes in a single column', () => {
    const csv = toCsv([['Employee', 'Net'], ['Pérez, Ana "la jefa"', 1234.5]]);
    expect(csv).toBe('"Employee","Net"\n"Pérez, Ana ""la jefa""","1234.5"');
  });
  it('quotes dates that contain commas and line breaks', () => {
    expect(toCsv([['Oct 26, 2026', 'line one\nline two']])).toBe('"Oct 26, 2026","line one\nline two"');
  });
  it('writes empty cells for missing values', () => {
    expect(toCsv([[null, undefined, 0]])).toBe('"","","0"');
  });
});
