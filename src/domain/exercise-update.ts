import { parseDocument, isMap } from 'yaml';
import { readExerciseMarkdown, newExerciseMarkdown, type ExerciseCard } from './exercise';

/** Update only explicitly changed managed properties; leave the exact body alone unless edited. */
export function updateExerciseMarkdown(markdown:string,card:ExerciseCard):string {
  const previous=readExerciseMarkdown(markdown);
  if(!previous||previous.id!==card.id)throw new Error('Exercise ID mismatch');
  const normalized=readExerciseMarkdown(newExerciseMarkdown(card));
  if(!normalized)throw new Error('Invalid exercise card');
  const header=/^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(markdown);
  if(!header)throw new Error('Invalid exercise frontmatter');
  const doc=parseDocument(header[1],{uniqueKeys:true});
  if(doc.errors.length||doc.warnings.length||!isMap(doc.contents))throw new Error('Unsupported exercise YAML; edit the original note');
  const props=[
    ['title','title'],['aliases','aliases'],['category','category'],
    ['primary_muscles','primaryMuscles'],['secondary_muscles','secondaryMuscles'],
    ['equipment','equipment'],['image','image']
  ] as const;
  let changed=false;
  for(const [key,field] of props){
    const value=normalized[field];
    if(JSON.stringify(previous[field])===JSON.stringify(value))continue;
    changed=true;
    if(value===undefined||Array.isArray(value)&&value.length===0)doc.delete(key);
    else doc.set(key,value);
  }
  const newline=header[0].includes('\r\n')?'\r\n':'\n';
  const nextHeader=changed?(header[0].startsWith('\uFEFF')?'\uFEFF':'')+'---'+newline+doc.toString().trimEnd().replace(/\n/g,newline)+newline+'---'+newline:header[0];
  const body=card.body===previous.body?previous.body:card.body.replace(/\r?\n/g,newline);
  const next=nextHeader+(body&&!nextHeader.endsWith('\n')?newline:'')+body;
  const parsed=readExerciseMarkdown(next);
  if(!parsed||parsed.id!==card.id)throw new Error('Invalid updated exercise');
  for(const [,field] of props)if(JSON.stringify(parsed[field])!==JSON.stringify(normalized[field]))throw new Error('Exercise property did not round-trip: '+field);
  return next;
}
