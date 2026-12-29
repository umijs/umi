import { Module } from 'node:module';
import { onTestFinished, vi } from 'vitest';

// vi.mock only handles imports. Keep lazy CommonJS loads lazy and cache each
// factory result for the current test, without modifying Node's require.cache.
export function mockRequire(factories: Record<string, () => unknown>) {
  const original = Module.prototype.require;
  const cache = new Map<string, unknown>();
  const spy = vi
    .spyOn(Module.prototype, 'require')
    .mockImplementation(function (this: Module, id) {
      if (!Object.prototype.hasOwnProperty.call(factories, id)) {
        return original.call(this, id);
      }
      if (!cache.has(id)) cache.set(id, factories[id]());
      return cache.get(id);
    });
  onTestFinished(() => spy.mockRestore());
  return spy;
}
