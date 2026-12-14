import type { TFile } from 'obsidian';
import { loadProgramMarkdown, programToAiExchange } from '../domain/markdown';
import type { AiContext, TrainingProgram } from '../domain/types';
import type { UiLocale } from '../locales';

export const MAX_IMPORT_BYTES = 1024 * 1024;
export type ImportedPreview = {
  program: TrainingProgram;
  existing?: { program: TrainingProgram; file: TFile };
  countExercises: number;
  changes: string[];
};
export function importAiPreview(source: string, existing: {program:TrainingProgram;file:TFile}[]): ImportedPreview {
  if(new TextEncoder().encode(source).length > MAX_IMPORT_BYTES) throw new Error('Imported Markdown exceeds 1 MiB');
  const program=loadProgramMarkdown(source);
  const matches=existing.filter(p=>p.program.id===program.id);
  if(matches.length>1)throw new Error('Duplicate program ID '+program.id+' in import targets');
  const current=matches[0];
  const countExercises=program.days.reduce((n,d)=>n+d.blocks.reduce((k,b)=>k+b.exercises.length,0),0);
  const changes:string[]=[];
  if(current){
    if(current.program.title!==program.title)changes.push('~ Program title: '+current.program.title+' → '+program.title);
    if((current.program.description??'')!==(program.description??''))changes.push('~ Program description');
    if(JSON.stringify(current.program.days.map(day=>day.id))!==JSON.stringify(program.days.map(day=>day.id)))
      changes.push('~ Workout order or membership');
    const old=new Map(current.program.days.map(day=>[day.id,day]));
    const next=new Map(program.days.map(day=>[day.id,day]));
    for(const day of program.days){
      const previous=old.get(day.id);
      if(!previous)changes.push('+ '+day.title+' ('+day.id+')');
      else if(JSON.stringify(previous)!==JSON.stringify(day))changes.push('~ '+day.title+' ('+day.id+')');
    }
    for(const day of current.program.days)if(!next.has(day.id))changes.push('- '+day.title+' ('+day.id+')');
    if(!changes.length)changes.push('No workout changes detected.');
  }else changes.push('New program: '+program.days.length+' workouts.');
  return {program,existing:current,countExercises,changes};
}

