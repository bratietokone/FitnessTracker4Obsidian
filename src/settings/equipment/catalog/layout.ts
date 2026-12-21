/** Fit the inner form to the actual native settings viewport, not the much
 * larger application window. Extremely short windows retain outer scrolling. */
export function fitCatalogForm(root:HTMLElement):void {
  let viewport=root.parentElement;
  while(viewport&&!['auto','scroll'].includes(getComputedStyle(viewport).overflowY))viewport=viewport.parentElement;
  if(!viewport)return;
  const host=viewport;
  const fit=()=>{
    if(!root.isConnected){observer.disconnect();return;}
    if(!host.clientHeight||!root.getClientRects().length)return;
    let trailing=0;
    for(let node=root.parentElement;node;node=node.parentElement){
      const style=getComputedStyle(node);
      trailing+=(parseFloat(style.paddingBottom)||0);
      if(node===host)break;
      trailing+=(parseFloat(style.marginBottom)||0)+(parseFloat(style.borderBottomWidth)||0);
    }
    const offset=root.getBoundingClientRect().top-host.getBoundingClientRect().top-host.clientTop+host.scrollTop;
    const height=Math.max(180,Math.floor(host.clientHeight-offset-trailing-2));
    const value=height+'px';
    if(root.style.getPropertyValue('--fitness-catalog-form-height')!==value)root.style.setProperty('--fitness-catalog-form-height',value);
  };
  const observer=new ResizeObserver(fit);
  observer.observe(host);observer.observe(root);
  fit();
}
