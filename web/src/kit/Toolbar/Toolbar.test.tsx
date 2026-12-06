import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Toolbar } from './Toolbar';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Toolbar', () => {
  it('moves extra actions to a named menu when space is limited', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 60,
    } as DOMRect);
    const first = vi.fn();
    const extra = vi.fn();
    render(
      <Toolbar
        label="Actions"
        moreLabel="More"
        primaryActions={[{ id: 'first', label: 'First', onAction: first }]}
        additionalActions={[{ id: 'extra', label: 'Extra', onAction: extra }]}
      />,
    );
    expect(screen.getByRole('toolbar', { name: 'Actions' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'First' }));
    expect(first).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Extra' }));
    expect(extra).toHaveBeenCalledOnce();
  });

  it('announces dialog actions in the overflow menu', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 60,
    } as DOMRect);
    render(
      <Toolbar
        label="Actions"
        moreLabel="More"
        primaryActions={[{ id: 'first', label: 'First', onAction: vi.fn() }]}
        additionalActions={[
          { id: 'edit', label: 'Edit', opensDialog: true, onAction: vi.fn() },
          { id: 'save', label: 'Save', onAction: vi.fn() },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(await screen.findByRole('menuitem', { name: 'Edit' })).toHaveAttribute(
      'aria-haspopup',
      'dialog',
    );
    expect(screen.getByRole('menuitem', { name: 'Save' })).not.toHaveAttribute('aria-haspopup');
  });

  it('keeps additional actions visible in a wide vertical toolbar', () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    render(
      <Toolbar
        label="Actions"
        moreLabel="More"
        orientation="vertical"
        primaryActions={[]}
        additionalActions={[{ id: 'extra', label: 'Extra', onAction: vi.fn() }]}
      />,
    );
    expect(screen.getByRole('toolbar', { name: 'Actions' })).toHaveAttribute(
      'aria-orientation',
      'vertical',
    );
    expect(screen.getByRole('button', { name: 'Extra' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'More' })).not.toBeInTheDocument();
  });
});

it('moves focus between toolbar buttons with arrow keys', () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  render(
    <Toolbar
      label="Actions"
      moreLabel="More"
      primaryActions={[
        { id: 'one', label: 'One', onAction: vi.fn() },
        { id: 'two', label: 'Two', onAction: vi.fn() },
      ]}
      additionalActions={[]}
    />,
  );
  const first = screen.getByRole('button', { name: 'One' });
  const second = screen.getByRole('button', { name: 'Two' });
  first.focus();
  fireEvent.keyDown(first, { key: 'ArrowRight' });
  expect(second).toHaveFocus();
});

it('moves actions into and out of the menu when the container resizes', async () => {
  let resize = () => {};
  let width = 200;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resize = callback;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width: 60,
  } as DOMRect);
  render(
    <Toolbar
      label="Actions"
      moreLabel="More"
      primaryActions={[{ id: 'one', label: 'One', onAction: vi.fn() }]}
      additionalActions={[{ id: 'two', label: 'Two', onAction: vi.fn() }]}
    />,
  );
  expect(screen.getByRole('button', { name: 'Two' })).toBeVisible();
  screen.getByRole('button', { name: 'Two' }).focus();
  width = 100;
  await act(async () => {
    resize();
    await new Promise(requestAnimationFrame);
  });
  expect(screen.getByRole('button', { name: 'More' })).toHaveFocus();
  expect(screen.queryByRole('button', { name: 'Two' })).not.toBeInTheDocument();
  width = 200;
  await act(async () => {
    resize();
    await new Promise(requestAnimationFrame);
  });
  expect(screen.getByRole('button', { name: 'Two' })).toBeVisible();
});

it('keeps an open overflow menu mounted during expansion', async () => {
  let resize: (() => void) | undefined;
  let width = 100;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resize ??= callback;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width: 60,
  } as DOMRect);
  render(
    <Toolbar
      label="Actions"
      moreLabel="More"
      primaryActions={[{ id: 'one', label: 'One', onAction: vi.fn() }]}
      additionalActions={[{ id: 'two', label: 'Two', onAction: vi.fn() }]}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'More' }));
  const menu = await screen.findByRole('menu', { name: 'More' });
  width = 200;
  await act(async () => {
    resize?.();
    await new Promise(requestAnimationFrame);
  });
  expect(menu).toBeVisible();
  expect(menu.contains(document.activeElement)).toBe(true);
});
