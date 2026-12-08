import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button } from './Button';
import { IconButton } from './IconButton';
import { TextArea } from './TextField';
import { placeTip, Tip, TIP_OPEN_DELAY_MS } from './Tip';

afterEach(cleanup);

const Icon = () => (
  <svg viewBox="0 0 16 16">
    <path d="M2 8h12" />
  </svg>
);

const isOpen = () => screen.getByRole('tooltip', { hidden: true }).hasAttribute('data-open');

async function noAxeViolations(container: HTMLElement) {
  const { violations } = await axe.run(container, {
    rules: { 'color-contrast': { enabled: false } },
  });
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

describe('Tip', () => {
  it('opens on keyboard focus, links aria-describedby, closes on Escape', async () => {
    const user = userEvent.setup();
    render(
      <Tip label="Draft replies" shortcut="⌘D">
        <Button>Draft</Button>
      </Tip>,
    );
    const button = screen.getByRole('button', { name: 'Draft' });
    const tip = screen.getByRole('tooltip', { hidden: true });
    expect(button.getAttribute('aria-describedby')).toBe(tip.id);
    expect(isOpen()).toBe(false);

    await user.tab();
    expect(button).toHaveProperty('ownerDocument.activeElement', button);
    expect(isOpen()).toBe(true);

    await user.keyboard('{Escape}');
    expect(isOpen()).toBe(false);
  });

  it('opens after the hover delay and stays open while hovering the tip', () => {
    vi.useFakeTimers();
    render(
      <Tip label="Refresh">
        <Button>Go</Button>
      </Tip>,
    );
    const wrapper = screen.getByRole('button').parentElement as HTMLElement;
    fireEvent.pointerEnter(wrapper);
    act(() => vi.advanceTimersByTime(TIP_OPEN_DELAY_MS - 1));
    expect(isOpen()).toBe(false);
    act(() => vi.advanceTimersByTime(1));
    expect(isOpen()).toBe(true);

    fireEvent.pointerLeave(wrapper);
    fireEvent.pointerEnter(screen.getByRole('tooltip', { hidden: true }));
    act(() => vi.advanceTimersByTime(500));
    expect(isOpen()).toBe(true);
    vi.useRealTimers();
  });
});

describe('IconButton', () => {
  it('uses the label as accessible name and tooltip without double-reading', async () => {
    const onClick = vi.fn();
    const { container } = render(
      <IconButton label="Refresh reviews" shortcut="⌘R" onClick={onClick}>
        <Icon />
      </IconButton>,
    );
    const button = screen.getByRole('button', { name: 'Refresh reviews' });
    expect(button.getAttribute('type')).toBe('button');
    expect(button.hasAttribute('aria-describedby')).toBe(false);
    expect(button.querySelector('[aria-hidden="true"] svg')).not.toBeNull();
    expect(screen.getByRole('tooltip', { hidden: true }).textContent).toContain('Refresh reviews');

    await userEvent.setup().click(button);
    expect(onClick).toHaveBeenCalledOnce();
    await noAxeViolations(container);
  });

  it('exposes toggle state with aria-pressed', () => {
    render(
      <IconButton label="Show muted" pressed>
        <Icon />
      </IconButton>,
    );
    expect(screen.getByRole('button', { name: 'Show muted' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
  });
});

describe('Button', () => {
  it('stays focusable when disabled with a reason, and does not fire', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const { container } = render(
      <Button disabledReason="Connect App Store first" onClick={onClick}>
        Post replies
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Post replies' });
    expect(button.getAttribute('aria-disabled')).toBe('true');
    await user.tab();
    expect(document.activeElement).toBe(button);
    expect(screen.getByRole('tooltip', { hidden: true }).textContent).toBe(
      'Connect App Store first',
    );
    await user.click(button);
    await user.keyboard('{Enter}');
    expect(onClick).not.toHaveBeenCalled();
    await noAxeViolations(container);
  });

  it('marks loading as busy', () => {
    render(<Button loading>Sync</Button>);
    expect(screen.getByRole('button', { name: 'Sync' }).getAttribute('aria-busy')).toBe('true');
  });
});

describe('placeTip', () => {
  const vp = { width: 800, height: 600 };
  const tip = { width: 120, height: 28 };
  it('keeps the requested placement when it fits', () => {
    expect(
      placeTip(
        { side: 'top', align: 'center' },
        { top: 300, bottom: 330, left: 380, right: 420 },
        tip,
        vp,
      ),
    ).toEqual({ side: 'top', align: 'center' });
  });
  it('flips to bottom at the top edge and shifts at the side edges', () => {
    expect(
      placeTip(
        { side: 'top', align: 'center' },
        { top: 10, bottom: 40, left: 2, right: 34 },
        tip,
        vp,
      ),
    ).toEqual({ side: 'bottom', align: 'start' });
    expect(
      placeTip(
        { side: 'bottom', align: 'center' },
        { top: 560, bottom: 590, left: 770, right: 798 },
        tip,
        vp,
      ),
    ).toEqual({ side: 'top', align: 'end' });
  });
});

describe('TextArea', () => {
  it('is labelled, takes multi-line text, and wires its error to the field', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { container } = render(
      <TextArea label="Prompt" required error="Too short" onChange={onChange} />,
    );
    const field = screen.getByRole('textbox', { name: /Prompt/ });
    await user.tab();
    expect(document.activeElement).toBe(field);
    await user.keyboard('one{Enter}two');
    expect((field as HTMLTextAreaElement).value).toBe('one\ntwo');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    const desc = field.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(desc)?.textContent).toBe('Too short');
    await noAxeViolations(container);
  });
});

describe('press feedback', () => {
  it('holds the pressed look long enough to show, even for an instant tap', () => {
    vi.useFakeTimers();
    const onPointerDown = vi.fn();
    const onClick = vi.fn();
    render(
      <Button onPointerDown={onPointerDown} onClick={onClick}>
        Save
      </Button>,
    );
    const b = screen.getByRole('button', { name: 'Save' });
    expect(b.classList.contains('press')).toBe(true);
    fireEvent.pointerDown(b, { button: 0 });
    fireEvent.pointerUp(b, { button: 0 });
    fireEvent.click(b);
    expect(b.hasAttribute('data-pressed')).toBe(true);
    expect(onPointerDown).toHaveBeenCalledOnce();
    expect(onClick).toHaveBeenCalledOnce();
    act(() => vi.advanceTimersByTime(100));
    expect(b.hasAttribute('data-pressed')).toBe(false);
    vi.useRealTimers();
  });

  it('does not press a disabled button or an icon button on a right click', () => {
    render(
      <>
        <Button disabledReason="Nothing to save">Save</Button>
        <IconButton label="Refresh">
          <Icon />
        </IconButton>
      </>,
    );
    const save = screen.getByRole('button', { name: 'Save' });
    fireEvent.pointerDown(save, { button: 0 });
    expect(save.hasAttribute('data-pressed')).toBe(false);
    const refresh = screen.getByRole('button', { name: 'Refresh' });
    fireEvent.pointerDown(refresh, { button: 2 });
    expect(refresh.hasAttribute('data-pressed')).toBe(false);
    fireEvent.pointerDown(refresh, { button: 0 });
    expect(refresh.hasAttribute('data-pressed')).toBe(true);
  });

  it('dips on Enter and Space from the keyboard, once per press', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Save</Button>);
    const b = screen.getByRole('button', { name: 'Save' });
    b.focus();
    await user.keyboard('{Enter>}');
    expect(b.hasAttribute('data-pressed')).toBe(true);
    await user.keyboard('{/Enter}');
    act(() => vi.advanceTimersByTime(100));
    expect(b.hasAttribute('data-pressed')).toBe(false);
    expect(onClick).toHaveBeenCalledOnce();
    await user.keyboard('{ >}');
    expect(b.hasAttribute('data-pressed')).toBe(true);
    await user.keyboard('{/ }');
    act(() => vi.advanceTimersByTime(100));
    expect(b.hasAttribute('data-pressed')).toBe(false);
    expect(onClick).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('lets go when focus leaves mid-press', () => {
    vi.useFakeTimers();
    render(<Button>Open</Button>);
    const b = screen.getByRole('button', { name: 'Open' });
    fireEvent.keyDown(b, { key: 'Enter' });
    fireEvent.blur(b);
    act(() => vi.advanceTimersByTime(100));
    expect(b.hasAttribute('data-pressed')).toBe(false);
    vi.useRealTimers();
  });
});
