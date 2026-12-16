import type { App, TFile } from 'obsidian';
import type { FitnessRepository } from '../domain/repository';
import { exerciseKey, readExerciseMarkdown, newExerciseMarkdown, type ExerciseCard } from '../domain/exercise';
import { updateExerciseMarkdown } from '../domain/exercise-update';
import { loadProgramMarkdown } from '../domain/markdown';
import type { TrainingProgram } from '../domain/types';
import type { AiResponse } from './response';
import { reviewResponse, planImport, type ImportReview, type ImportPlan } from './review';
import { summarizeImportPlan } from './review-presentation';
import { readMediaResponse } from './media-response';
import { reviewMediaResponse, planMediaImport, resolveMediaPlan, type MediaReview, type MediaChoices } from './media-plan';
import { storeSelectedMedia, MediaStorageError, type StoredMedia } from './media-storage';
import type { InspectedAttachment } from './validated-archive';
import type { MediaInfo } from './media-inspection';

type Repository=Pick<FitnessRepository,'getFolder'|'readExercises'|'readPrograms'|'assertFileInFolder'|'preflightImportDestinations'|'createExercise'|'updateExercise'|'saveProgram'|'getReportFolder'|'saveAiReport'>;
type MediaRepository=Repository & Pick<FitnessRepository,'exercisePath'|'addExerciseImage'>;
type Entry<T>={value:T;file:TFile;path:string;markdown:string};
interface Snapshot {
  exerciseFolder:string;
  programFolder?:string;
  exercises:Map<string,Entry<ExerciseCard>>;
  programs:Map<string,Entry<TrainingProgram>>;
}
export interface PreparedImport {review:ImportReview;readonly reportFolder?:string}
export interface PreparedMediaImport extends PreparedImport {
  readonly exerciseFolder:string;
  readonly images:readonly {name:string;info:MediaInfo;size:number}[];
  readonly mediaReferences:readonly {id:string;cardPath?:string;mainImage?:string;inlineImages:readonly {path:string;alt:string}[]}[];
}
/** Trusted application decoder, not supplied by an AI or by an archive.
 * Must verify bounded decoding before a media review may be created. */
export type MediaVerifier=(attachment:InspectedAttachment)=>Promise<void>;
export interface CompletedImport {
  created:string[];updated:string[];program?:string;report?:string;
  attachments?:string[];reusedAttachments?:string[];
}
interface ImportSession {
  repo:Repository;snapshot:Snapshot;reportFolder?:string;
  media?:{prepared:MediaReview;repo:MediaRepository};
}
const sessions=new WeakMap<PreparedImport,ImportSession>();
const busy=new WeakSet<Repository>();
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);

export class ImportApplyError extends Error {
  constructor(public readonly completed:CompletedImport,cause:unknown){
    super('Import stopped. Completed files: '+[...(completed.attachments??[]),...completed.created,...completed.updated,...(completed.program?[completed.program]:[]),...(completed.report?[completed.report]:[])].join(', ')+'; '+String(cause));
    this.name='ImportApplyError';
  }
}

async function snapshot(app:Pick<App,'vault'>,repo:Repository,response:Pick<AiResponse,'program'|'exercises'>):Promise<Snapshot>{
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
      exercises.set(key,{value:exercise,file,path:file.path,markdown});
    }
  }
  if(response.program){
    for(const {program,file} of await repo.readPrograms(true)){
      repo.assertFileInFolder(file,'programsFolder');
      const markdown=await app.vault.read(file);
      if(!equal(loadProgramMarkdown(markdown),program))throw new Error('Program changed during review: '+file.path);
      if(programs.has(program.id))throw new Error('Duplicate program: '+program.id);
      programs.set(program.id,{value:program,file,path:file.path,markdown});
    }
  }
  if(exerciseFolder!==repo.getFolder('exercisesFolder')||programFolder!==undefined&&programFolder!==repo.getFolder('programsFolder'))throw new Error('Storage folders changed during review');
  return {exerciseFolder,programFolder,exercises,programs};
}
function sameEntries<T>(before:Map<string,Entry<T>>,after:Map<string,Entry<T>>):boolean {
  return before.size===after.size&&[...before].every(([key,entry])=>{
    const current=after.get(key);
    return current!==undefined&&current.file===entry.file&&current.path===entry.path&&current.markdown===entry.markdown;
  });
}

