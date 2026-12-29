vi.useFakeTimers();

import { Telemetry } from './telemetry';

let t = new Telemetry();
let save = vi.fn();
beforeEach(() => {
  t = new Telemetry();
  save = vi.fn();
  t.useStorage({ save });
});

const requestEvent = {
  name: 'test',
  payload: { a: 1 },
};
const expectSaveValue = {
  name: 'test',
  payload: { a: 1 },
  timestamp: expect.any(Number),
};

test('telemetry record sync', async () => {
  save.mockResolvedValue(null);

  t.record(requestEvent);

  expect(save).toHaveBeenCalledWith(expectSaveValue);
});

test('telemetry record sync failed will retry 2 time every 5s', async () => {
  save.mockRejectedValue(null);

  t.record(requestEvent);
  expect(save).toHaveBeenCalledTimes(1);

  await waitAllMicroTasks();
  await vi.runOnlyPendingTimers();
  expect(save).toHaveBeenCalledTimes(2);

  await waitAllMicroTasks();
  await vi.runOnlyPendingTimers();
  expect(save).toHaveBeenCalledTimes(3);
});

async function waitAllMicroTasks() {
  await vi.runAllTicks();
  await Promise.resolve();
}

test('telemetry record async save ok', async () => {
  save.mockResolvedValue(null);

  expect(await t.recordAsync(requestEvent)).toBe(true);
  expect(save).toHaveBeenCalledWith(expectSaveValue);
});

test('telemetry record async nook', async () => {
  save.mockRejectedValue(null);

  expect(await t.recordAsync(requestEvent)).toBe(false);

  expect(save).toHaveBeenCalledWith(expectSaveValue);
});

test('telemetry prefixWith', async () => {
  save.mockResolvedValue(null);

  const prefixed = t.prefixWith('prefix');

  await prefixed.recordAsync(requestEvent);

  expect(save).toHaveBeenCalledWith({
    name: 'prefix:test',
    payload: { a: 1 },
    timestamp: expect.any(Number),
  });
});
