import { decorativeIcon } from './controls';

/** Shared compact AI import/export totals, retaining locale-defined spacing. */
export function summaryMetric(parent:HTMLElement,icon:string,label:string,value?:string):void{
  const item=parent.createSpan({cls:'fitness-ai-summary-metric'});
  decorativeIcon(item,icon,'fitness-action-icon');
  const text=item.createSpan();
  if(value===undefined){text.setText(label);return;}
  // Keep locale-defined value placement and spaces, rather than assuming
  // every translation puts a number after a colon.
  const marker='{count}',index=label.indexOf(marker);
  if(index<0){text.createEl('strong',{text:value,cls:'fitness-ai-summary-value'});return;}
  text.appendText(label.slice(0,index));
  text.createEl('strong',{text:value,cls:'fitness-ai-summary-value'});
  text.appendText(label.slice(index+marker.length));
}
