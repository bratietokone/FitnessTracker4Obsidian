import { App, TFile, TFolder, normalizePath } from 'obsidian';
import { isValidVaultFolder } from '../storage/paths';
import { loadProgramMarkdown, loadResultMarkdown, programToMarkdown, resultToMarkdown } from './markdown';
import { identifier, localDateKey, slug, type TrainingProgram, type SessionResult } from './types';
import { validateProgram } from './validation';

export class FitnessRepository {
  constructor(private app: App, private dirs: () => { programsFolder: string; resultsFolder: string; exercisesFolder: string }) {}
  async ensureFolder(path: string): Promise<void> {
    if (!isValidVaultFolder(path)) throw new Error('Unsafe directory: ' + path);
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
    const dir = this.dirs().programsFolder;
    if (!isValidVaultFolder(dir)) throw new Error('Unsafe program folder');
    const files = this.app.vault.getMarkdownFiles().filter(f => f.path.startsWith(dir + '/') && !f.path.startsWith(dir + '/_history/'));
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
    const dir = this.dirs().programsFolder;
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
      await this.app.vault.modify(previousFile,data);
      return previousFile;
    }
    const path = normalizePath(dir + '/' + slug(program.id) + '.md');
    if (this.app.vault.getAbstractFileByPath(path)) throw new Error('Program file already exists: '+path);
    return this.app.vault.create(path,data);
  }
  async readResults(): Promise<{ result: SessionResult; file: TFile }[]> {
    const dir = this.dirs().resultsFolder;
    if (!isValidVaultFolder(dir)) throw new Error('Unsafe results directory');
    const found: { result: SessionResult; file: TFile }[] = [];
    for (const file of this.app.vault.getMarkdownFiles().filter(f => f.path.startsWith(dir + '/'))) {
      try { found.push({ result: loadResultMarkdown(await this.app.vault.read(file)), file }); }
      catch { /* Other content remains untouched. */ }
    }
    return found.sort((a,b) => b.result.occurredAt.localeCompare(a.result.occurredAt));
  }
  async saveResult(result: SessionResult, previousFile?: TFile): Promise<TFile> {
    const dir = this.dirs().resultsFolder;
    await this.ensureFolder(dir);
    if (previousFile) {
      const existing = loadResultMarkdown(await this.app.vault.read(previousFile));
      if (existing.id !== result.id) throw new Error('Session ID mismatch');
      await this.app.vault.modify(previousFile,resultToMarkdown(result));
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
