// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { announceNotificationChange, RECONNECT_MS, subscribeNotificationChanges } from './events';

class FakeSource {
  static CLOSED = 2;
  static all: FakeSource[] = [];
  readyState = 0;
  closed = false;
  private listeners = new Map<string, (() => void)[]>();
  constructor(readonly url: string) {
    FakeSource.all.push(this);
  }
  addEventListener(name: string, listener: () => void) {
    this.listeners.set(name, [...(this.listeners.get(name) ?? []), listener]);
  }
  emit(name: string) {
    this.listeners.get(name)?.forEach((listener) => listener());
  }
  close() {
    this.closed = true;
  }
}

beforeEach(() => {
  FakeSource.all = [];
  vi.stubGlobal('EventSource', FakeSource);
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('shares one connection and closes it after the last listener', () => {
  const first = vi.fn();
  const second = vi.fn();
  const stopFirst = subscribeNotificationChanges('ws 1', first);
  const stopSecond = subscribeNotificationChanges('ws 1', second);
  expect(FakeSource.all).toHaveLength(1);
  expect(FakeSource.all[0]!.url).toBe('/v1/workspaces/ws%201/events');

  FakeSource.all[0]!.emit('notification.created');
  FakeSource.all[0]!.emit('reset');
  announceNotificationChange('ws 1');
  expect(first).toHaveBeenCalledTimes(3);
  expect(second).toHaveBeenCalledTimes(3);

  stopFirst();
  expect(FakeSource.all[0]!.closed).toBe(false);
  stopSecond();
  expect(FakeSource.all[0]!.closed).toBe(true);
});

it('connects again after a refused stream and then reads the list again', () => {
  const listener = vi.fn();
  const stop = subscribeNotificationChanges('ws-2', listener);
  const first = FakeSource.all[0]!;
  first.readyState = FakeSource.CLOSED;
  first.emit('error');
  vi.advanceTimersByTime(RECONNECT_MS);
  expect(FakeSource.all).toHaveLength(2);
  FakeSource.all[1]!.emit('open');
  expect(listener).toHaveBeenCalledTimes(1);
  stop();
});
