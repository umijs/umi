export function keepPathLocal(path: string) {
  // A leading dot segment preserves the path when the browser resolves the URL.
  return path.startsWith('//') ? `/.${path}` : path;
}
