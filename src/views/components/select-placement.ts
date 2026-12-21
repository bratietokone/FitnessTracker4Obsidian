export interface PopupRect {left:number;top:number;right:number;bottom:number}
export interface SelectPlacement {left:number;top:number;width:number;maxHeight:number}

const EDGE=8,GAP=4,MAX_HEIGHT=300,MIN_WIDTH=180;
export function selectPopupWidth(anchor:PopupRect,viewport:PopupRect):number {
  return Math.max(0,Math.min(Math.max(anchor.right-anchor.left,MIN_WIDTH),viewport.right-viewport.left-2*EDGE));
}

/** Keep the popup within the visible window, including small/mobile viewports. */
export function selectPopupPlacement(anchor:PopupRect,viewport:PopupRect,contentHeight:number):SelectPlacement {
  const width=selectPopupWidth(anchor,viewport);
  const desired=Math.max(0,Math.min(MAX_HEIGHT,contentHeight));
  const below=Math.max(0,viewport.bottom-EDGE-anchor.bottom-GAP);
  const above=Math.max(0,anchor.top-viewport.top-EDGE-GAP);
  const openAbove=below<desired&&above>below;
  const maxHeight=Math.min(desired,openAbove?above:below);
  return {
    left:Math.max(viewport.left+EDGE,Math.min(anchor.left,viewport.right-EDGE-width)),
    top:openAbove?anchor.top-GAP-maxHeight:anchor.bottom+GAP,
    width,maxHeight
  };
}
