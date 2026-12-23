import { getLanguage, Plugin, WorkspaceLeaf } from 'obsidian';
import { normalizePageSize } from './domain/pagination';
import { resolveLocale, t } from './locales';
import { DEFAULT_SETTINGS, TrackerSettingTab, type TrackerSettings } from './settings';
import { ProfileStore, DEFAULT_PROFILE_FOLDER, type ProfileSnapshot } from './storage/profile';
import type { FitnessProfile } from './domain/profile';
import { EquipmentStore } from './storage/equipment';
import { localDateKey } from './domain/types';
import { FitnessView, FITNESS_VIEW_TYPE } from './views/fitness-view';
import { installStyledSelectKeymap } from './views/components/styled-select';

export default class FitnessTrackerPlugin extends Plugin {
  settings: TrackerSettings = { ...DEFAULT_SETTINGS };
  private equipmentStorage?:EquipmentStore;
  get equipmentStore():EquipmentStore {
    return this.equipmentStorage??=new EquipmentStore(this.app.vault,()=>this.settings.equipmentFolder,async()=>
      (await this.profileStore.read()).profile.legacyEquipment);
  }
  get profileStore():ProfileStore {
    return new ProfileStore(this.app.vault,()=>DEFAULT_PROFILE_FOLDER,()=>{
      if(this.settings.profileMigrated)throw new Error('Saved profile note is missing; restore it before continuing');
      return this.settings.aiContext;
    });
  }
  async saveProfile(snapshot:ProfileSnapshot,profile:FitnessProfile):Promise<void> {
    await this.profileStore.save(snapshot,profile,localDateKey());
    // Retain legacy prose as a recovery copy, but never silently fall back after migration.
    this.settings.profileMigrated=true;
    await this.saveSettings();
  }
  async onload(): Promise<void> {
    const stored: Partial<TrackerSettings> = (await this.loadData()) ?? {};
    this.settings = { ...DEFAULT_SETTINGS, ...stored,
      journalPageSize:normalizePageSize(stored.journalPageSize),
      libraryPageSize:normalizePageSize(stored.libraryPageSize),
      aiContext:{...DEFAULT_SETTINGS.aiContext,...(stored.aiContext||{})} };
    this.register(installStyledSelectKeymap(this.app.keymap));
    this.registerView(FITNESS_VIEW_TYPE, (leaf: WorkspaceLeaf) => new FitnessView(leaf, this));
    this.addRibbonIcon('dumbbell','Fitness Tracker',() => {void this.openFitnessView();});
    this.addCommand({
      id:'open-fitness-tracker',
      name:t(resolveLocale(this.settings.language,getLanguage()),'openCommand'),
      callback:()=>{void this.openFitnessView();}
    });
    this.addSettingTab(new TrackerSettingTab(this.app,this));
  }
  async openFitnessView():Promise<void> {
    const existing=this.app.workspace.getLeavesOfType(FITNESS_VIEW_TYPE)[0];
    const leaf=existing||this.app.workspace.getLeaf('tab');
    if(!existing)await leaf.setViewState({type:FITNESS_VIEW_TYPE,active:true});
    await this.app.workspace.revealLeaf(leaf);
  }
  async saveSettings():Promise<void> {
    await this.saveData(this.settings);
  }
  // Obsidian owns registered views and their layout; do not detach leaves on unload.
}
