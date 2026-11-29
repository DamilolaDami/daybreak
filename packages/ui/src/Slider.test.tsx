import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import axe from 'axe-core';
import { afterEach, expect, it } from 'vitest';
import { Slider } from './Slider';

afterEach(cleanup);

it('exposes range bounds and values, keyboard focus, dismissable tooltip and passes axe', async () => {
  function Example() {
    const [value, setValue] = useState(28);
    return (
      <Slider label="Glass blur" min={0} max={48} value={value} unit="px" onChange={setValue} />
    );
  }
  const user = userEvent.setup();
  const { container } = render(<Example />);
  const slider = screen.getByRole('slider', { name: 'Glass blur' });
  await user.tab();
  expect(document.activeElement).toBe(slider);
  expect(slider.getAttribute('min')).toBe('0');
  expect(slider.getAttribute('max')).toBe('48');
  expect(slider.getAttribute('aria-valuetext')).toBe('28px');
  const tip = screen.getByRole('tooltip', { hidden: true });
  expect(tip.hasAttribute('data-open')).toBe(true);
  await user.keyboard('{Escape}');
  expect(tip.hasAttribute('data-open')).toBe(false);
  fireEvent.change(slider, { target: { value: '36' } });
  expect(slider.getAttribute('aria-valuetext')).toBe('36px');
  expect(slider.style.getPropertyValue('--slider-fill')).toBe('75%');
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});
