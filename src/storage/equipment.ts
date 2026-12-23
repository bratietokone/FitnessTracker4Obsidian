import { TFile, TFolder, type Vault } from 'obsidian';
import { emptyCustomCatalog, emptyInventory, emptyLocations, type EquipmentInventory } from '../domain/equipment/model';
import { validateEquipmentData, type EquipmentData } from '../domain/equipment/validation';
import { assertCompatibleCatalogChange } from '../domain/equipment/catalog-changes';
import { EQUIPMENT_DOCUMENTS, equipmentMarkdown, parseEquipmentMarkdown, updateEquipmentMarkdown, type EquipmentDocumentKey } from '../domain/equipment/markdown';
import { isValidVaultFolder } from './paths';

export const DEFAULT_EQUIPMENT_FOLDER='Fitness/equipment';
const documentKeys=['inventory','locations','customCatalog'] as const;
type NoteSnapshot={readonly path:string} & ({readonly file:TFile;readonly markdown:string}|{readonly file:null;readonly markdown:null});
export interface EquipmentSnapshot {
  readonly folder:string;
  readonly notes:Readonly<Record<EquipmentDocumentKey,NoteSnapshot>>;
  readonly data:EquipmentData;
}
export interface EquipmentMigrationOffer {
  readonly snapshot:EquipmentSnapshot;
  /** Exact source text, for the editor to show and the user to confirm. */
  readonly text:string;
}
const defaultData=():EquipmentData=>({inventory:emptyInventory(),locations:emptyLocations(),customCatalog:emptyCustomCatalog()});
function notePath(folder:string,key:EquipmentDocumentKey):string {
  return folder+'/'+EQUIPMENT_DOCUMENTS[key].filename;
}
function fromNotes(notes:Readonly<Record<EquipmentDocumentKey,NoteSnapshot>>):EquipmentData {
  const defaults=defaultData();
  const raw=Object.fromEntries(documentKeys.map(key=>[key,notes[key].markdown===null?defaults[key]:parseEquipmentMarkdown(notes[key].markdown,key)]));
  return validateEquipmentData(raw);
}
function sameNotes(a:EquipmentSnapshot,b:EquipmentSnapshot):boolean {
  return a.folder===b.folder&&documentKeys.every(key=>{
    const left=a.notes[key],right=b.notes[key];
    return left.path===right.path&&left.file===right.file&&left.markdown===right.markdown;
  });
}

/** Single-note compare-and-write operations, with all three documents validated as one dataset.
 * Populate referenced entities before references; unlink before deleting/redefining them.
 * Obsidian does not offer a multi-note transaction. No automatic multi-file cascade.
 */
