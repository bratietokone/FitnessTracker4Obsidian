import { parseYaml, stringifyYaml } from 'obsidian';
import { exerciseFilename } from '../storage/paths';

/** A card is independent of the prescriptions that reference it. */
export interface ExerciseCard {
  id:string;
  title:string;
  aliases:string[];
  category?:string;
  primaryMuscles:string[];
  secondaryMuscles:string[];
  equipment:string[];
  image?:string;
  body:string;
}

/** Preserve the original identifier while using the legacy portable filename equivalence. */
export function exerciseKey(id:string):string {
  return exerciseFilename(id).slice(0,-3);
}

function optionalText(value:unknown,key:string):string|undefined {
  if(value===undefined||value===null||value==='')return undefined;
  if(typeof value!=='string')throw new Error('Invalid exercise property: '+key);
  return value.trim()||undefined;
}
function textList(value:unknown,key:string):string[] {
  if(value===undefined||value===null)return [];
  // Obsidian may store a single alias/property as a scalar in older notes.
  const values=typeof value==='string'?[value]:value;
  if(!Array.isArray(values)||values.some(v=>typeof v!=='string'))
    throw new Error('Invalid exercise list: '+key);
  return [...new Set((values as string[]).map(v=>v.trim()).filter(Boolean))];
}

/** No file-name inference. Unrelated Markdown does not become an exercise. */
export function readExerciseMarkdown(markdown:string):ExerciseCard|null {
  const match=/^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(markdown);
  if(!match){
    if(/^\uFEFF?---[ \t]*\r?\n/.test(markdown)&&/^type:\s*['"]?fitness-exercise['"]?\s*$/m.test(markdown))
      throw new Error('Unclosed exercise frontmatter');
    return null;
  }
  let raw:unknown;
  try { raw=parseYaml(match[1]); }
  catch(error) {
    if(/^type:\s*['"]?fitness-exercise['"]?\s*$/m.test(match[1]))throw error;
    return null;
  }
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
  const meta=raw as Record<string,unknown>;
  if(meta.type!=='fitness-exercise')return null;
  if(meta.schema_version!==undefined&&meta.schema_version!==1)throw new Error('Unsupported exercise schema');
  if(typeof meta.exercise_id!=='string')throw new Error('Missing exercise identifier');
  exerciseKey(meta.exercise_id);
  const title=optionalText(meta.title,'title');
  if(!title)throw new Error('Missing exercise title');
  return {
    id:meta.exercise_id,title,
    aliases:textList(meta.aliases,'aliases'),
    category:optionalText(meta.category,'category'),
    primaryMuscles:textList(meta.primary_muscles,'primary_muscles'),
    secondaryMuscles:textList(meta.secondary_muscles,'secondary_muscles'),
    equipment:textList(meta.equipment,'equipment'),
    image:meta.image===''?'':optionalText(meta.image,'image'),
    body:markdown.slice(match[0].length)
  };
}

/** For new cards only. Existing notes require a targeted preservation-aware edit. */
export function newExerciseMarkdown(card:ExerciseCard):string {
  exerciseKey(card.id);
  if(!card.title.trim())throw new Error('Missing exercise title');
  const data={
    type:'fitness-exercise',schema_version:1,exercise_id:card.id,title:card.title.trim(),
    ...(card.aliases.length?{aliases:card.aliases}:{}),
    ...(card.category?{category:card.category}:{}),
    ...(card.primaryMuscles.length?{primary_muscles:card.primaryMuscles}:{}),
    ...(card.secondaryMuscles.length?{secondary_muscles:card.secondaryMuscles}:{}),
    ...(card.equipment.length?{equipment:card.equipment}:{}),
    ...(card.image!==undefined?{image:card.image}:{})
  };
  const markdown='---\n'+stringifyYaml(data).trimEnd()+'\n---\n'+card.body;
  if(!readExerciseMarkdown(markdown))throw new Error('Invalid exercise card');
  return markdown;
}