type Messages={
  title:string;instructions:string;warning:string;goal:string;answer:string;
  create:string;update:string;spec:string;profile:Record<keyof AiContext,string>;
  exampleProgram:string;exampleDay:string;exampleBlock:string;exampleExercise:string;
};
const MESSAGES:Record<UiLocale,Messages>={
en:{
  title:'Create a safe, practical training program',answer:'Write the answer in English.',
  instructions:'Discuss my goals, experience, equipment, schedule and preferences before proposing a plan. Ask for clarification when needed. Return one complete program.md using the approved example and format. Keep technical IDs and YAML keys in English. Do not fabricate measurements or medical diagnoses.',
  warning:'The program is a proposal and must be reviewed by the user. Do not add executable code or external tracking.',
  goal:'Optional user information',create:'Create a new training program after our consultation.',
  update:'Revise the attached program; preserve stable IDs for unchanged workouts and explain what changed.',
  spec:'Return one Markdown document with YAML frontmatter: ft_type: program_exchange, ft_schema: 1, program_id, version, name, schedule_mode: manual. The only fenced fitness-plan block contains YAML with workouts (workout_id, name, kind, blocks), blocks (id, name, required, exercises) and exercises (item_id, exercise_id, name, target). target.type is reps, duration, cardio or instruction. Reps use sets_min, sets_max, reps_min, reps_max. Cardio may use minutes_min, minutes_max, speed_kmh_min, speed_kmh_max and incline_deg_options (in DEGREES). Names and notes should be in English; identifiers and technical keys always remain ASCII English.',
  profile:{goal:'Goal',experience:'Experience',equipment:'Equipment',schedule:'Schedule',preferences:'Preferences and avoided exercises',health:'Voluntary health information'},
  exampleProgram:'Example program',exampleDay:'Day 1 · Upper body',exampleBlock:'Main',exampleExercise:'Push-ups'
},
ru:{
  title:'Составь безопасную и практичную программу тренировок',answer:'Отвечай на русском языке.',
  instructions:'Сначала обсуди со мной цели, опыт, оборудование, расписание и предпочтения. При необходимости задай уточняющие вопросы. Верни один готовый program.md в согласованном формате по приложенному примеру. Технические ID и ключи YAML оставь на английском. Не выдумывай замеры и медицинские диагнозы.',
  warning:'Программа — предложение, которое пользователь должен проверить. Не добавляй исполняемый код или внешнее отслеживание.',
  goal:'Необязательные сведения пользователя',create:'После консультации составь новую программу тренировок.',
  update:'Измени приложенную программу, сохраняя ID неизменённых упражнений и тренировок; перечисли отличия.',
  spec:'Верни один Markdown-документ с YAML frontmatter: ft_type: program_exchange, ft_schema: 1, program_id, version, name, schedule_mode: manual. Единственный блок fitness-plan содержит YAML: workouts (workout_id, name, kind, blocks), blocks (id, name, required, exercises), exercises (item_id, exercise_id, name, target). Допустимые target.type: reps, duration, cardio, instruction. Для повторений используются sets_min, sets_max, reps_min, reps_max; для кардио minutes_min, minutes_max, speed_kmh_min, speed_kmh_max и incline_deg_options — угол именно в ГРАДУСАХ. Названия и описания — на русском языке; технические ключи и ID — на английском ASCII.',
  profile:{goal:'Цель',experience:'Опыт',equipment:'Оборудование',schedule:'Расписание',preferences:'Предпочтения и нежелательные упражнения',health:'Добровольные сведения о здоровье'},
  exampleProgram:'Пример программы',exampleDay:'День 1 · Верх тела',exampleBlock:'Основной',exampleExercise:'Отжимания'
},
es:{
  title:'Crear un programa de entrenamiento seguro y práctico',answer:'Responde en español.',
  instructions:'Habla primero de objetivos, experiencia, equipamiento, horarios y preferencias. Haz preguntas si faltan detalles. Devuelve un solo archivo program.md según el ejemplo y el formato aprobado. Mantén los identificadores y las claves YAML en inglés. No inventes mediciones ni diagnósticos.',
  warning:'El programa es una propuesta que debe revisar el usuario. No incluyas código ejecutable ni seguimiento externo.',
  goal:'Información opcional del usuario',create:'Después de la consulta, crea un nuevo programa de entrenamiento.',
  update:'Actualiza el programa adjunto; conserva los identificadores estables y explica los cambios.',
  spec:'Devuelve un documento Markdown con YAML frontmatter: ft_type: program_exchange, ft_schema: 1, program_id, version, name, schedule_mode: manual. El único bloque fitness-plan contiene YAML con workouts (workout_id, name, kind, blocks), blocks (id, name, required, exercises) y exercises (item_id, exercise_id, name, target). target.type puede ser reps, duration, cardio o instruction. Para repeticiones: sets_min, sets_max, reps_min, reps_max. Para cardio: minutes_min, minutes_max, speed_kmh_min, speed_kmh_max, incline_deg_options (en GRADOS). Los títulos y notas deben estar en español; las claves e ID técnicos siguen en ASCII inglés.',
  profile:{goal:'Objetivo',experience:'Experiencia',equipment:'Equipamiento',schedule:'Horario',preferences:'Preferencias y ejercicios no deseados',health:'Información voluntaria de salud'},
  exampleProgram:'Programa de ejemplo',exampleDay:'Día 1 · Tren superior',exampleBlock:'Principal',exampleExercise:'Flexiones'
},
'zh-CN':{
  title:'创建安全实用的训练计划',answer:'请使用简体中文回答。',
  instructions:'请先讨论训练目标、经验、器材、日程和偏好，必要时先提问。请按照附件示例和约定格式返回一个完整的 program.md 文件。技术 ID 和 YAML 键名保持英文。不要编造测量数据或医学诊断。',
  warning:'训练计划仅为建议，必须由用户审核。不要加入可执行代码或外部跟踪。',
  goal:'用户可选信息',create:'请在咨询后制定新的训练计划。',
  update:'修改附件中的训练计划，保留未变训练项目的稳定 ID，并说明变化。',
  spec:'返回一个 Markdown 文档，YAML frontmatter 包含 ft_type: program_exchange、ft_schema: 1、program_id、version、name、schedule_mode: manual。唯一的 fitness-plan 代码块使用 YAML：workouts（workout_id、name、kind、blocks），blocks（id、name、required、exercises），exercises（item_id、exercise_id、name、target）。target.type 可为 reps、duration、cardio 或 instruction。重复次数使用 sets_min、sets_max、reps_min、reps_max；有氧可使用 minutes_min、minutes_max、speed_kmh_min、speed_kmh_max 和 incline_deg_options（单位是角度，不是百分比）。名称和备注使用简体中文，技术字段与 ID 保持英文 ASCII。',
  profile:{goal:'目标',experience:'经验',equipment:'器材',schedule:'日程',preferences:'偏好及不喜欢的动作',health:'自愿提供的健康信息'},
  exampleProgram:'示例训练计划',exampleDay:'第 1 天 · 上肢',exampleBlock:'主要部分',exampleExercise:'俯卧撑'
}};