function optionalReportFolder(repo:Repository,response:Pick<AiResponse,'report'>):string|undefined{
  if(response.report){
    try{return repo.getReportFolder();}catch{ /* Unavailable until settings are corrected and a new review is prepared. */ }
  }
  return undefined;
}

/** Read-only review bound to the exact repository and original Markdown. */
export async function prepareImport(app:Pick<App,'vault'>,repo:Repository,response:AiResponse):Promise<PreparedImport>{
  const reportFolder=optionalReportFolder(repo,response);
  const saved=await snapshot(app,repo,response);
  const review=reviewResponse(response,[...saved.exercises.values()].map(e=>e.value),[...saved.programs.values()].map(e=>e.value));
  const prepared:PreparedImport={review,reportFolder};
  sessions.set(prepared,{repo,snapshot:saved,reportFolder});
  return prepared;
}

function copyAttachment(attachment:InspectedAttachment):InspectedAttachment{
  return {name:attachment.name,bytes:new Uint8Array(attachment.bytes),info:{...attachment.info}};
}

/** Validate and decode every archive entry before opening a read-only review.
 * Keep the unresolved source/bytes private to the confirmation session.
 * The application must supply a real decoder before exposing this entry point. */
export async function prepareMediaImport(app:Pick<App,'vault'>,repo:MediaRepository,input:Uint8Array,verify:MediaVerifier):Promise<PreparedMediaImport>{
  if(typeof verify!=='function')throw new Error('Image decoder verification required');
  const source=readMediaResponse(input);
  for(const attachment of source.attachments.values())await verify(copyAttachment(attachment));
  const reportFolder=optionalReportFolder(repo,source.metadata);
  const saved=await snapshot(app,repo,{program:source.metadata.program,exercises:source.exercises.map(item=>item.proposal)});
  const media=reviewMediaResponse(source,[...saved.exercises.values()].map(e=>e.value),[...saved.programs.values()].map(e=>e.value));
  const prepared:PreparedMediaImport={
    review:structuredClone(media.review),reportFolder,exerciseFolder:saved.exerciseFolder,
    images:[...source.attachments.values()].map(a=>({name:a.name,info:{...a.info},size:a.bytes.length})),
    mediaReferences:source.exercises.map(({proposal,media:refs})=>({
      id:proposal.operation==='create'?proposal.card.id:proposal.id,
      cardPath:saved.exercises.get(exerciseKey(proposal.operation==='create'?proposal.card.id:proposal.id))?.path,mainImage:refs.mainImage,
      inlineImages:refs.inlineImages.map(ref=>({path:ref.path,alt:ref.alt}))
    }))
  };
  sessions.set(prepared,{repo,snapshot:saved,reportFolder,media:{prepared:media,repo}});
  return prepared;
}

/** Copy bytes for one preview; never expose or mutate the confirmed snapshot. */
export function reviewedAttachment(prepared:PreparedMediaImport,name:string):InspectedAttachment{
  const attachment=sessions.get(prepared)?.media?.prepared.source.attachments.get(name);
  if(!attachment)throw new Error('Image review is no longer valid');
  return copyAttachment(attachment);
}

/** Discarded UI reviews cannot be reused, even by detached controls. */
export function discardImport(prepared:PreparedImport):void{sessions.delete(prepared);}

export function previewMediaSelection(prepared:PreparedMediaImport,choices:MediaChoices):ReturnType<typeof summarizeImportPlan>&{images:number;bytes:number}{
  const session=sessions.get(prepared),media=session?.media;
  if(!session||!media)throw new Error('Image review is no longer valid');
  const plan=planMediaImport(media.prepared,choices),paths=new Map<string,string>(),cards=new Map<string,string>();
  let index=0,bytes=0;
  for(const [name,attachment] of plan.selected){
    paths.set(name,session.snapshot.exerciseFolder+'/attachments/image-preview-'+(++index)+'.'+attachment.info.format);
    bytes+=attachment.bytes.length;
  }
  for(const card of plan.textPlan.creates)cards.set(exerciseKey(card.id),media.repo.exercisePath(card.id));
  for(const change of plan.textPlan.updates){
    const key=exerciseKey(change.before.id),entry=session.snapshot.exercises.get(key);
    if(!entry)throw new Error('Missing reviewed exercise');
    cards.set(key,entry.path);
  }
  const resolved=resolveMediaPlan(plan,paths,cards,session.snapshot.exerciseFolder);
  return {...summarizeImportPlan(resolved),images:plan.selected.size,bytes};
}

