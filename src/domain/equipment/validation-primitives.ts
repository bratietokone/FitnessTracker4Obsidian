/** Reject unknown content at the boundary, rather than normalizing it away on save. */
export type RecordValue = Record<string, unknown>;
export function fail(path: string, reason: string): never {
  throw new Error('Invalid equipment data ('+path+'): '+reason);
}
export function record(value: unknown, path: string): RecordValue {
  if (!value || typeof value!=='object'||Array.isArray(value))fail(path,'expected object');
  const prototype:unknown=Object.getPrototypeOf(value);
  if(prototype!==Object.prototype&&prototype!==null)fail(path,'expected plain object');
  return value as RecordValue;
}
export function keys(value: RecordValue, required: readonly string[], optional: readonly string[], path: string): void {
  if (required.some(key=>!Object.prototype.hasOwnProperty.call(value,key)) ||
      Object.keys(value).some(key=>![...required,...optional].includes(key))) fail(path,'missing or unknown property');
  // Explicit undefined is not JSON data; absent optional keys are fine.
  if (Object.values(value).some(v=>v===undefined)) fail(path,'undefined property');
}
export function array(value:unknown,path:string):unknown[] {
  if (!Array.isArray(value)) fail(path,'expected array');
  if(Object.keys(value).length!==value.length)fail(path,'invalid array');
  for(let i=0;i<value.length;i++)if(!Object.prototype.hasOwnProperty.call(value,i))fail(path,'invalid array');
  return value;
}
export function text(value:unknown,path:string,nonblank=true):string {
  if (typeof value!=='string'||(nonblank&&!value.trim())) fail(path,'expected text');
  return value;
}
export function id(value:unknown,path:string):string {
  if (typeof value!=='string'||! /^[a-z0-9][a-z0-9_-]{0,79}$/.test(value)||
      ['constructor','prototype'].includes(value)) fail(path,'invalid identifier');
  return value;
}
export function unique<T>(values:T[],path:string):T[] {
  if(new Set(values).size!==values.length)fail(path,'duplicate value');
  return values;
}
export function ids(value:unknown,path:string):string[] {
  return unique(array(value,path).map(v=>id(v,path)),path);
}
export function finite(value:unknown,path:string):number {
  if(typeof value!=='number'||!Number.isFinite(value))fail(path,'expected finite number');
  return value;
}
export function choice<T extends string>(value:unknown,options:readonly T[],path:string):T {
  const match=options.find(option=>option===value);
  if(match===undefined)fail(path,'invalid choice');
  return match;
}
export function references(values:readonly string[],allowed:ReadonlySet<string>,path:string):void {
  for(const value of values)if(!allowed.has(value))fail(path,'unknown reference '+value);
}
export function header(value:unknown,format:string,required:string[],optional:string[]=[]):RecordValue {
  const raw=record(value,format);
  keys(raw,['format','schemaVersion',...required],optional,format);
  if(raw.format!==format||raw.schemaVersion!==1)fail(format,'unsupported format or schema version');
  return raw;
}
/** DFS uses an explicit stack and avoids unbounded recursion on user documents. */
export function acyclic(graph:ReadonlyMap<string,readonly string[]>,path:string):void {
  const state=new Map<string,'visiting'|'done'>();
  for(const root of graph.keys()){
    if(state.has(root))continue;
    const stack=[{id:root,index:0}];state.set(root,'visiting');
    while(stack.length){
      const current=stack[stack.length-1],edges=graph.get(current.id)??[];
      if(current.index>=edges.length){state.set(current.id,'done');stack.pop();continue;}
      const next=edges[current.index++];
      if(state.get(next)==='visiting')fail(path,'cyclic references');
      if(!state.has(next)){state.set(next,'visiting');stack.push({id:next,index:0});}
    }
  }
}
