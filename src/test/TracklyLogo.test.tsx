import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import TracklyLogo from '@/components/TracklyLogo';

describe('TracklyLogo', () => {
  it('draws the t and the amber dot at the given size, hidden from screen readers by default', () => {
    const { getByTestId } = render(<TracklyLogo size={40} />);
    const svg = getByTestId('trackly-logo');
    expect(svg.getAttribute('width')).toBe('40');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.querySelector('path')?.getAttribute('fill')).toBe('currentColor');
    expect(svg.querySelector('circle')?.getAttribute('class')).toContain('fill-[#F8B03D]');
    // green t on light surfaces, cream in dark mode
    expect(svg.getAttribute('class')).toContain('text-[#0F3E37]');
    expect(svg.getAttribute('class')).toContain('dark:text-[#F5F1E8]');
  });

  it('is announced as Trackly when it stands alone', () => {
    const { getByRole } = render(<TracklyLogo label="Trackly" />);
    expect(getByRole('img', { name: 'Trackly' })).toBeTruthy();
  });

  it('uses a cream t on the brand-color panel', () => {
    const { getByTestId } = render(<TracklyLogo on="primary" />);
    expect(getByTestId('trackly-logo').getAttribute('class')).toContain('text-[#F5F1E8]');
  });
});
