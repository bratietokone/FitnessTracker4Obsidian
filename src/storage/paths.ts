/** Portable, literal vault-relative paths. Never normalize untrusted input into a valid path. */
function safeSegment(part: string): boolean {
  return part.length > 0 && part !== '.' && part !== '..' && part === part.trim() &&
    !part.endsWith('.') && !/[\\:<>|?*"]/.test(part) &&
    !Array.from(part).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127);
}
function safePath(value: unknown): value is string {
  return typeof value === 'string' && value.split('/').every(safeSegment);
}
function comparable(path: string): string {
  return path.normalize('NFC').toLowerCase();
}
function contains(parent: string, child: string): boolean {
  return child === parent || child.startsWith(parent+'/');
}

/** Refuse hidden folders and the actual configuration directory, including its ancestors. */
export function isValidVaultFolder(path: unknown, configDir: string): path is string {
  if (!safePath(path) || !safePath(configDir)) return false;
  if (path.split('/').some(part => part.startsWith('.'))) return false;
  const folder = comparable(path), config = comparable(configDir);
  return !contains(config,folder) && !contains(folder,config);
}

/** Require a literal Markdown file within the currently configured folder. */
export function isVaultFileInFolder(path: unknown, folder: unknown, configDir: string): boolean {
  if (!isValidVaultFolder(folder,configDir) || !safePath(path) || !path.startsWith(folder+'/')) return false;
  const split = path.lastIndexOf('/');
  const name = path.slice(split+1);
  return !name.startsWith('.') && /\.md$/i.test(name) &&
    isValidVaultFolder(path.slice(0,split),configDir);
}

export function exerciseFilename(id: string): string {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(id)) throw new Error('Invalid exercise identifier');
  return id.toLowerCase()+'.md';
}
