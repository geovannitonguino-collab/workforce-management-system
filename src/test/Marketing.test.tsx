import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const requestTrial = vi.fn();
vi.mock('@/lib/provider', () => ({ requestTrial: (...a: unknown[]) => requestTrial(...a) }));

import { Landing, Pricing } from '@/pages/Marketing';

describe('public pages', () => {
  beforeEach(() => requestTrial.mockReset());

  it('pricing totals the team: yearly by default (65 a month), monthly at 79', () => {
    render(<MemoryRouter><Pricing /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText(/how many people|cuántas personas/i), { target: { value: '25' } });
    expect(screen.getByTestId('total').textContent).toContain('2580'); // (65 + 25 x 6) x 12
    fireEvent.click(screen.getByRole('button', { name: /^(monthly|mensual)$/i }));
    expect(screen.getByTestId('total').textContent).toContain('229'); // 79 + 25 x 6
  });

  it('trial form sends the request and confirms it; a failure keeps the form and shows the email', async () => {
    render(<MemoryRouter><Pricing /></MemoryRouter>);
    const fill = (re: RegExp, v: string) => fireEvent.change(screen.getByLabelText(re), { target: { value: v } });
    fill(/your name|tu nombre/i, 'Ana');
    fill(/^company$|^empresa$/i, 'Acme');
    fill(/work email|correo de trabajo/i, 'ana@acme.com');
    fill(/people on your team|personas en tu equipo/i, '12');

    requestTrial.mockResolvedValueOnce('error');
    fireEvent.click(screen.getByRole('button', { name: /request free trial|pedir prueba gratis/i }));
    expect((await screen.findByRole('alert')).textContent).toContain('contacto@geovannix.com');

    requestTrial.mockResolvedValueOnce('sent');
    fireEvent.click(screen.getByRole('button', { name: /request free trial|pedir prueba gratis/i }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('ana@acme.com'));
    expect(requestTrial).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Ana', company: 'Acme', email: 'ana@acme.com', teamSize: 12 }));
  });

  it('landing links to sign-in, pricing and the three legal pages', () => {
    render(<MemoryRouter><Landing /></MemoryRouter>);
    const hrefs = screen.getAllByRole('link').map(a => a.getAttribute('href'));
    for (const h of ['/login', '/pricing', '/terms', '/privacy', '/refunds']) expect(hrefs).toContain(h);
  });
});
