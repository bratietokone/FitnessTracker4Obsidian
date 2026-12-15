import { App, TFile, TFolder, normalizePath } from 'obsidian';
import { exerciseFilename, isValidVaultFolder, isVaultFileInFolder } from '../storage/paths';
import { loadProgramMarkdown, loadResultMarkdown, programToMarkdown, resultToMarkdown, updateResultMarkdown } from './markdown';
import { identifier, localDateKey, slug, type TrainingProgram, type SessionResult } from './types';
import { validateProgram, validateResult } from './validation';
import { exerciseKey, newExerciseMarkdown, readExerciseMarkdown, type ExerciseCard } from './exercise';
import { updateExerciseMarkdown } from './exercise-update';
import { exercisePrograms } from './exercise-library';
import { imageExtension } from './exercise-media';
import { reportToMarkdown, type AiReportDraft, type ReportTask } from './ai-report';

type StorageFolders = { programsFolder: string; resultsFolder: string; exercisesFolder: string; reportsFolder: string };
type FolderKey = keyof StorageFolders;
export interface ExerciseDeletionStatus {programs:number;history:number;measurements:number}

function assertUniqueEntries<T>(entries: T[], idOf: (entry:T)=>string, pathOf: (entry:T)=>string, kind:string): void {
  const seen=new Map<string,string>();
  for (const entry of entries) {
    const id=idOf(entry), path=pathOf(entry), previous=seen.get(id);
    if(previous!==undefined)throw new Error('Duplicate '+kind+' ID '+id+': '+previous+' / '+path);
    seen.set(id,path);
  }
}

