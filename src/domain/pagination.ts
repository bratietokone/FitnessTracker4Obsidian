export const pageSizes=[25,50,100] as const;
export type PageSize=typeof pageSizes[number];
export function normalizePageSize(value:unknown):PageSize {
  return pageSizes.find(size=>size===value)??25;
}
export function paginate<T>(entries:readonly T[],requestedPage:number,size:PageSize) {
  const pages=Math.max(1,Math.ceil(entries.length/size));
  const page=Math.min(pages,Math.max(1,Number.isFinite(requestedPage)?Math.trunc(requestedPage):1));
  const offset=(page-1)*size;
  return {page,pages,from:entries.length?offset+1:0,to:Math.min(offset+size,entries.length),items:entries.slice(offset,offset+size)};
}
