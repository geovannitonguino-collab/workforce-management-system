/// <reference types="node" />
import { describe, it, expect, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PRICE } from '@/lib/pricing';
import { PRIVACY, REFUNDS, TERMS } from '@/lib/legal';

vi.mock('@/lib/provider', () => ({ requestTrial: vi.fn() }));
import { Landing } from '@/pages/Marketing';

/** trial_days of the 'trial' plan after running every migration in order (what a new company gets). */
function trialDaysInDatabase(): number | null {
  const dir = join(process.cwd(), 'supabase', 'migrations');
  let days: number | null = null;
  for (const f of readdirSync(dir).filter(n => n.endsWith('.sql')).sort()) {
    const sql = readFileSync(join(dir, f), 'utf8').replace(/--.*$/gm, '');
    const seed = sql.match(/\('trial',\s*'[^']*',\s*\d+,\s*'[A-Z]{3}',\s*\d+,\s*(\d+)\)/);
    if (seed) days = Number(seed[1]);
    const upd = sql.match(/update\s+public\.plans\s+set[^;]*trial_days\s*=\s*(\d+)[^;]*where\s+id\s*=\s*'trial'/i);
    if (upd) days = Number(upd[1]);
  }
  return days;
}

describe('free trial length', () => {
  it('a new company gets 30 days, and the app constant matches the database', () => {
    expect(trialDaysInDatabase()).toBe(30);
    expect(PRICE.trialDays).toBe(trialDaysInDatabase());
  });

  it('the landing page shows the same number of days', () => {
    render(<MemoryRouter><Landing /></MemoryRouter>);
    expect(screen.getAllByText(new RegExp(`${PRICE.trialDays}(-day| días)`)).length).toBeGreaterThan(0);
    expect(screen.queryByText(/14(-day| días)/)).toBeNull();
  });

  it('the Terms and the refund policy say the same number of days, in both languages', () => {
    for (const lang of ['es', 'en'] as const) {
      for (const doc of [TERMS, REFUNDS]) {
        const text = JSON.stringify(doc[lang]);
        expect(text).toMatch(new RegExp(`${PRICE.trialDays}(-day| días)`));
        expect(text).not.toMatch(/14(-day| días)/);
      }
      expect(JSON.stringify(PRIVACY[lang])).not.toMatch(/14(-day| días)/);
    }
  });
});
