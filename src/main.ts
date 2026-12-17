import { getLanguage, Plugin, WorkspaceLeaf } from 'obsidian';
import { normalizePageSize } from './domain/pagination';
import { resolveLocale, t } from './locales';
import { DEFAULT_SETTINGS, TrackerSettingTab, type TrackerSettings } from './settings';
import { FitnessView, FITNESS_VIEW_TYPE } from './views/fitness-view';

export default class FitnessTrackerPlugin extends Plugin {
  settings: TrackerSettings = { ...DEFAULT_SETTINGS };
  async onload(): Promise<void> {
    const stored: Partial<TrackerSettings> = (await this.loadData()) ?? {};
    this.settings = { ...DEFAULT_SETTINGS, ...stored,
      journalPageSize:normalizePageSize(stored.journalPageSize),
      libraryPageSize:normalizePageSize(stored.libraryPageSize),
      aiContext:{...DEFAULT_SETTINGS.aiContext,...(stored.aiContext||{})} };
    this.registerView(FITNESS_VIEW_TYPE, (leaf: WorkspaceLeaf) => new FitnessView(leaf, this));
    this.addRibbonIcon('dumbbell','Fitness Tracker',() => {void this.openFitnessView();});
    this.addCommand({
      id:'open-fitness-tracker',
      name:t(resolveLocale(this.settings.language,getLanguage()),'openCommand'),
      callback:()=>{void this.openFitnessView();}
    });
    this.addSettingTab(new TrackerSettingTab(this.app,this));
  }
  async openFitnessView(section?:'programs'|'exercises'):Promise<void> {
    const existing=this.app.workspace.getLeavesOfType(FITNESS_VIEW_TYPE)[0];
    const leaf=existing||this.app.workspace.getLeaf('tab');
    if(!existing)await leaf.setViewState({type:FITNESS_VIEW_TYPE,active:true});
    await this.app.workspace.revealLeaf(leaf);
    if(section&&leaf.view instanceof FitnessView)await leaf.view.showSection(section);
  }
  async saveSettings():Promise<void> {
    await this.saveData(this.settings);
  }
  // Obsidian owns registered views and their layout; do not detach leaves on unload.
}
