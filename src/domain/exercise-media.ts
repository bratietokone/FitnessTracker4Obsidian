const extensions=new Set(['png','jpg','jpeg','webp','gif','avif','bmp','svg']);
export function imageExtension(name:string):string|undefined {
  const ext=name.split('.').pop()?.toLowerCase();
  return ext&&extensions.has(ext)?ext:undefined;
}
