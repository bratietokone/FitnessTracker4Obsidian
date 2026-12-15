/**
 * Intentionally inert Markdown subset for untrusted AI review.
 * Only fixed HTML element names and text nodes are emitted. Never call
 * MarkdownRenderer, assign HTML, resolve links or create resource elements.
 * Unsupported syntax remains text; the saved report preserves its source.
 */
function inline(parent:HTMLElement,text:string):void {
  const pattern=/(\x60[^\x60\n]{1,512}\x60|\*\*[^*\n]{1,512}\*\*|__[^_\n]{1,512}__|\*[^*\n]{1,512}\*|_[^_\n]{1,512}_)/g;
  let end=0;
  for(const match of text.matchAll(pattern)){
    const start=match.index??0;
    if(start>end)parent.appendText(text.slice(end,start));
    const token=match[0];
    const strong=token.startsWith('**')||token.startsWith('__');
    const trim=strong?2:1;
    parent.createEl(token.startsWith('\x60')?'code':strong?'strong':'em',{text:token.slice(trim,-trim)});
    end=start+token.length;
  }
  if(end<text.length)parent.appendText(text.slice(end));
}
function cells(line:string):string[] {
  return line.trim().replace(/^\|/,'').replace(/\|$/,'').split('|').map(cell=>cell.trim());
}
function tableSeparator(line:string|undefined,count:number):boolean {
  if(!line?.includes('|'))return false;
  const values=cells(line);
  return values.length===count&&values.every(cell=>/^:?-{3,}:?$/.test(cell));
}
function listItem(line:string):RegExpExecArray|null {
  return /^\s{0,3}([-+*]|\d{1,9}[.)])\s+(.+)$/.exec(line);
}
export function renderReportMarkdown(parent:HTMLElement,markdown:string):HTMLElement {
  const root=parent.createDiv({cls:'fitness-ai-report-markdown'});
  const lines=markdown.replace(/\r\n?/g,'\n').split('\n');
  let i=0;
  while(i<lines.length){
    const line=lines[i++];
    if(!line.trim())continue;
    const fence=/^\s{0,3}(\x60{3,}|~{3,})/.exec(line);
    if(fence){
      const code:string[]=[];
      const close=new RegExp('^\\s{0,3}'+fence[1][0]+'{'+fence[1].length+',}\\s*$');
      while(i<lines.length&&!close.test(lines[i]))code.push(lines[i++]);
      if(i<lines.length)i++;
      root.createEl('pre').createEl('code',{text:code.join('\n')});
      continue;
    }
    const heading=/^\s{0,3}(#{1,6})\s+(.+)$/.exec(line);
    if(heading){
      inline(root.createEl(heading[1].length<=2?'h4':heading[1].length<=4?'h5':'h6'),heading[2]);
      continue;
    }
    if(line.includes('|')){
      const header=cells(line);
      if(header.length>1&&tableSeparator(lines[i],header.length)){
        i++;
        const table=root.createDiv({cls:'fitness-ai-report-table'}).createEl('table');
        const head=table.createEl('thead').createEl('tr');
        for(const cell of header)inline(head.createEl('th'),cell);
        const body=table.createEl('tbody');
        while(i<lines.length&&lines[i].includes('|')&&cells(lines[i]).length===header.length){
          const row=body.createEl('tr');
          for(const cell of cells(lines[i++]))inline(row.createEl('td'),cell);
        }
        continue;
      }
    }
    const item=listItem(line);
    if(item){
      const ordered=/^\d/.test(item[1]);
      const list=root.createEl(ordered?'ol':'ul');
      if(ordered)list.setAttribute('start',String(parseInt(item[1],10)));
      inline(list.createEl('li'),item[2]);
      while(i<lines.length){
        const next=listItem(lines[i]);
        if(!next||/^\d/.test(next[1])!==ordered)break;
        inline(list.createEl('li'),next[2]);i++;
      }
      continue;
    }
    if(/^\s{0,3}>\s?/.test(line)){
      const quote=root.createEl('blockquote');
      inline(quote.createEl('p'),line.replace(/^\s{0,3}>\s?/,''));
      while(i<lines.length&&/^\s{0,3}>\s?/.test(lines[i]))
        inline(quote.createEl('p'),lines[i++].replace(/^\s{0,3}>\s?/,''));
      continue;
    }
    if(/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)){
      root.createEl('hr');continue;
    }
    const paragraph=root.createEl('p');
    inline(paragraph,line);
    while(i<lines.length&&lines[i].trim()&&!/^\s{0,3}(?:#{1,6}\s|>|[\x60~]{3})/.test(lines[i])&&!listItem(lines[i])&&
      !/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(lines[i])&&!(lines[i].includes('|')&&tableSeparator(lines[i+1],cells(lines[i]).length))){
      paragraph.appendText(' ');inline(paragraph,lines[i++]);
    }
  }
  return root;
}