function sectionForProfile(profile:AiContext,includeHealth:boolean,language:UiLocale):string {
  const msg=MESSAGES[language];
  const keys:(keyof AiContext)[]=['goal','experience','equipment','schedule','preferences',...(includeHealth?['health' as const]:[])];
  const values=keys.filter(key=>profile[key].trim());
  return '# '+msg.goal+'\n\n'+values.map(key=>'**'+msg.profile[key]+':** '+profile[key]).join('\n\n')+'\n';
}
/** A simple ZIP writer using the portable STORED method; no Node APIs or remote service. */
function createZip(files:{name:string;text:string}[]):Blob {
  const encoder=new TextEncoder();
  const output:number[]=[];const directory:number[]=[];
  const u16=(a:number[],n:number)=>a.push(n&255,(n>>8)&255);
  const u32=(a:number[],n:number)=>a.push(n&255,(n>>8)&255,(n>>16)&255,(n>>24)&255);
  const crc32=(bytes:Uint8Array)=>{let crc=0xffffffff;for(const byte of bytes){crc^=byte;for(let k=0;k<8;k++)crc=crc&1?(crc>>>1)^0xedb88320:crc>>>1;}return (crc^0xffffffff)>>>0;};
  for(const file of files) {
    const name=encoder.encode(file.name),data=encoder.encode(file.text),crc=crc32(data),offset=output.length;
    u32(output,0x04034b50);u16(output,20);u16(output,0);u16(output,0);
    u16(output,0);u16(output,0);u32(output,crc);u32(output,data.length);u32(output,data.length);
    u16(output,name.length);u16(output,0);
    for(const byte of name)output.push(byte);
    for(const byte of data)output.push(byte);
    u32(directory,0x02014b50);u16(directory,20);u16(directory,20);u16(directory,0);u16(directory,0);
    u16(directory,0);u16(directory,0);u32(directory,crc);u32(directory,data.length);u32(directory,data.length);
    u16(directory,name.length);u16(directory,0);u16(directory,0);u16(directory,0);u16(directory,0);
    u32(directory,0);u32(directory,offset);for(const byte of name)directory.push(byte);
  }
  const offset=output.length;
  output.push(...directory);
  u32(output,0x06054b50);u16(output,0);u16(output,0);u16(output,files.length);u16(output,files.length);
  u32(output,directory.length);u32(output,offset);u16(output,0);
  return new Blob([new Uint8Array(output)],{type:'application/zip'});
}
function downloadBlob(blob:Blob,name:string):void {
  const url=URL.createObjectURL(blob);
  const anchor=activeDocument.body.createEl('a');
  anchor.href=url;anchor.download=name;anchor.click();anchor.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}
/** Build the exact local export without performing a download or accessing the vault. */
export function buildAiPackage(language:UiLocale,mode:'create'|'update',customPrompt:string,
  includeProfile:boolean,includeHealth:boolean,profile:AiContext,program?:TrainingProgram):Blob {
  if(mode==='update'&&!program)throw new Error('An existing program is required for update export');
  const msg=MESSAGES[language];
  const prompt=['# '+msg.title,msg.answer,msg.instructions,mode==='update'?msg.update:msg.create,msg.warning,customPrompt.trim()]
    .filter(Boolean).join('\n\n')+'\n';
  const example:TrainingProgram={
    format:'fitness-plan',schemaVersion:1,id:'example-program',version:1,title:msg.exampleProgram,
    days:[{id:'day-1',title:msg.exampleDay,kind:'strength',blocks:[{
      id:'main',title:msg.exampleBlock,required:true,
      exercises:[{id:'push-ups',name:msg.exampleExercise,sets:2,reps:'4–8',exerciseId:'push-ups'}]
    }]}]
  };
  const files=[
    {name:'ai-request.md',text:prompt},
    {name:'format-spec.md',text:'# fitness-plan v1\n\n'+msg.spec+'\n'},
    {name:'example-program.md',text:programToAiExchange(example)}
  ];
  if(mode==='update'&&program)files.push({name:'current-program.md',text:programToAiExchange(program)});
  if(includeProfile)files.push({name:'ai-context.md',text:sectionForProfile(profile,includeHealth,language)});
  return createZip(files);
}
export async function exportAiPackage(language:UiLocale,mode:'create'|'update',customPrompt:string,
  includeProfile:boolean,includeHealth:boolean,profile:AiContext,program?:TrainingProgram):Promise<void> {
  downloadBlob(buildAiPackage(language,mode,customPrompt,includeProfile,includeHealth,profile,program),'fitness-ai-package-'+language+'.zip');
}
/** Export only non-health fields unless a distinct, explicit export is added. */
export function buildAiContext(language:UiLocale,profile:AiContext):Blob {
  return new Blob([sectionForProfile(profile,false,language)],{type:'text/markdown;charset=utf-8'});
}
export async function exportAiContext(language:UiLocale,profile:AiContext):Promise<void> {
  downloadBlob(buildAiContext(language,profile),'ai-context.md');
}
