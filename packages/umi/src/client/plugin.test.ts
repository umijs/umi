import { ApplyPluginsType, PluginManager } from './plugin';

const delay = (ms: number) => new Promise((res) => setTimeout(res, ms));

test('PluginManager#applyPlugins in async=false mode', async () => {
  const pm = new PluginManager({
    validKeys: ['foo'],
  });

  const asyncCall = vi.fn();
  const syncCall = vi.fn();

  pm.register({
    apply: {
      foo: async () => {
        await delay(100);
        asyncCall();
      },
    },
    path: '/a',
  });
  pm.register({
    apply: {
      foo: syncCall,
    },
    path: '/a',
  });

  await pm.applyPlugins({
    key: 'foo',
    type: ApplyPluginsType.event,
    async: false,
  });

  expect(syncCall).toHaveBeenCalled();
  expect(asyncCall).not.toHaveBeenCalled();
});

test('PluginManager#applyPlugins in async=true mode', async () => {
  const pm = new PluginManager({
    validKeys: ['foo'],
  });

  const asyncCall = vi.fn();
  const syncCall = vi.fn();

  pm.register({
    apply: {
      foo: async () => {
        await delay(100);
        asyncCall();
      },
    },
    path: '/a',
  });
  pm.register({
    apply: {
      foo: syncCall,
    },
    path: '/a',
  });

  await pm.applyPlugins({
    key: 'foo',
    type: ApplyPluginsType.event,
    async: true,
  });

  expect(syncCall).toHaveBeenCalled();
  expect(asyncCall).toHaveBeenCalled();
});
