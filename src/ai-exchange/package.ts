import { stringify } from 'yaml';
import type { UiLocale } from '../locales';
import type { AiTask } from './response';
import type { PreparedContext } from './context';
import type { PackageFile } from './archive';
import { createZip } from './archive';
import { packageText } from './package-text';
import type { PreparedLibraryMedia } from './media-export';
import { ZIP_LIMITS } from './archive-reader';

const fence=String.fromCharCode(96).repeat(3);
function block(name:string,value:unknown):string {
  return fence+name+'\n'+stringify(value).trimEnd()+'\n'+fence+'\n';
}

/** The machine contract is shared; localized instructions surround it. */
function responseSpec(task:AiTask,language:UiLocale):string {
  const msg=packageText[language];
  const program=task==='create'||task==='update';
  const lines=[
    '# fitness_exchange v2',msg.spec,
    block('yaml',{ft_type:'fitness_exchange',ft_schema:2,task}),
    'Top-level blocks: '+(program?'fitness-plan (required), fitness-exercises (optional), fitness-report (optional)':task==='analyze'?'fitness-report (required)':'fitness-exercises (required, nonempty), fitness-report (optional)'),
    'Exactly one block of each included kind; no YAML aliases, duplicate keys, unknown fields or other fitness-* blocks. Maximum Markdown: 1 MiB.',
    ...(program?[
      'fitness-plan: program_id, version, name, description?, workouts[].',
      'workouts[]: workout_id, name, kind? (training/strength/cardio/mixed/other/recovery), workday? (boolean), notes?, blocks[].',
      'blocks[]: id, name, required (boolean), exercises[].',
      'exercises[]: item_id, exercise_id, name, sets?, reps? (string or positive integer), duration_minutes?, weight_kg?, details?, target?.',
      'target: type (reps/duration/cardio/instruction), sets_min?, sets_max?, reps_min?, reps_max?, minutes_min?, minutes_max?, speed_kmh_min?, speed_kmh_max?, incline_deg_options? (degrees), text?.',
      'Positive integer sets/reps ranges, ordered range endpoints, finite positive duration, nonnegative weight/speed, incline 0–90 degrees. Stable IDs: ASCII letters/digits/_/-, max 80 characters, distinct prescription IDs within each workout.'
    ]:[]),
    ...(task!=='analyze'?[
      'fitness-exercises: exercises[]. Entry: exercise_id, operation (create/default or update), title (required for create), aliases?, category?, primary_muscles?, secondary_muscles?, equipment?, description? (Markdown).',
      'Supply a complete create proposal for every referenced exercise not already present in the library. If no library was provided, supply cards for all unique references. Example IDs are illustrative; do not copy them as actual program IDs.' ,
      'Lists are arrays of strings. An update contains at least one explicitly changed field; omitted fields stay unchanged. No deletion or automatic merge. For text-only responses omit image fields and attachment references.'
    ]:[]),
    ...(task!=='analyze'?[
      'Optional ZIP response: root response.md (same v2 Markdown), and attachments/ with portable ASCII filenames. Only referenced JPEG, PNG, GIF or WebP images. In fitness-exercises use optional image: attachments/example.png for the main image, and standalone Markdown ![alt](attachments/example.png) lines in description for additional images. An image-only update is allowed. No remote URLs or vault paths for images, no extra or missing files. ZIP limit 100 MiB, total inflated 150 MiB, each image 10 MiB and 16 megapixels, at most 200 attachments. No APNG, AVIF or SVG/BMP. If you cannot deliver actual image files, return Markdown without archive image references.'
    ]:[]),
    'fitness-report: title, body (Markdown). Use this block for recommendations to retain. Prose outside reserved blocks is not imported.'
  ];
  return lines.join('\n\n')+'\n';
}
function exampleResponse(task:AiTask,language:UiLocale):string {
  const e=packageText[language].example;
  const lines=['---','ft_type: fitness_exchange','ft_schema: 2','task: '+task,'---',''];
  if(task==='create'||task==='update')lines.push(block('fitness-plan',{
    program_id:'example-program',version:task==='update'?2:1,name:e.program,workouts:[{
      workout_id:'day-1',name:e.day,kind:'strength',blocks:[{id:'main',name:e.block,required:true,exercises:[
        {item_id:'item-1',exercise_id:'push-ups',name:e.exercise,sets:2,reps:'4–8'}
      ]}]
    }]
  }));
  if(task!=='analyze')lines.push(block('fitness-exercises',{exercises:[{
    operation:'create',exercise_id:'push-ups',title:e.exercise,description:e.body
  }]}));
  lines.push(block('fitness-report',{title:e.report,body:e.body}));
  return lines.join('\n');
}
/** Assemble documents from actual prepared data, not from task assumptions. */
export function packageDocuments(language:UiLocale,task:AiTask,context:PreparedContext,prompt:string,media?:PreparedLibraryMedia):PackageFile[] {
  const msg=packageText[language];
  if(task==='update'&&!context.program)throw new Error('Update requires a selected program');
  if(media&&(!context.library||media.sourceLibrary!==context.library))throw new Error('Media export belongs to a different library snapshot');
  const data:PackageFile[]=[];
  if(context.profile){
    const lines=Object.entries(context.profile).filter(([,v])=>v.trim()).map(([key,v])=>'**'+msg.profileKeys[key as keyof typeof msg.profileKeys]+':** '+v);
    data.push({name:'ai-context.md',text:'# '+msg.profile+'\n\n'+lines.join('\n\n')+'\n'});
  }
  if(context.library)data.push({name:'exercise-library.md',text:'# '+msg.library+'\n\n'+block('yaml',media?.library??context.library)});
  if(context.program)data.push({name:'current-program.md',text:block('json',context.program)});
  if(context.history)data.push({name:'training-results.md',text:block('json',context.history)});
  const files:PackageFile[]=[
    {name:'format-spec.md',text:responseSpec(task,language)},
    {name:'example-response.md',text:exampleResponse(task,language)},
    ...data,
    ...(media?.attachments??[])
  ];
  const inventory=['ai-request.md',...files.map(file=>file.name)].map(name=>'- '+name).join('\n');
  const request=[
    '# '+msg.title,msg.tasks[task],msg.instructions,msg.constraints,
    context.library?msg.reuse:'',
    media?msg.mediaContext:'',
    context.program?msg.program:'',
    context.history?msg.history:'',
    '## '+msg.inventory+'\n\n'+inventory,prompt.trim()
  ].filter(Boolean).join('\n\n')+'\n';
  return [{name:'ai-request.md',text:request},...files];
}
export function buildContextPackage(language:UiLocale,task:AiTask,context:PreparedContext,prompt:string,media?:PreparedLibraryMedia):Blob {
  const files=packageDocuments(language,task,context,prompt,media);
  if(media){
    const encoder=new TextEncoder();
    const total=files.reduce((sum,file)=>sum+('text' in file?encoder.encode(file.text).length:file.bytes.length),0);
    if(total>ZIP_LIMITS.inflatedBytes)throw new Error('Media package exceeds total inflated size limit');
  }
  const zip=createZip(files);
  if(media&&zip.size>ZIP_LIMITS.archiveBytes)throw new Error('Media package exceeds ZIP size limit');
  return zip;
}
