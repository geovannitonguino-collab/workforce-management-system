import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Landing, Pricing } from '@/pages/Marketing';

describe('public pages', () => {
  it('pricing shows the Paddle prices and totals the team', () => {
    render(<MemoryRouter><Pricing /></MemoryRouter>);
    expect(screen.getAllByText(/79/).length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText(/people|personas/i), { target: { value: '25' } });
    expect(screen.getByText(/229/)).toBeTruthy(); // 79 + 25 x 6
  });

  it('landing links to sign-in, pricing and the three legal pages', () => {
    render(<MemoryRouter><Landing /></MemoryRouter>);
    const hrefs = screen.getAllByRole('link').map(a => a.getAttribute('href'));
    for (const h of ['/login', '/pricing', '/terms', '/privacy', '/refunds']) expect(hrefs).toContain(h);
  });
});
