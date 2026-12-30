type SimpleRemote = {
  entry: string;
  name: string;
  aliasName?: string;
  runtimeEntryPath?: object;
};

type RemoteEntries = {
  name: string;
  entries: object;
  keyResolver: string;
  aliasName?: string;
  runtimeEntryPath?: object;
};

type Remote = SimpleRemote | RemoteEntries;

function isSimpleRemote(r: any): r is SimpleRemote {
  return r.entry;
}

function isRemoteEntries(r: any): r is RemoteEntries {
  return r.entries && r.keyResolver;
}

const RUNTIME_ENTRY_VAR_RE =
  /^(?:window|globalThis|self)(?:\??\.(?:[A-Za-z_$][\w$]*)|\??\[(?:[^[\]]+)\])+$/;

export function isRuntimeEntryVariable(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (/\.m?js(?:[?#].*)?$/i.test(trimmed)) return false;
  return RUNTIME_ENTRY_VAR_RE.test(trimmed);
}

export function serializeEntryValue(value: string): string {
  return isRuntimeEntryVariable(value) ? value.trim() : JSON.stringify(value);
}

export function serializeEntriesObject(entries: Record<string, any>): string {
  const pairs = Object.entries(entries).map(([key, value]) => {
    const serializedKey = JSON.stringify(key);
    if (isRuntimeEntryVariable(value)) {
      return `get ${serializedKey}(){return ${value.trim()}}`;
    }
    return `${serializedKey}:${JSON.stringify(value)}`;
  });
  return `{${pairs.join(',')}}`;
}

export function toRemotesCodeString(remotes: Remote[]): string {
  const res: string[] = [];

  for (const r of remotes) {
    const aliasName = r.aliasName || r.name;
    const remoteName = r.name;

    if (isSimpleRemote(r)) {
      res.push(`${aliasName}: {
  aliasName: "${aliasName}",
  remoteName: "${remoteName}",
  entry: ${
    r.runtimeEntryPath
      ? `window["mf_${r.name}EntryPath"]`
      : serializeEntryValue(r.entry)
  }
}`);
    }

    if (isRemoteEntries(r)) {
      res.push(`${aliasName}: {
  aliasName: "${aliasName}",
  remoteName: "${remoteName}",
  entry: ${
    r.runtimeEntryPath
      ? `window["mf_${r.name}EntryPath"]`
      : `(${serializeEntriesObject(r.entries as Record<string, any>)})[${
          r.keyResolver
        }]`
  }
}`);
    }
  }
  return res.join(',\n');
}
