import { getLanguage, Plugin, WorkspaceLeaf } from 'obsidian';
import { DEFAULT_SETTINGS, TrackerSettingTab, validateSettings, type TrackerSettings } from './settings';
import { TRACKER_VIEW, TrackerView } from './views/tracker-view';

export default class FitnessTrackerPlugin extends Plugin {
  settings:TrackerSettings={...DEFAULT_SETTINGS};
  getAppLanguage():string{return getLanguage();}
  async onload():Promise<void>{
    this.settings={...DEFAULT_SETTINGS,...((await this.loadData())??{})};
    this.registerView(TRACKER_VIEW,(leaf:WorkspaceLeaf)=>new TrackerView(leaf,this));
    this.addSettingTab(new TrackerSettingTab(this.app,this));
    this.addRibbonIcon('dumbbell','Fitness Tracker',()=>{void this.openTracker();});
    this.addCommand({id:'open-fitness-tracker',name:'Open Fitness Tracker',callback:()=>{void this.openTracker();}});
  }
  private async openTracker():Promise<void>{
    const existing=this.app.workspace.getLeavesOfType(TRACKER_VIEW)[0];
    const leaf=existing??this.app.workspace.getLeaf('tab');
    if(!existing)await leaf.setViewState({type:TRACKER_VIEW,active:true});
    await this.app.workspace.revealLeaf(leaf);
  }
  async saveSettings():Promise<void>{
    validateSettings(this.settings);\n    await this.saveData(this.settings);
  }
  onunload():void{this.app.workspace.detachLeavesOfType(TRACKER_VIEW);}
}
