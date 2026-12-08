// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { AppIcon } from './AppIcon';

afterEach(cleanup);

it('loads Apple icons through the image cache, never straight from the network', () => {
  const { container } = render(
    <AppIcon
      url="https://is1-ssl.mzstatic.com/image/thumb/a/100x100bb.jpg"
      name="Planta"
      size={20}
    />,
  );
  const img = container.querySelector('img');
  expect(img?.getAttribute('src')).toBe(
    `daybreak-img://cache/?u=${encodeURIComponent('https://is1-ssl.mzstatic.com/image/thumb/a/100x100bb.jpg')}`,
  );
  // Decorative: the app's name is always printed next to it.
  expect(img?.getAttribute('alt')).toBe('');
});

it('falls back to a letter tile with no icon, or when the image fails', () => {
  const { container, rerender } = render(<AppIcon url={null} name="moss" size={36} />);
  expect(container.textContent).toBe('M');
  rerender(<AppIcon url="https://is1-ssl.mzstatic.com/x.jpg" name="Verdant" size={36} />);
  const img = container.querySelector('img');
  expect(img).not.toBeNull();
  if (img) fireEvent.error(img);
  expect(container.querySelector('img')).toBeNull();
  expect(container.textContent).toBe('V');
});
