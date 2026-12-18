import { TFile, TFolder, type Vault } from 'obsidian';
import { ageOn, profileFromLegacy, type FitnessProfile } from '../domain/profile';
import { profileToMarkdown, readProfileMarkdown, updateProfileMarkdown } from '../domain/profile-markdown';
import type { AiContext } from '../domain/types';
import { isValidVaultFolder } from './paths';

export const DEFAULT_PROFILE_FOLDER='Fitness/profile';

export type ProfileSnapshot = {
  path:string;
  profile:FitnessProfile;
} & ({file:TFile;markdown:string}|{file:null;markdown:null;legacyRevision:string});

/** Local, single-note storage. A read or cancelled edit must not mutate the vault. */
export class ProfileStore {
  constructor(private readonly vault:Vault,private readonly folder:()=>string,private readonly legacy:()=>AiContext) {}

  private path():string {
    const folder=this.folder();
    if(!isValidVaultFolder(folder,this.vault.configDir))throw new Error('Invalid profile storage folder');
    return folder+'/profile.md';
  }

  private entry(path:string) {
    const key=path.normalize('NFC').toLowerCase();
    const matches=this.vault.getAllLoadedFiles().filter(file=>file.path.normalize('NFC').toLowerCase()===key);
    const exact=this.vault.getAbstractFileByPath(path);
    if(matches.length>1||matches.some(file=>file.path!==path||file!==exact))throw new Error('Profile storage path collision');
    return exact;
  }

  async read():Promise<ProfileSnapshot> {
    const path=this.path();
    const file=this.entry(path);
    if(!file){
      const profile=profileFromLegacy(this.legacy());
      return {path,profile,file:null,markdown:null,legacyRevision:JSON.stringify(profile)};
    }
    if(!(file instanceof TFile))throw new Error('Profile path is not a file');
    const markdown=await this.vault.read(file);
    if(this.path()!==path||this.entry(path)!==file)throw new Error('Profile storage changed; reopen the profile');
    return {path,profile:readProfileMarkdown(markdown),file,markdown};
  }

  async save(snapshot:ProfileSnapshot,profile:FitnessProfile,today:string):Promise<TFile> {
    const path=this.path();
    if(snapshot.path!==path)throw new Error('Profile storage changed; reopen the profile');
    const data=profileToMarkdown(profile);
    ageOn(profile.birthDate,today);
    if(snapshot.file){
      const file=snapshot.file;
      if(this.entry(path)!==file)throw new Error('Profile file changed; reopen the profile');
      await this.vault.process(file,latest=>{
        if(this.path()!==path||this.entry(path)!==file||latest!==snapshot.markdown)
          throw new Error('Profile changed since opening; reopen and review before saving');
        return updateProfileMarkdown(latest,profile);
      });
      return file;
    }
    const assertNew=()=>{
      if(this.path()!==path||this.entry(path)||JSON.stringify(profileFromLegacy(this.legacy()))!==snapshot.legacyRevision)
        throw new Error('Profile changed since opening; reopen and review before saving');
    };
    assertNew();
    let parent='';
    for(const segment of path.split('/').slice(0,-1)){
      assertNew();
      parent=parent?parent+'/'+segment:segment;
      const existing=this.entry(parent);
      if(!existing)await this.vault.createFolder(parent);
      else if(!(existing instanceof TFolder))throw new Error('Profile storage folder collides with a file');
    }
    assertNew();
    return this.vault.create(path,data);
  }
}