export class EquipmentStore {
  private writing=false;
  constructor(private readonly vault:Vault,private readonly folderSetting:()=>string,
    private readonly legacyText:()=>Promise<string>) {}
  private folder():string {
    const folder=this.folderSetting();
    if(!isValidVaultFolder(folder,this.vault.configDir))throw new Error('Invalid equipment storage folder');
    return folder;
  }
  private entry(path:string) {
    const key=path.normalize('NFC').toLowerCase();
    const matches=this.vault.getAllLoadedFiles().filter(file=>file.path.normalize('NFC').toLowerCase()===key);
    const exact=this.vault.getAbstractFileByPath(path);
    if(matches.length>1||matches.some(file=>file.path!==path||file!==exact))
      throw new Error('Equipment storage path collision: '+path);
    return exact;
  }
  private checkParents(folder:string):void {
    let path='';
    for(const segment of folder.split('/')){
      path=path?path+'/'+segment:segment;
      const entry=this.entry(path);
      if(entry&&!(entry instanceof TFolder))throw new Error('Equipment folder collides with a file: '+path);
    }
  }
  private async readNote(folder:string,key:EquipmentDocumentKey):Promise<NoteSnapshot> {
    const path=notePath(folder,key),file=this.entry(path);
    if(!file)return {path,file:null,markdown:null};
    if(!(file instanceof TFile))throw new Error('Equipment path is not a file: '+path);
    const markdown=await this.vault.read(file);
    if(this.folder()!==folder||this.entry(path)!==file)throw new Error('Equipment storage changed; reopen');
    return {path,file,markdown};
  }
  private checkIdentity(snapshot:EquipmentSnapshot):void {
    if(this.folder()!==snapshot.folder)throw new Error('Equipment storage changed; reopen');
    this.checkParents(snapshot.folder);
    for(const key of documentKeys)if(this.entry(snapshot.notes[key].path)!==snapshot.notes[key].file)
      throw new Error('Equipment files changed; reopen');
  }
  async read():Promise<EquipmentSnapshot> {
    const folder=this.folder();this.checkParents(folder);
    const notes={inventory:await this.readNote(folder,'inventory'),locations:await this.readNote(folder,'locations'),
      customCatalog:await this.readNote(folder,'customCatalog')};
    const snapshot={folder,notes,data:fromNotes(notes)};
    this.checkIdentity(snapshot);
    return snapshot;
  }
  private async assertCurrent(snapshot:EquipmentSnapshot):Promise<EquipmentSnapshot> {
    this.checkIdentity(snapshot);
    const latest=await this.read();
    if(!sameNotes(snapshot,latest))throw new Error('Equipment data changed; reopen and review before saving');
    return latest;
  }
  private async ensureFolder(snapshot:EquipmentSnapshot):Promise<void> {
    let path='';
    for(const segment of snapshot.folder.split('/')){
      this.checkIdentity(snapshot);
      path=path?path+'/'+segment:segment;
      if(!this.entry(path))await this.vault.createFolder(path);
    }
    this.checkIdentity(snapshot);
  }
  private async exclusive<T>(write:()=>Promise<T>):Promise<T> {
    if(this.writing)throw new Error('Equipment save already in progress');
    this.writing=true;
    try{return await write();}finally{this.writing=false;}
  }
  private async write<K extends EquipmentDocumentKey>(snapshot:EquipmentSnapshot,key:K,value:EquipmentData[K],
    confirmedText?:string):Promise<TFile> {
    const latest=await this.assertCurrent(snapshot);
    const before=latest.data.inventory.legacyEquipmentMigrations??[];
    const candidate=validateEquipmentData({...latest.data,[key]:value});
    if(key==='customCatalog')assertCompatibleCatalogChange(latest.data.customCatalog,candidate.customCatalog);
    const after=candidate.inventory.legacyEquipmentMigrations??[];
    const expected=confirmedText===undefined?before:[...before,confirmedText];
    if(JSON.stringify(after)!==JSON.stringify(expected))throw new Error('Legacy equipment migration history must be preserved');
    // Capture data before any further await. A caller's mutable draft cannot alter the write.
    const note=latest.notes[key];
    const markdown=note.markdown===null?equipmentMarkdown(key,candidate[key]):updateEquipmentMarkdown(note.markdown,key,candidate[key]);
    if(note.file===null)await this.ensureFolder(snapshot);
    if(confirmedText!==undefined&&await this.legacyText()!==confirmedText)
      throw new Error('Legacy equipment text changed; review it again');
    await this.assertCurrent(snapshot);
    if(note.file!==null){
      const file=note.file;
      await this.vault.process(file,current=>{
        this.checkIdentity(snapshot);
        if(current!==note.markdown)throw new Error('Equipment note changed; reopen and review before saving');
        return markdown;
      });
      return file;
    }
    this.checkIdentity(snapshot);
    return this.vault.create(note.path,markdown);
  }
  /** Save one document only. Unchanged sibling documents are not created or rewritten. */
  async save<K extends EquipmentDocumentKey>(snapshot:EquipmentSnapshot,key:K,value:EquipmentData[K]):Promise<TFile> {
    return this.exclusive(()=>this.write(snapshot,key,value));
  }
  /** Does not read the profile during ordinary inventory access, or write on opening/cancel. */
  async migrationOffer(snapshot:EquipmentSnapshot):Promise<EquipmentMigrationOffer|null> {
    const latest=await this.assertCurrent(snapshot);
    const text=await this.legacyText();
    if(!text.trim()||(latest.data.inventory.legacyEquipmentMigrations??[]).includes(text))return null;
    return {snapshot,text};
  }
  /** Only the explicit confirmation path can record a migration. Source profile stays untouched.
   * The reviewed inventory is supplied by the editor; no free-text parsing or automatic items.
   */
  async confirmLegacyMigration(offer:EquipmentMigrationOffer,inventory:EquipmentInventory):Promise<TFile> {
    return this.exclusive(async()=>{
      const latest=await this.assertCurrent(offer.snapshot);
      const history=latest.data.inventory.legacyEquipmentMigrations??[];
      if(!offer.text.trim()||history.includes(offer.text)||await this.legacyText()!==offer.text)
        throw new Error('Legacy equipment text changed or already reviewed');
      if(JSON.stringify(inventory.legacyEquipmentMigrations??[])!==JSON.stringify(history))
        throw new Error('Legacy equipment migration history must be preserved');
      return this.write(offer.snapshot,'inventory',{...inventory,legacyEquipmentMigrations:[...history,offer.text]},offer.text);
    });
  }
}
