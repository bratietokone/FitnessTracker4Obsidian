import type { App, TFile } from 'obsidian';
import type { FitnessRepository } from '../domain/repository';
import { exerciseKey, readExerciseMarkdown, newExerciseMarkdown, type ExerciseCard } from '../domain/exercise';
import { updateExerciseMarkdown } from '../domain/exercise-update';
import { loadProgramMarkdown } from '../domain/markdown';
import type { TrainingProgram } from '../domain/types';
import type { AiResponse } from './response';
import { reviewResponse, planImport, type ImportReview, type ImportChoices } from './review';

type Repository=Pick<FitnessRepository,'getFolder'|'readExercises'|'readPrograms'|'assertFileInFolder'|'preflightImportDestinations'|'createExercise'|'updateExercise'|'saveProgram'|'getReportFolder'|'saveAiReport'>;
type Entry<T>={value:T;file:TFile;markdown:string};
interface Snapshot {
  exerciseFolder:string;
  programFolder?:string;
  exercises:Map<string,Entry<ExerciseCard>>;
  programs:Map<string,Entry<TrainingProgram>>;
}
export interface PreparedImport {review:ImportReview;readonly reportFolder?:string}
export interface CompletedImport {created:string[];updated:string[];program?:string;report?:string}
const sessions=new WeakMap<PreparedImport,{repo:Repository;snapshot:Snapshot;reportFolder?:string}>();
const busy=new WeakSet<Repository>();
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);

export class ImportApplyError extends Error {
  constructor(public readonly completed:CompletedImport,cause:unknown){
    super('Import stopped. Completed files: '+[...completed.created,...completed.updated,...(completed.program?[completed.program]:[]),...(completed.report?[completed.report]:[])].join(', ')+'; '+String(cause));
    this.name='ImportApplyError';
  }
}

async function snapshot(app:Pick<App,'vault'>,repo:Repository,response:AiResponse):Promise<Snapshot>{
  const exerciseFolder=repo.getFolder('exercisesFolder');
  const programFolder=response.program?repo.getFolder('programsFolder'):undefined;
  const exercises=new Map<string,Entry<ExerciseCard>>();
  const programs=new Map<string,Entry<TrainingProgram>>();
  if(response.program||response.exercises.length){
    for(const {exercise,file} of await repo.readExercises()){
      repo.assertFileInFolder(file,'exercisesFolder');
      const markdown=await app.vault.read(file);
      if(!equal(readExerciseMarkdown(markdown),exercise))throw new Error('Exercise changed during review: '+file.path);
      const key=exerciseKey(exercise.id);
      if(exercises.has(key))throw new Error('Duplicate exercise: '+exercise.id);
      exercises.set(key,{value:exercise,file,markdown});
    }
  }
  if(response.program){
    for(const {program,file} of await repo.readPrograms(true)){
      repo.assertFileInFolder(file,'programsFolder');
      const markdown=await app.vault.read(file);
      if(!equal(loadProgramMarkdown(markdown),program))throw new Error('Program changed during review: '+file.path);
      if(programs.has(program.id))throw new Error('Duplicate program: '+program.id);
      programs.set(program.id,{value:program,file,markdown});
    }
  }
  if(exerciseFolder!==repo.getFolder('exercisesFolder')||programFolder!==undefined&&programFolder!==repo.getFolder('programsFolder'))throw new Error('Storage folders changed during review');
  return {exerciseFolder,programFolder,exercises,programs};
}
function sameEntries<T>(before:Map<string,Entry<T>>,after:Map<string,Entry<T>>):boolean {
  return before.size===after.size&&[...before].every(([key,entry])=>{
    const current=after.get(key);
    return current!==undefined&&current.file===entry.file&&current.markdown===entry.markdown;
  });
}

/** Read-only review bound to the exact repository and original Markdown. */
export async function prepareImport(app:Pick<App,'vault'>,repo:Repository,response:AiResponse):Promise<PreparedImport>{
  // Optional report storage must not block reviewing other proposals.
  let reportFolder:string|undefined;
  if(response.report){
    try{reportFolder=repo.getReportFolder();}catch{ /* Unavailable until settings are corrected and a new review is prepared. */ }
  }
  const saved=await snapshot(app,repo,response);
  const review=reviewResponse(response,[...saved.exercises.values()].map(e=>e.value),[...saved.programs.values()].map(e=>e.value));
  const prepared:PreparedImport={review,reportFolder};
  sessions.set(prepared,{repo,snapshot:saved,reportFolder});
  return prepared;
}

