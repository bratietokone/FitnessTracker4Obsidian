/** Reject unsafe vault-relative folder paths before writing files. */
export function isValidVaultFolder(path: string): boolean {
  if (!path || path !== path.trim() || path.startsWith('/') || path.includes('\\')) return false;
  if (path.includes('//') || path.includes(':') || /[\u0000-\u001f]/.test(path)) return false;
  const parts = path.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..')) return false;
  return parts[0].toLowerCase() !== '.obsidian';
}
