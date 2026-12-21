/** The settings tree may be rendered before it is attached to the native
 * modal. Measure the live ancestors on resize, including nested viewports. */
export function fitCatalogForm(root:HTMLElement):void {
  const view=root.ownerDocument.defaultView;
  if(!view)return;
  let attached=false;
  const observed=new Set<HTMLElement>();
  const bounded=new Set<HTMLElement>();
  const measuredTail=new Map<HTMLElement,number>();
  const pixels=(value:string)=>parseFloat(value)||0;
  const fit=()=>{
    if(!root.isConnected){
      if(attached)observer.disconnect();
      return;
    }
    attached=true;
    if(!root.getClientRects().length)return;
    const hosts: {element:HTMLElement;offset:number;tail:number}[]=[];
    const formTop=root.getBoundingClientRect().top;
    let scroll=0,tail=0;
    for(let child=root,node=root.parentElement;node;child=node,node=node.parentElement){
      const style=view.getComputedStyle(node),childStyle=view.getComputedStyle(child);
      scroll+=node.scrollTop;
      tail+=pixels(childStyle.marginBottom)+pixels(style.paddingBottom);
      if(node.clientHeight>0&&['auto','scroll'].includes(style.overflowY)){
        // The current scroll height also captures trailing native spacers
        // and margins not owned by the plugin.
        const offset=formTop-node.getBoundingClientRect().top-node.clientTop+scroll;
        if(node.scrollHeight>node.clientHeight+1){
          bounded.add(node);
          const actualTail=node.scrollHeight-offset-root.getBoundingClientRect().height;
          measuredTail.set(node,Math.max(measuredTail.get(node)??0,actualTail));
        }
        hosts.push({element:node,offset,tail:Math.max(tail,measuredTail.get(node)??0)});
      }
      tail+=pixels(style.borderBottomWidth);
    }
    const current=new Set(hosts.map(host=>host.element));
    for(const node of observed)if(!current.has(node)){
      observer.unobserve(node);observed.delete(node);bounded.delete(node);measuredTail.delete(node);
    }
    for(const host of current)if(!observed.has(host)){
      observed.add(host);observer.observe(host);
    }
    if(!hosts.length)return;
    // Ignore inner auto-sized wrappers until they actually constrain content.
    // Always include the outer settings viewport, even while the form is short.
    const limit=hosts.reduce((height,host,index)=>bounded.has(host.element)||index===hosts.length-1
      ?Math.min(height,host.element.clientHeight-host.offset-host.tail)
      :height,Infinity);
    const value=Math.max(180,Math.floor(limit-6))+'px';
    if(root.style.getPropertyValue('--fitness-catalog-form-height')!==value)root.style.setProperty('--fitness-catalog-form-height',value);
  };
  const observer=new ResizeObserver(fit);
  observer.observe(root);fit();
}