/** One confirmation, one attempt. Re-review after failure. No blind rollback
 * across independent vault writes; report completed paths to the caller. */
export async function applyImport(app:Pick<App,'vault'>,repo:Repository,prepared:PreparedImport,choices:ImportChoices):Promise<CompletedImport>{
  const session=sessions.get(prepared);
  if(!session||session.repo!==repo)throw new Error('Import review is no longer valid');
  if(busy.has(repo))throw new Error('Another import is in progress');
  sessions.delete(prepared);
  busy.add(repo);
  const completed:CompletedImport={created:[],updated:[]};
  try{
    const plan=planImport(prepared.review,choices);
    const reportFolder=session.reportFolder;
    const assertReportFolder=()=>{
      if(!plan.report)return;
      if(reportFolder===undefined)throw new Error('Report storage was unavailable during review; check settings and review again');
      if(repo.getReportFolder()!==reportFolder)throw new Error('Report storage folder changed since review; review again');
    };
    assertReportFolder();
    const before=session.snapshot;
    const assertFolders=()=>{
      if(repo.getFolder('exercisesFolder')!==before.exerciseFolder||
         before.programFolder!==undefined&&repo.getFolder('programsFolder')!==before.programFolder)
        throw new Error('Storage folders changed since review; review again');
    };
    assertFolders();
    const current=await snapshot(app,repo,prepared.review.response);
    if(before.exerciseFolder!==current.exerciseFolder||before.programFolder!==current.programFolder||
       !sameEntries(before.exercises,current.exercises)||!sameEntries(before.programs,current.programs))
      throw new Error('Library, program or storage changed since review; review again');
    assertReportFolder();
    if(plan.creates.length||plan.program&&!plan.program.before)repo.preflightImportDestinations(plan.creates.map(card=>card.id),plan.program&&!plan.program.before?plan.program.value.id:undefined);
    // Validate all text transformations before the first write.
    for(const card of plan.creates)newExerciseMarkdown(card);
    for(const change of plan.updates){
      const entry=before.exercises.get(exerciseKey(change.before.id));
      if(!entry)throw new Error('Missing reviewed exercise: '+change.before.id);
      updateExerciseMarkdown(entry.markdown,change.after);
    }
    for(const card of plan.creates){
      assertFolders();
      const file=await repo.createExercise(card);completed.created.push(file.path);
    }
    for(const change of plan.updates){
      assertFolders();
      const entry=before.exercises.get(exerciseKey(change.before.id))!;
      const file=await repo.updateExercise(change.after,entry.file,entry.markdown);
      completed.updated.push(file.path);
    }
    if(plan.program){
      assertFolders();
      // Recheck resolved cards after writes, before attaching their references.
      const library=new Map((await repo.readExercises()).map(({exercise})=>[exerciseKey(exercise.id),exercise]));
      for(const day of plan.program.value.days)for(const block of day.blocks)for(const ex of block.exercises){
        const card=library.get(exerciseKey(ex.exerciseId||ex.id));
        if(!card||card.id!==ex.exerciseId||card.title!==ex.name)throw new Error('Exercise reference changed during import: '+ex.name);
      }
      const original=plan.program.before?before.programs.get(plan.program.before.id):undefined;
      if(plan.program.before&&!original)throw new Error('Missing reviewed program');
      assertFolders();
      const file=await repo.saveProgram(plan.program.value,original?.file,original?.value,original?.markdown);
      completed.program=file.path;
    }
    if(plan.report&&reportFolder!==undefined){
      assertReportFolder();
      const file=await repo.saveAiReport(plan.report,prepared.review.response.task,reportFolder);
      completed.report=file.path;
    }
    return completed;
  }catch(error){
    if(completed.created.length||completed.updated.length||completed.program||completed.report)throw new ImportApplyError(completed,error);
    throw error;
  }finally{busy.delete(repo);}
}