export class FitnessRepository {
  constructor(private app: App, private dirs: () => StorageFolders) {}
  getFolder(key: FolderKey): string {
    const path = this.dirs()[key];
    if (!isValidVaultFolder(path,this.app.vault.configDir)) throw new Error('Invalid storage folder: '+key);
    return path;
  }
  storageReady(): boolean {
    const dirs=this.dirs();
    return [dirs.programsFolder,dirs.resultsFolder,dirs.exercisesFolder].every(path=>isValidVaultFolder(path,this.app.vault.configDir));
  }
  private isManagedFile(path: string, folder: string, key: FolderKey): boolean {
    return isVaultFileInFolder(path,folder,this.app.vault.configDir) &&
      (key !== 'programsFolder' || !path.slice(folder.length+1).toLowerCase().startsWith('_history/'));
  }
  assertFileInFolder(file: TFile, key: FolderKey): void {
    const folder=this.getFolder(key);
    if (!this.isManagedFile(file.path,folder,key) || this.app.vault.getAbstractFileByPath(file.path)!==file)
      throw new Error('File is no longer in the configured storage folder');
  }
  exercisePath(id: string): string {
    return this.getFolder('exercisesFolder')+'/'+exerciseFilename(id);
  }
  /** Discover cards by stable metadata, even after a rename within the configured folder. */
  async readExercises():Promise<{exercise:ExerciseCard;file:TFile}[]> {
    const dir=this.getFolder('exercisesFolder');
    const entries:{exercise:ExerciseCard;file:TFile}[]=[];
    for(const file of this.app.vault.getMarkdownFiles().filter(f=>this.isManagedFile(f.path,dir,'exercisesFolder'))){
      this.assertFileInFolder(file,'exercisesFolder');
      try {
        const exercise=readExerciseMarkdown(await this.app.vault.read(file));
        if(exercise)entries.push({exercise,file});
      } catch(error) {
        throw new Error('Cannot read exercise '+file.path+': '+String(error));
      }
    }
    assertUniqueEntries(entries,entry=>exerciseKey(entry.exercise.id),entry=>entry.file.path,'exercise');
    return entries;
  }
  async findExercise(id:string):Promise<{exercise:ExerciseCard;file:TFile}|undefined> {
    const key=exerciseKey(id);
    return (await this.readExercises()).find(entry=>exerciseKey(entry.exercise.id)===key);
  }
  async createExercise(exercise:ExerciseCard):Promise<TFile> {
    const dir=this.getFolder('exercisesFolder');
    const path=this.exercisePath(exercise.id);
    const data=newExerciseMarkdown(exercise);
    if(await this.findExercise(exercise.id))throw new Error('Exercise ID already exists: '+exercise.id);
    await this.ensureFolder(dir);
    if(this.exercisePath(exercise.id)!==path)throw new Error('Exercise storage folder changed');
    this.assertAvailablePath(path);
    return this.app.vault.create(path,data);
  }
  async updateExercise(card:ExerciseCard,file:TFile,expectedMarkdown:string):Promise<TFile> {
    this.assertFileInFolder(file,'exercisesFolder');
    const entry=await this.findExercise(card.id);
    if(!entry||entry.file!==file||entry.exercise.id!==card.id)throw new Error('Exercise ID mismatch');
    await this.app.vault.process(file,latest=>{
      this.assertFileInFolder(file,'exercisesFolder');
      if(latest!==expectedMarkdown)throw new Error('Exercise changed since it was opened; reopen and review before saving');
      return updateExerciseMarkdown(latest,card);
    });
    return file;
  }
  async addExerciseImage(name:string,data:ArrayBuffer,expectedFolder:string):Promise<TFile> {
    const ext=imageExtension(name);
    if(!ext)throw new Error('Unsupported image type');
    if(!data.byteLength)throw new Error('Empty image');
    if(this.getFolder('exercisesFolder')!==expectedFolder)throw new Error('Exercise storage folder changed');
    const folder=expectedFolder+'/attachments';
    await this.ensureFolder(folder);
    if(this.getFolder('exercisesFolder')!==expectedFolder)throw new Error('Exercise storage folder changed');
    const path=folder+'/'+identifier('image')+'.'+ext;
    this.assertAvailablePath(path);
    return this.app.vault.createBinary(path,data);
  }
  async exerciseDeletionStatus(id:string):Promise<ExerciseDeletionStatus> {
    const key=exerciseKey(id);
    const [programs,results]=await Promise.all([this.readPrograms(true),this.readResults(true)]);
    return {
      programs:exercisePrograms(programs.map(e=>e.program)).get(key)?.length??0,
      history:results.filter(({result})=>result.planSnapshot.blocks.some(block=>block.exercises.some(ex=>exerciseKey(ex.exerciseId||ex.id)===key))).length,
      measurements:results.filter(({result})=>result.measured?.some(ex=>exerciseKey(ex.exerciseId)===key)).length
    };
  }
  async deleteExercise(id:string,file:TFile,expectedMarkdown:string,allowHistory=false):Promise<void> {
    this.assertFileInFolder(file,'exercisesFolder');
    const entry=await this.findExercise(id);
    if(!entry||entry.file!==file||entry.exercise.id!==id)throw new Error('Exercise ID mismatch');
    const status=await this.exerciseDeletionStatus(id);
    if(status.programs||status.measurements)throw new Error('Exercise is still used by programs or measurements');
    if(status.history&&!allowHistory)throw new Error('Historical exercise reference requires confirmation');
    if(await this.app.vault.read(file)!==expectedMarkdown)throw new Error('Exercise changed since it was opened; reopen before deleting');
    this.assertFileInFolder(file,'exercisesFolder');
    await this.app.fileManager.trashFile(file);
  }
  async ensureFolder(path: string): Promise<void> {
    if (!isValidVaultFolder(path,this.app.vault.configDir)) throw new Error('Unsafe storage directory');
    const parts = path.split('/');
    let current = '';
    for (const segment of parts) {
      current = current ? current+'/'+segment : segment;
      const existing = this.app.vault.getAbstractFileByPath(current);
      if (!existing) await this.app.vault.createFolder(current);
      else if (!(existing instanceof TFolder)) throw new Error('Path collides with a file: '+current);
    }
  }
  private assertAvailablePath(path: string): void {
    const key=path.normalize('NFC').toLowerCase();
    const collision=this.app.vault.getAllLoadedFiles().find(file=>file.path.normalize('NFC').toLowerCase()===key);
    if(collision || this.app.vault.getAbstractFileByPath(path))
      throw new Error('File path already exists: '+(collision?.path ?? path));
  }
  /** Validate only the optional report destination. An invalid report folder
   * does not disable existing training, program or library functionality. */
  getReportFolder():string {
    const folder=this.getFolder('reportsFolder');
    const key=folder.normalize('NFC').toLowerCase();
    for(const kind of ['programsFolder','resultsFolder','exercisesFolder'] as const){
      const other=this.getFolder(kind).normalize('NFC').toLowerCase();
      if(key===other||key.startsWith(other+'/')||other.startsWith(key+'/'))
        throw new Error('Report folder must be separate from other Fitness Tracker storage folders');
    }
    return folder;
  }
  async saveAiReport(report:AiReportDraft,task:ReportTask,expectedFolder:string):Promise<TFile>{
    const folder=this.getReportFolder();
    if(folder!==expectedFolder)throw new Error('Report storage folder changed; review again');
    const now=new Date();
    const id=identifier('report');
    const markdown=reportToMarkdown({...report,id,task,createdAt:now.toISOString()});
    const path=folder+'/'+localDateKey(now)+'-'+id+'.md';
    await this.ensureFolder(folder);
    if(this.getReportFolder()!==expectedFolder)throw new Error('Report storage folder changed; review again');
    this.assertAvailablePath(path);
    return this.app.vault.create(path,markdown);
  }
  /** Read-only checks for planned new files before a multi-file AI import. */
  preflightImportDestinations(exerciseIds:readonly string[],newProgramId?:string):void {
    const paths=exerciseIds.map(id=>this.exercisePath(id));
    if(newProgramId!==undefined)paths.push(this.getFolder('programsFolder')+'/'+slug(newProgramId)+'.md');
    const seen=new Set<string>();
    for(const path of paths){
      const key=path.normalize('NFC').toLowerCase();
      if(seen.has(key))throw new Error('Import destination collision: '+path);
      seen.add(key);
      this.assertAvailablePath(path);
      let parent='';
      for(const segment of path.split('/').slice(0,-1)){
        parent=parent?parent+'/'+segment:segment;
        const existing=this.app.vault.getAbstractFileByPath(parent);
        if(existing&&!(existing instanceof TFolder))throw new Error('Path collides with a file: '+parent);
      }
    }
  }
  async readPrograms(strict=false): Promise<{ program: TrainingProgram; file: TFile }[]> {
    const dir = this.getFolder('programsFolder');
    const files = this.app.vault.getMarkdownFiles().filter(f => this.isManagedFile(f.path,dir,'programsFolder'));
    const found: { program: TrainingProgram; file: TFile }[] = [];
    for (const file of files) {
      let markdown:string;
      try{markdown=await this.app.vault.read(file);}
      catch(error){if(strict)throw error;continue;}
      try { found.push({ program: loadProgramMarkdown(markdown), file }); }
      catch(error) {
        if(strict&&/(?:fitness-plan|fitness-program|program_exchange)/.test(markdown))throw new Error('Cannot verify program '+file.path+': '+String(error));
      }
    }
    assertUniqueEntries(found,entry=>entry.program.id,entry=>entry.file.path,'program');
    return found;
  }
  async saveProgram(program: TrainingProgram, previousFile?: TFile, expectedPrevious?: TrainingProgram, expectedMarkdown?:string): Promise<TFile> {
    const valid = validateProgram(program);
    if (!valid.ok) throw new Error(valid.errors.join('; '));
    const dir = this.getFolder('programsFolder');
    if (previousFile) this.assertFileInFolder(previousFile,'programsFolder');
    const programs=await this.readPrograms();
    const existing=programs.find(entry=>entry.program.id===program.id);
    if(existing && existing.file!==previousFile)throw new Error('Program ID already exists: '+program.id+' ('+existing.file.path+')');
    if(!previousFile && programs.some(entry=>slug(entry.program.id)===slug(program.id)))
      throw new Error('Program ID filename collision: '+program.id);
    await this.ensureFolder(dir);
    const data = programToMarkdown(program);
    if (previousFile) {
      this.assertFileInFolder(previousFile,'programsFolder');
      const before=await this.app.vault.read(previousFile);
      if(expectedMarkdown!==undefined&&before!==expectedMarkdown)throw new Error('Program Markdown changed since review; reopen and review before saving');
      const previous=loadProgramMarkdown(before);
      if(previous.id!==program.id)throw new Error('Program ID mismatch');
      if(expectedPrevious && JSON.stringify(previous)!==JSON.stringify(expectedPrevious))
        throw new Error('Program changed since it was opened; reopen and review before saving');
      if(program.version<=previous.version)throw new Error('New program version must increase');
      const history=dir+'/_history';
      await this.ensureFolder(history);
      const path=normalizePath(history+'/'+slug(previous.id)+'-v'+previous.version+'-'+identifier('backup')+'.md');
      this.assertAvailablePath(path);
      await this.app.vault.create(path,before);
      try {
        this.assertFileInFolder(previousFile,'programsFolder');
        await this.app.vault.process(previousFile,latest=>{
          this.assertFileInFolder(previousFile,'programsFolder');
          if(latest!==before)throw new Error('Program changed during archival; reopen and review before saving');
          return data;
        });
      } catch (error) {
        // Never restore blindly: a concurrent edit may be newer than the backup.
        // Keep the exact pre-update Markdown available even if the write failed.
        throw new Error('Program update failed; backup retained at '+path+': '+String(error));
      }
      return previousFile;
    }
    const path = normalizePath(dir + '/' + slug(program.id) + '.md');
    this.assertAvailablePath(path);
    return this.app.vault.create(path,data);
  }
  async deleteProgram(program: TrainingProgram,file: TFile): Promise<void> {
    this.assertFileInFolder(file,'programsFolder');
    const current=loadProgramMarkdown(await this.app.vault.read(file));
    if(current.id!==program.id) throw new Error('Program ID mismatch');
    this.assertFileInFolder(file,'programsFolder');
    await this.app.fileManager.trashFile(file);
  }
  async readResults(strict=false): Promise<{ result: SessionResult; file: TFile }[]> {
    const dir = this.getFolder('resultsFolder');
    const found: { result: SessionResult; file: TFile }[] = [];
    for (const file of this.app.vault.getMarkdownFiles().filter(f => this.isManagedFile(f.path,dir,'resultsFolder'))) {
      let markdown:string;
      try{markdown=await this.app.vault.read(file);}
      catch(error){if(strict)throw error;continue;}
      try { found.push({ result: loadResultMarkdown(markdown), file }); }
      catch(error){
        if(strict&&markdown.includes('fitness-result'))throw new Error('Cannot verify result '+file.path+': '+String(error));
      }
    }
    assertUniqueEntries(found,entry=>entry.result.id,entry=>entry.file.path,'session');
    return found.sort((a,b) => Date.parse(b.result.occurredAt)-Date.parse(a.result.occurredAt));
  }
  async saveResult(result: SessionResult, previousFile?: TFile): Promise<TFile> {
    const dir = this.getFolder('resultsFolder');
    if (previousFile) this.assertFileInFolder(previousFile,'resultsFolder');
    if (!previousFile && !validateResult(result)) throw new Error('Invalid workout result');
    const results=await this.readResults();
    const existing=results.find(entry=>entry.result.id===result.id);
    if(existing && existing.file!==previousFile)throw new Error('Session ID already exists: '+result.id+' ('+existing.file.path+')');
    await this.ensureFolder(dir);
    if (previousFile) {
      this.assertFileInFolder(previousFile,'resultsFolder');
      // Vault.process reads the latest contents and applies a single atomic text update.
      await this.app.vault.process(previousFile, markdown => updateResultMarkdown(markdown,result.id,result));
      return previousFile;
    }
    const date = localDateKey(new Date(result.occurredAt));
    const path = normalizePath(dir+'/'+date+'-'+slug(result.id)+'.md');
    this.assertAvailablePath(path);
    return this.app.vault.create(path,resultToMarkdown(result));
  }
  async createExampleProgram(): Promise<TFile> {
    const program: TrainingProgram = {format:'fitness-plan',schemaVersion:1,id:identifier('program'),version:1,
    title:'Starter program',description:'Editable demonstration program',days:[
      {id:'day-1',title:'Upper body',blocks:[
        {id:'main',title:'Main',required:true,exercises:[
          {id:'push-ups',name:'Push-ups',sets:2,reps:'4–8',exerciseId:'push-ups'},
          {id:'band-row',name:'Resistance band row',sets:2,reps:'10–15',exerciseId:'band-row'}]},
        {id:'optional',title:'Optional',required:false,exercises:[
          {id:'walk',name:'Treadmill walking',durationMinutes:15,details:'Comfortable pace'}]}
      ]},
      {id:'day-2',title:'Recovery',kind:'recovery',blocks:[]}
    ]};
    return this.saveProgram(program);
  }
}
