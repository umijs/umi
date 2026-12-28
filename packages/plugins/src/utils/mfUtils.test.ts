import {
  isRuntimeEntryVariable,
  serializeEntriesObject,
  toRemotesCodeString,
} from './mfUtils';

test('toRemote with aliasName', () => {
  expect(
    toRemotesCodeString([
      {
        entry: 'http://test.com/entry.js',
        aliasName: 'myRemote',
        name: '_long_remote_name',
      },
    ]),
  ).toMatchInlineSnapshot(`
    "myRemote: {
      aliasName: "myRemote",
      remoteName: "_long_remote_name",
      entry: "http://test.com/entry.js"
    }"
  `);
});

test('toRemote with aliasName and runtimeEntryPath', () => {
  expect(
    toRemotesCodeString([
      {
        entry: 'http://test.com/entry.js',
        aliasName: 'myRemote',
        name: '_long_remote_name',
        runtimeEntryPath: {},
      },
    ]),
  ).toMatchInlineSnapshot(`
    "myRemote: {
      aliasName: "myRemote",
      remoteName: "_long_remote_name",
      entry: window["mf__long_remote_nameEntryPath"]
    }"
  `);
});

test('toRemote without aliasName', () => {
  expect(
    toRemotesCodeString([
      {
        entry: 'http://test.com/entry.js',
        name: '_long_remote_name',
      },
    ]),
  ).toMatchInlineSnapshot(`
    "_long_remote_name: {
      aliasName: "_long_remote_name",
      remoteName: "_long_remote_name",
      entry: "http://test.com/entry.js"
    }"
  `);
});

test('toRemote with entries', () => {
  expect(
    toRemotesCodeString([
      {
        entries: {
          DEV: 'http://dev.com/entry.js',
          PROD: 'http://prod.com/entry.js',
        },

        keyResolver: `(()=>'DEV')()`,
        name: 'mf',
      },
    ]),
  ).toMatchInlineSnapshot(`
    "mf: {
      aliasName: "mf",
      remoteName: "mf",
      entry: ({"DEV":"http://dev.com/entry.js","PROD":"http://prod.com/entry.js"})[(()=>'DEV')()]
    }"
  `);
});

test('toRemote with entries and runtimeEntryPath', () => {
  expect(
    toRemotesCodeString([
      {
        entries: {
          DEV: 'http://dev.com/entry.js',
          PROD: 'http://prod.com/entry.js',
        },

        keyResolver: `(()=>'DEV')()`,
        name: 'mf',
        runtimeEntryPath: {},
      },
    ]),
  ).toMatchInlineSnapshot(`
    "mf: {
      aliasName: "mf",
      remoteName: "mf",
      entry: window["mf_mfEntryPath"]
    }"
  `);
});

test('toRemote with multi remotes', () => {
  expect(
    toRemotesCodeString([
      {
        entry: 'http://entry1.js',
        aliasName: 'r1',
        name: 'mf1',
      },

      {
        entry: 'http://entry2.js',
        aliasName: 'r2',
        name: 'mf2',
      },
    ]),
  ).toMatchInlineSnapshot(`
    "r1: {
      aliasName: "r1",
      remoteName: "mf1",
      entry: "http://entry1.js"
    },
    r2: {
      aliasName: "r2",
      remoteName: "mf2",
      entry: "http://entry2.js"
    }"
  `);
});

test('toRemote with multi remotes and runtimeEntryPath', () => {
  expect(
    toRemotesCodeString([
      {
        entry: 'http://entry1.js',
        aliasName: 'r1',
        runtimeEntryPath: {},
        name: 'mf1',
      },

      {
        entry: 'http://entry2.js',
        aliasName: 'r2',
        name: 'mf2',
      },
    ]),
  ).toMatchInlineSnapshot(`
    "r1: {
      aliasName: "r1",
      remoteName: "mf1",
      entry: window["mf_mf1EntryPath"]
    },
    r2: {
      aliasName: "r2",
      remoteName: "mf2",
      entry: "http://entry2.js"
    }"
  `);
});

test('isRuntimeEntryVariable distinguishes runtime globals from URLs and file paths', () => {
  expect(isRuntimeEntryVariable('window.mfRemoteUrl')).toBe(true);
  expect(isRuntimeEntryVariable('window["mfRemoteUrl"]')).toBe(true);
  expect(isRuntimeEntryVariable('window.config?.mfRemoteUrl')).toBe(true);
  expect(isRuntimeEntryVariable('globalThis.mfRemoteUrl')).toBe(true);
  expect(isRuntimeEntryVariable('self.mfRemoteUrl')).toBe(true);

  expect(isRuntimeEntryVariable('https://production.com/remote.js')).toBe(
    false,
  );
  expect(isRuntimeEntryVariable('//cdn.example.com/remote.js')).toBe(false);
  expect(isRuntimeEntryVariable('/remote.js')).toBe(false);
  expect(isRuntimeEntryVariable('./remote.js')).toBe(false);
  expect(isRuntimeEntryVariable('remote.js')).toBe(false);
  expect(isRuntimeEntryVariable('window.js')).toBe(false);
});

test('toRemote with runtime variable in entry', () => {
  expect(
    toRemotesCodeString([
      {
        entry: 'window.mfRemoteUrl',
        aliasName: 'myRemote',
        name: 'remoteCounter',
      },
    ]),
  ).toMatchInlineSnapshot(`
    "myRemote: {
      aliasName: "myRemote",
      remoteName: "remoteCounter",
      entry: window.mfRemoteUrl
    }"
  `);
});

test('toRemote with runtime variable in entries', () => {
  expect(
    toRemotesCodeString([
      {
        entries: {
          DEV: 'window.mfRemoteUrl',
          PROD: 'https://production.com/remote.js',
        },
        keyResolver: `(() => 'DEV')()`,
        name: 'remoteCounter',
      },
    ]),
  ).toMatchInlineSnapshot(`
    "remoteCounter: {
      aliasName: "remoteCounter",
      remoteName: "remoteCounter",
      entry: ({get "DEV"(){return window.mfRemoteUrl},"PROD":"https://production.com/remote.js"})[(() => 'DEV')()]
    }"
  `);
});

test('serializeEntriesObject evaluates runtime variables lazily at access time', () => {
  const code = serializeEntriesObject({
    DEV: 'window.devConfig.mfRemoteUrl',
    PROD: 'https://production.com/remote.js',
  });
  const evaluate = new Function('window', `return ${code};`);

  // Accessing PROD should not throw even if window.devConfig is undefined
  const prodEntries = evaluate({});
  expect(prodEntries.PROD).toBe('https://production.com/remote.js');

  // Accessing DEV resolves the current runtime value from window
  const devEntries = evaluate({
    devConfig: { mfRemoteUrl: 'http://localhost:8001/remote.js' },
  });
  expect(devEntries.DEV).toBe('http://localhost:8001/remote.js');
});
