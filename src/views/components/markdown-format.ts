export type MarkdownAction='heading'|'bold'|'italic'|'bullet'|'number';
export interface MarkdownEdit {start:number;end:number;replacement:string;selectionStart:number;selectionEnd:number}

/** Markdown source edits are local. Never prefix/wrap an image embed or
 * pending marker: standalone images must remain valid for media exchange. */
export function formatMarkdown(text:string,start:number,end:number,action:MarkdownAction):MarkdownEdit|undefined{
  if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<start||end>text.length)return undefined;
  const lineStart=start===0?0:text.lastIndexOf('\n',start-1)+1;
  const lineLast=end>start&&text[end-1]==='\n'?end-1:end;
  const next=text.indexOf('\n',lineLast),lineEnd=next<0?text.length:next;
  const block=text.slice(lineStart,lineEnd);
  if(/!\[|fitness-pending-image:/.test(block))return undefined;
  if(action==='bold'||action==='italic'){
    const mark=action==='bold'?'**':'*',value=text.slice(start,end);
    // Do not surround a paragraph or multiple lines with inline syntax.
    if(value.includes('\n'))return undefined;
    if(value.startsWith(mark)&&value.endsWith(mark)&&value.length>2*mark.length){
      const replacement=value.slice(mark.length,-mark.length);
      return {start,end,replacement,selectionStart:start,selectionEnd:start+replacement.length};
    }
    if(start>=mark.length&&text.slice(start-mark.length,start)===mark&&text.slice(end,end+mark.length)===mark){
      return {start:start-mark.length,end:end+mark.length,replacement:value,selectionStart:start-mark.length,selectionEnd:end-mark.length};
    }
    const replacement=mark+value+mark;
    return {start,end,replacement,selectionStart:start+mark.length,selectionEnd:end+mark.length};
  }
  const lines=block.split('\n');
  const marker=action==='heading'?/^ {0,3}#{1,6} /:action==='bullet'?/^ {0,3}[-+*] /:/^ {0,3}\d+\. /;
  const nonempty=lines.filter(line=>line.trim());
  const remove=nonempty.length>0&&nonempty.every(line=>marker.test(line));
  let index=0;
  const replacement=lines.map(line=>{
    if(!line.trim()&&lines.length>1)return line;
    if(remove)return line.replace(marker,'');
    if(marker.test(line))return line;
    return (action==='heading'?'## ':action==='bullet'?'- ':String(++index)+'. ')+line;
  }).join('\n');
  const selectionStart=start===end?lineStart+Math.max(0,Math.min(replacement.length,start-lineStart+replacement.length-block.length)):lineStart;
  return {start:lineStart,end:lineEnd,replacement,selectionStart,selectionEnd:start===end?selectionStart:lineStart+replacement.length};
}
