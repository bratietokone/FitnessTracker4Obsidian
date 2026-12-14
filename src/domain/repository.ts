import { App, TFile, TFolder, normalizePath } from 'obsidian';
import { exerciseFilename, isValidVaultFolder, isVaultFileInFolder } from '../storage/paths';
import { loadProgramMarkdown, loadResultMarkdown, programToMarkdown, resultToMarkdown, updateResultMarkdown } from './markdown';
import { identifier, localDateKey, slug, type TrainingProgram, type SessionResult } from './types';
import { validateProgram } from './validation';

type StorageFolders = { programsFolder: string; resultsFolder: string; exercisesFolder: string };
type FolderKey = keyof StorageFolders;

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
  async readPrograms(): Promise<{ program: TrainingProgram; file: TFile }[]> {
    const dir = this.getFolder('programsFolder');
    const files = this.app.vault.getMarkdownFiles().filter(f => this.isManagedFile(f.path,dir,'programsFolder'));
    const found: { program: TrainingProgram; file: TFile }[] = [];
    for (const file of files) {
      try { found.push({ program: loadProgramMarkdown(await this.app.vault.read(file)), file }); }
      catch { /* Ignore unrelated Markdown; invalid program is reported upon explicit import. */ }
    }
    return found;
  }
  async saveProgram(program: TrainingProgram, previousFile?: TFile): Promise<TFile> {
    const valid = validateProgram(program);
    if (!valid.ok) throw new Error(valid.errors.join('; '));
    const dir = this.getFolder('programsFolder');
    if (previousFile) this.assertFileInFolder(previousFile,'programsFolder');
    await this.ensureFolder(dir);
    const data = programToMarkdown(program);
    if (previousFile) {
      const before=await this.app.vault.read(previousFile);
      const previous=loadProgramMarkdown(before);
      if(previous.id!==program.id)throw new Error('Program ID mismatch');
      if(program.version<=previous.version)throw new Error('New program version must increase');
      const history=dir+'/_history';
      await this.ensureFolder(history);
      const path=normalizePath(history+'/'+slug(previous.id)+'-v'+previous.version+'-'+identifier('backup')+'.md');
      await this.app.vault.create(path,before);
      this.assertFileInFolder(previousFile,'programsFolder');
      await this.app.vault.modify(previousFile,data);
      return previousFile;
    }
    const path = normalizePath(dir + '/' + slug(program.id) + '.md');
    if (this.app.vault.getAbstractFileByPath(path)) throw new Error('Program file already exists: '+path);
    return this.app.vault.create(path,data);
  }
  async deleteProgram(program: TrainingProgram,file: TFile): Promise<void> {
    this.assertFileInFolder(file,'programsFolder');
    const current=loadProgramMarkdown(await this.app.vault.read(file));
    if(current.id!==program.id) throw new Error('Program ID mismatch');
    this.assertFileInFolder(file,'programsFolder');
    await this.app.fileManager.trashFile(file);
  }
  async readResults(): Promise<{ result: SessionResult; file: TFile }[]> {
    const dir = this.getFolder('resultsFolder');
    const found: { result: SessionResult; file: TFile }[] = [];
    for (const file of this.app.vault.getMarkdownFiles().filter(f => this.isManagedFile(f.path,dir,'resultsFolder'))) {
      try { found.push({ result: loadResultMarkdown(await this.app.vault.read(file)), file }); }
      catch { /* Other content remains untouched. */ }
    }
    return found.sort((a,b) => b.result.occurredAt.localeCompare(a.result.occurredAt));
  }
  async saveResult(result: SessionResult, previousFile?: TFile): Promise<TFile> {
    const dir = this.getFolder('resultsFolder');
    if (previousFile) this.assertFileInFolder(previousFile,'resultsFolder');
    await this.ensureFolder(dir);
    if (previousFile) {
      this.assertFileInFolder(previousFile,'resultsFolder');
      // Vault.process reads the latest contents and applies a single atomic text update.
      await this.app.vault.process(previousFile, markdown => updateResultMarkdown(markdown,result.id,result));
      return previousFile;
    }
    const date = localDateKey(new Date(result.occurredAt));
    const path = normalizePath(dir+'/'+date+'-'+slug(result.id)+'.md');
    if (this.app.vault.getAbstractFileByPath(path)) throw new Error('Session already exists');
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
