import { App, TFile, TFolder } from 'obsidian';
import { parseProgram, parseResult, renderResult, serializeProgram, updateResultMetadata } from '../codec';
import { createId, type Program, type SessionResult } from '../domain';
import { isValidVaultFolder } from './paths';
import type { TrackerSettings } from '../settings';

export class TrainingRepository {
  constructor(private readonly app: App, private readonly config: () => TrackerSettings) {}
  private async ensureFolder(path: string): Promise<void> {
    if(!isValidVaultFolder(path))throw new Error('Unsafe vault folder: '+path);
    const configDir=this.app.vault.configDir.toLowerCase();
    if(path.toLowerCase()===configDir||path.toLowerCase().startsWith(configDir+'/'))throw new Error('Cannot write inside Obsidian configuration folder');
    let partial='';
    for(const segment of path.split('/')){
      partial=partial ? partial+'/'+segment : segment;
      const item=this.app.vault.getAbstractFileByPath(partial);
      if(item && !(item instanceof TFolder))throw new Error('File conflicts with folder: '+partial);
      if(!item)await this.app.vault.createFolder(partial);
    }
  }
  private async createUnique(path: string, body: string): Promise<TFile> {
    const parent=path.slice(0,path.lastIndexOf('/'));
    await this.ensureFolder(parent);
    if(this.app.vault.getAbstractFileByPath(path))throw new Error('File already exists: '+path);
    return this.app.vault.create(path,body);
  }
  async listPrograms(): Promise<Program[]> {
    const prefix=this.config().programsFolder+'/';
    const files=this.app.vault.getMarkdownFiles().filter(f=>f.path.startsWith(prefix)&&f.name==='program.md');
    const all:Program[]=[];
    for(const file of files){
      try{ all.push(parseProgram(await this.app.vault.read(file))); }
      catch(error){console.warn('Fitness Tracker: skipping invalid program',file.path,error);}
    }
    return all.sort((a,b)=>a.name.localeCompare(b.name)||b.version-a.version);
  }
  async newestPrograms(): Promise<Program[]> {
    const map=new Map<string,Program>();
    for(const p of await this.listPrograms()){
      if(!map.has(p.program_id)||map.get(p.program_id)!.version<p.version)map.set(p.program_id,p);
    }
    return Array.from(map.values()).sort((a,b)=>a.name.localeCompare(b.name));
  }
  async getProgram(id: string,version?:number): Promise<Program|undefined> {
    return (await this.listPrograms()).filter(x=>x.program_id===id&&(!version||x.version===version)).sort((a,b)=>b.version-a.version)[0];
  }
  async storeProgram(program: Program): Promise<Program> {
    // Validation and serialization precede any disk mutation.
    const body=serializeProgram(program);
    const path=this.config().programsFolder+'/'+program.program_id+'/v-'+String(program.version).padStart(4,'0')+'/program.md';
    await this.createUnique(path,body);
    return program;
  }
  async listResults(): Promise<SessionResult[]> {
    const prefix=this.config().resultsFolder+'/';
    const all:SessionResult[]=[];
    for(const file of this.app.vault.getMarkdownFiles().filter(f=>f.path.startsWith(prefix))){
      try{all.push({...parseResult(await this.app.vault.read(file)),path:file.path});}
      catch(error){console.warn('Fitness Tracker: skipping invalid result',file.path,error);}
    }
    return all.sort((a,b)=>b.created_at.localeCompare(a.created_at));
  }
  async saveResult(result: SessionResult): Promise<SessionResult> {
    if(!/^\d{4}-\d{2}-\d{2}$/.test(result.date))throw new Error('Session date must use YYYY-MM-DD');
    const output=renderResult(result);
    if(result.path){
      const old=this.app.vault.getAbstractFileByPath(result.path);
      if(!(old instanceof TFile))throw new Error('Saved result file is missing');
      // Guard against editing or overwriting an unrelated file.
      await this.app.vault.process(old,(current)=>updateResultMetadata(current,result));
      return result;
    }
    const year=result.date.slice(0,4);
    const path=this.config().resultsFolder+'/'+year+'/'+result.date+'-'+(result.session_id||createId('session'))+'.md';
    await this.createUnique(path,output);
    return {...result,path};
  }
  async saveExerciseCard(id:string,name:string):Promise<TFile>{
    const path=this.config().exercisesFolder+'/'+id+'.md';
    if(this.app.vault.getAbstractFileByPath(path))throw new Error('Exercise card already exists');
    return this.createUnique(path,'---\nft_type: exercise\nexercise_id: '+id+'\nname: '+JSON.stringify(name)+'\n---\n\n# '+name+'\n\n## Technique\n\n## Common mistakes\n\n## Images\n\n');
  }
  findExerciseCard(id:string):TFile|undefined{
    const file=this.app.vault.getAbstractFileByPath(this.config().exercisesFolder+'/'+id+'.md');
    return file instanceof TFile?file:undefined;
  }
  async saveProfile(body:string):Promise<string>{
    const filePath=this.config().profileFile;
    const folder=filePath.slice(0,filePath.lastIndexOf('/'));
    await this.ensureFolder(folder);
    const file=this.app.vault.getAbstractFileByPath(filePath);
    if(file && !(file instanceof TFile))throw new Error('Profile path is a folder');
    if(file)await this.app.vault.process(file as TFile,()=>body);
    else await this.app.vault.create(filePath,body);
    return filePath;
  }
  async loadProfile():Promise<string|undefined>{
    const file=this.app.vault.getAbstractFileByPath(this.config().profileFile);
    return file instanceof TFile?this.app.vault.read(file):undefined;
  }
  async saveAiFile(path:string,body:string):Promise<void>{
    await this.createUnique(path,body);
  }
  async saveAiBinary(path:string,data:ArrayBuffer):Promise<void>{
    const parent=path.slice(0,path.lastIndexOf('/'));
    await this.ensureFolder(parent);
    if(this.app.vault.getAbstractFileByPath(path))throw new Error('Export path already exists');
    await this.app.vault.createBinary(path,data);
  }
}
