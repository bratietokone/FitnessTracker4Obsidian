import type { TFile } from 'obsidian';
import { loadProgramMarkdown, programToAiExchange } from '../domain/markdown';
import type { AiContext, TrainingProgram } from '../domain/types';
import type { UiLocale } from '../locales';
export type ImportedPreview = { program: TrainingProgram; existing?: { program: TrainingProgram; file: TFile }; countExercises: number };
export function importAiPreview(source: string, existing: {program:TrainingProgram;file:TFile}[]): ImportedPreview {
  const program=loadProgramMarkdown(source);
  const countExercises=program.days.reduce((n,d)=>n+d.blocks.reduce((k,b)=>k+b.exercises.length,0),0);
  return {program,existing:existing.find(p=>p.program.id===program.id),countExercises};
}
const MESSAGES: Record<UiLocale,{title:string;instructions:string;warning:string;goal:string;answer:string}> = {
en:{title:'Create a safe and practical workout program',instructions:'Discuss the user goals and constraints first. Return exactly one Markdown file using the example fitness-plan YAML structure. Keep ASCII identifiers, format fitness-plan and schemaVersion 1. Ask for clarification if important information is missing. Do not invent measurements or medical advice.',warning:'The plugin validates the response before import. Do not execute code.',goal:'Optional user information',answer:'Answer in English'},
ru:{title:'Составь безопасную и реалистичную программу тренировок',instructions:'Сначала обсуди цели, оборудование, расписание и ограничения. Верни один Markdown-файл с YAML-блоком fitness-plan по примеру. Идентификаторы ASCII, format fitness-plan, schemaVersion 1. Уточни недостающие сведения. Не выдумывай замеры и не ставь диагнозов.',warning:'Плагин проверит структуру перед импортом. Не включай исполняемый код.',goal:'Необязательные сведения пользователя',answer:'Отвечай на русском языке'},
es:{title:'Crear un programa de entrenamiento seguro y realista',instructions:'Habla primero de objetivos, equipo, horario y limitaciones. Devuelve un solo archivo Markdown con el bloque YAML fitness-plan del ejemplo. Identificadores ASCII, format fitness-plan y schemaVersion 1. Pregunta si faltan datos importantes. No inventes mediciones ni diagnósticos.',warning:'El plugin validará el formato antes de importarlo. No incluyas código ejecutable.',goal:'Información opcional del usuario',answer:'Responde en español'},
'zh-CN':{title:'创建安全且合理的训练计划',instructions:'先讨论训练目标、器材、日程和限制。按示例的 fitness-plan YAML 代码块返回一个 Markdown 文件。使用 ASCII 标识符、format fitness-plan 和 schemaVersion 1。缺少重要信息时先提问。不要编造测量数据或医学诊断。',warning:'插件会在导入前验证结构。不要包含可执行代码。',goal:'可选用户信息',answer:'请用简体中文回答'}
};
function sectionForProfile(profile:AiContext,includeHealth:boolean,language:UiLocale):string {
  const entries=[['goal',profile.goal],['experience',profile.experience],['equipment',profile.equipment],
  ['schedule',profile.schedule],['preferences',profile.preferences],...(includeHealth?[['health',profile.health]]:[])];
  return '# '+MESSAGES[language].goal+'\n\n'+entries.filter(([,v])=>v.trim()).map(([key,value])=>'**'+key+':** '+value).join('\n\n');
}
/** ZIP STORED format without native, Node or external dependencies; UTF-8 filenames are ASCII. */
function createZip(files:{name:string;text:string}[]):Blob {
  const encoder=new TextEncoder();
  const output:number[]=[];const directory:number[]=[];
  const u16=(array:number[],n:number)=>array.push(n&255,(n>>8)&255);
  const u32=(array:number[],n:number)=>array.push(n&255,(n>>8)&255,(n>>16)&255,(n>>24)&255);
  const crc32=(bytes:Uint8Array)=>{let crc=0xffffffff;for(const byte of bytes){crc^=byte;for(let k=0;k<8;k++)crc=crc&1?(crc>>>1)^0xedb88320:crc>>>1;}return (crc^0xffffffff)>>>0;};
  for(const file of files) {
    const name=encoder.encode(file.name),data=encoder.encode(file.text),crc=crc32(data),offset=output.length;
    u32(output,0x04034b50);u16(output,20);u16(output,0);u16(output,0);
    u16(output,0);u16(output,0);u32(output,crc);u32(output,data.length);u32(output,data.length);
    u16(output,name.length);u16(output,0);output.push(...name,...data);
    u32(directory,0x02014b50);u16(directory,20);u16(directory,20);u16(directory,0);u16(directory,0);
    u16(directory,0);u16(directory,0);u32(directory,crc);u32(directory,data.length);u32(directory,data.length);
    u16(directory,name.length);u16(directory,0);u16(directory,0);u16(directory,0);u16(directory,0);
    u32(directory,0);u32(directory,offset);directory.push(...name);
  }
  const directoryOffset=output.length;
  output.push(...directory);
  u32(output,0x06054b50);u16(output,0);u16(output,0);u16(output,files.length);u16(output,files.length);
  u32(output,directory.length);u32(output,directoryOffset);u16(output,0);
  return new Blob([new Uint8Array(output)],{type:'application/zip'});
}
export async function exportAiPackage(language:UiLocale, mode:'create'|'update',customPrompt:string,
 includeProfile:boolean, includeHealth:boolean,profile:AiContext,program?:TrainingProgram):Promise<void> {
  const msg=MESSAGES[language];
  const prompt='# '+msg.title+'\n\n'+msg.answer+'\n\n'+msg.instructions+'\n\n'+
    (mode==='update'?'Update the attached program while preserving its stable IDs where possible. Describe what changed.':'Create a new training program.')+
    '\n\n'+msg.warning+'\n\n'+customPrompt.trim();
  const example:TrainingProgram={format:'fitness-plan',schemaVersion:1,id:'example-program',version:1,title:'Example program',
    days:[{id:'day-1',title:'Day 1',blocks:[{id:'main',title:'Main',required:true,
      exercises:[{id:'push-ups',name:'Push-ups',sets:2,reps:'4-8'}]}]}]};
  const files=[{name:'ai-request.md',text:prompt},{name:'format-spec.md',
    text:'# fitness-plan v1\n\nReturn one Markdown file in the approved AI Exchange YAML format with ft_type: program_exchange and a fitness-plan YAML fenced block. Required: format, schemaVersion, id, version, title, days. Each day has id, title, blocks. Each block has id, title, required, exercises. Each exercise has id, name and optional sets, reps, durationMinutes, details.\n\n'+msg.answer},
    {name:'example-program.md',text:programToAiExchange(example)}];
  if(mode==='update'&&program)files.push({name:'current-program.md',text:programToAiExchange(program)});
  if(includeProfile)files.push({name:'ai-context.md',text:sectionForProfile(profile,includeHealth,language)});
  const zip=createZip(files);
  const url=URL.createObjectURL(zip);
  const link=document.createElement('a');link.href=url;link.download='fitness-ai-package-'+language+'.zip';
  document.body.appendChild(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

/** Export only explicitly non-health profile fields as a standalone Markdown file. */
export async function exportAiContext(language:UiLocale,profile:AiContext):Promise<void>{
  const text=sectionForProfile(profile,false,language)+'\n';
  const url=URL.createObjectURL(new Blob([text],{type:'text/markdown;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='ai-context.md';
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