function collectStoredMedia(completed:CompletedImport,stored:StoredMedia):void{
  if(stored.created.length)completed.attachments=[...stored.created];
  if(stored.reused.length)completed.reusedAttachments=[...stored.reused];
}

/** One confirmation, one attempt. Re-review after failure. No blind rollback
 * across independent vault writes; report completed paths to the caller. */
export async function applyImport(app:Pick<App,'vault'>,repo:Repository,prepared:PreparedImport,choices:MediaChoices):Promise<CompletedImport>{
  const session=sessions.get(prepared);
  if(!session||session.repo!==repo)throw new Error('Import review is no longer valid');
  if(busy.has(repo))throw new Error('Another import is in progress');
  sessions.delete(prepared);
  busy.add(repo);
  const completed:CompletedImport={created:[],updated:[]};
  try{
    if(!session.media&&choices.mainImages?.size)throw new Error('No media in this review');
    const mediaPlan=session.media?planMediaImport(session.media.prepared,choices):undefined;
    const review=session.media?.prepared.review??prepared.review;
    let plan=mediaPlan?.textPlan??planImport(review,choices);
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
    const assertSnapshot=async()=>{
      assertFolders();
      const current=await snapshot(app,repo,review.response);
      if(before.exerciseFolder!==current.exerciseFolder||before.programFolder!==current.programFolder||
         !sameEntries(before.exercises,current.exercises)||!sameEntries(before.programs,current.programs))
        throw new Error('Library, program or storage changed since review; review again');
      assertReportFolder();
    };
    const validatePlan=(candidate:ImportPlan)=>{
      if(candidate.creates.length||candidate.program&&!candidate.program.before)
        repo.preflightImportDestinations(candidate.creates.map(card=>card.id),candidate.program&&!candidate.program.before?candidate.program.value.id:undefined);
      for(const card of candidate.creates)newExerciseMarkdown(card);
      for(const change of candidate.updates){
        const entry=before.exercises.get(exerciseKey(change.before.id));
        if(!entry)throw new Error('Missing reviewed exercise: '+change.before.id);
        updateExerciseMarkdown(entry.markdown,change.after);
      }
    };
    await assertSnapshot();
    if(mediaPlan&&session.media){
      const mediaRepo=session.media.repo,cardPaths=new Map<string,string>();
      for(const card of mediaPlan.textPlan.creates)cardPaths.set(exerciseKey(card.id),mediaRepo.exercisePath(card.id));
      for(const change of mediaPlan.textPlan.updates){
        const key=exerciseKey(change.before.id),entry=before.exercises.get(key);
        if(!entry)throw new Error('Missing reviewed exercise: '+change.before.id);
        cardPaths.set(key,entry.path);
      }
      // Prove all selected text/link transformations and destinations before
      // any binary write. Placeholder paths never enter the vault.
      const provisional=new Map<string,string>();
      let index=0;
      for(const [name,attachment] of mediaPlan.selected)
        provisional.set(name,before.exerciseFolder+'/attachments/image-preview-'+(++index)+'.'+attachment.info.format);
      plan=resolveMediaPlan(mediaPlan,provisional,cardPaths,before.exerciseFolder);
      validatePlan(plan);
      if(mediaPlan.selected.size){
        assertFolders();assertReportFolder();
        let stored:StoredMedia;
        try{stored=await storeSelectedMedia(app,mediaRepo,before.exerciseFolder,mediaPlan.selected);}
        catch(error){if(error instanceof MediaStorageError)collectStoredMedia(completed,error.completed);throw error;}
        collectStoredMedia(completed,stored);
        // Binary writes may take time. Revalidate the original note snapshot
        // and actual destinations before committing any dependent note.
        await assertSnapshot();
        plan=resolveMediaPlan(mediaPlan,stored.paths,cardPaths,before.exerciseFolder);
        validatePlan(plan);
      }
    }else validatePlan(plan);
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
      const file=await repo.saveAiReport(plan.report,review.response.task,reportFolder);
      completed.report=file.path;
    }
    return completed;
  }catch(error){
    if(completed.attachments?.length||completed.created.length||completed.updated.length||completed.program||completed.report)throw new ImportApplyError(completed,error);
    throw error;
  }finally{busy.delete(repo);}
}
