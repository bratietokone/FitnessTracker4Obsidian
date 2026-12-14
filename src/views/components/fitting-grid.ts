/** Equal-width grid based on actual single-line content, not text estimates. */
export interface FittingItem {
  box:HTMLElement;
  slot:HTMLElement;
  intrinsic:HTMLElement;
}
export function observeFittingGrid(grid:HTMLElement,items:readonly FittingItem[],choices:readonly number[]):()=>void {
  const update=()=>{
    if(!grid.clientWidth||!items.length)return;
    const style=grid.ownerDocument.defaultView?.getComputedStyle(grid);
    const gap=parseFloat(style?.columnGap??'0')||0;
    const available=grid.clientWidth-(parseFloat(style?.paddingLeft??'0')||0)-(parseFloat(style?.paddingRight??'0')||0);
    const required=Math.ceil(Math.max(...items.map(({box,slot,intrinsic})=>
      box.getBoundingClientRect().width-slot.getBoundingClientRect().width+intrinsic.getBoundingClientRect().width)))+1;
    const columns=choices.find(count=>count*required+(count-1)*gap<=available)??1;
    if(grid.dataset.columns!==String(columns))grid.dataset.columns=String(columns);
  };
  update();
  const observer=new ResizeObserver(update);
  observer.observe(grid);
  for(const item of items)observer.observe(item.intrinsic);
  return ()=>observer.disconnect();
}
