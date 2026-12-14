import { getLanguage, ItemView, TFile, WorkspaceLeaf } from 'obsidian';
import type FitnessTrackerPlugin from '../main';
import type { TrainingProgram } from '../domain/types';
import { FitnessRepository } from '../domain/repository';
import { type UiLocale, resolveLocale } from '../locales';
import { viewText } from '../locales/view';
import { button, choose, decorativeIcon } from './components/controls';
import { SessionController } from './session-controller';
import { TrainingTab } from './tabs/training';
import { renderPrograms } from './tabs/programs';
import { renderProgress } from './tabs/progress';
import { renderProfile } from './tabs/profile';
import { AiExchangeTab } from './tabs/ai-exchange';

export const FITNESS_VIEW_TYPE = 'fitness-tracker-view';
type Tab = 'training' | 'programs' | 'progress' | 'ai' | 'profile';
export class FitnessView extends ItemView {
  private tab: Tab = 'training';
  private repo: FitnessRepository;
  private chosenProgramId: string | null = null;
  private readonly session:SessionController;
  private readonly training:TrainingTab;
  private readonly ai: AiExchangeTab;

  constructor(leaf: WorkspaceLeaf, private readonly plugin: FitnessTrackerPlugin) {
    super(leaf);
    this.repo = new FitnessRepository(this.app, () => this.plugin.settings);
    const host={
      app:this.app, repo:this.repo, t:(key:string)=>this.t(key),
      settings:()=>this.plugin.settings, saveSettings:()=>this.plugin.saveSettings(),
      redraw:()=>this.draw()
    };
    this.session=new SessionController(host);
    this.training=new TrainingTab({...host, renderer:this, session:this.session,
      activeProgram:()=>this.activeProgram(),
      choosePrograms:(parent,programs,chosen)=>this.choosePrograms(parent,programs,chosen)
    });
    this.ai = new AiExchangeTab({
      repo:this.repo, t:key=>this.t(key), locale:()=>this.locale,
      profile:()=>this.plugin.settings.aiContext, activeProgram:()=>this.activeProgram(),
      redraw:()=>this.draw(), showPrograms:async()=>{this.tab='programs';await this.draw();}
    });
  }
  getViewType(): string { return FITNESS_VIEW_TYPE; }
  getDisplayText(): string { return 'Fitness Tracker'; }
  getIcon(): string { return 'dumbbell'; }
  private get locale(): UiLocale { return resolveLocale(this.plugin.settings.language, getLanguage()); }
  private t(key: string): string { return viewText(this.locale,key); }
  async onOpen(): Promise<void> { await this.draw(); }
  async onClose(): Promise<void> {
    this.training.dispose();
  }
  async refresh(): Promise<void> { await this.draw(); }

  private async draw(): Promise<void> {
    this.training.dispose();
    const root=this.containerEl.children[1] as HTMLElement;
    root.empty(); root.addClass('fitness-root');
    const shell=root.createDiv({cls:'fitness-shell'});
    const header=shell.createDiv({cls:'fitness-header'});
    decorativeIcon(header,'dumbbell','fitness-brand-icon');
    header.createEl('h2',{text:'Fitness Tracker'});
    const nav=shell.createDiv({cls:'fitness-tabs',attr:{role:'group','aria-label':'Fitness Tracker'}});
    const tabs: Record<Tab,string>={training:'dumbbell',programs:'clipboard-list',progress:'chart-line',ai:'sparkles',profile:'user-round'};
    for(const tab of Object.keys(tabs) as Tab[]){
      const selected=this.tab===tab;
      const item=button(nav,'',async()=>{this.tab=tab;this.ai.resetPreview();await this.draw();},'fitness-tab'+(selected?' is-selected':''));
      decorativeIcon(item,tabs[tab],'fitness-tab-icon');
      item.createSpan({text:this.t(tab)});
      item.setAttribute('aria-pressed',String(selected));
    }
    const content=shell.createDiv({cls:'fitness-content'});
    if (!this.repo.storageReady()) {
      content.createEl('p',{text:this.t('invalidStorage'),cls:'fitness-storage-error'});
      return;
    }
    try {
      if(this.tab==='training') await this.training.render(content);
      if(this.tab==='programs') await renderPrograms(content,{
        app:this.app, repo:this.repo, t:key=>this.t(key), settings:()=>this.plugin.settings,
        saveSettings:()=>this.plugin.saveSettings(), session:this.session,
        activeId:()=>this.plugin.settings.activeProgramId||this.chosenProgramId,
        activate:async(id,resetSelection)=>{
          this.chosenProgramId=id;
          if(resetSelection)this.session.resetSelection(false);
          this.plugin.settings.activeProgramId=id;
          await this.plugin.saveSettings();await this.draw();
        },
        showAI:async()=>{this.tab='ai';await this.draw();}, redraw:()=>this.draw()
      });
      if(this.tab==='progress') await this.renderProgress(content);
      if(this.tab==='ai') await this.ai.render(content);
      if(this.tab==='profile') await this.renderProfile(content);
    } catch (error) {
      this.training.dispose();
      content.empty();
      content.createEl('p',{text:String(error),cls:'fitness-storage-error'});
    }
    shell.createEl('p',{text:this.t('storageHint'),cls:'fitness-footer'});
  }
  private async allPrograms() { return this.repo.readPrograms(); }
  private async activeProgram() {
    const programs=await this.allPrograms();
    const chosen=programs.find(e=>e.program.id===this.plugin.settings.activeProgramId) ||
      programs.find(e=>e.program.id===this.chosenProgramId) || programs[0];
    if(chosen) {
      this.chosenProgramId=chosen.program.id;
      if(this.plugin.settings.activeProgramId!==chosen.program.id){
        this.plugin.settings.activeProgramId=chosen.program.id;
        await this.plugin.saveSettings();
      }
    }
    return {chosen,programs};
  }
  private choosePrograms(parent:HTMLElement,programs:{program:TrainingProgram;file:TFile}[],chosen:string|undefined):void {
    choose(parent,programs.map(p=>({value:p.program.id,label:p.program.title})),chosen||'',
      id=>{this.chosenProgramId=id;this.session.resetSelection(true);this.plugin.settings.activeProgramId=id;
        void this.plugin.saveSettings().then(()=>this.draw());});
  }
  private async renderProgress(root:HTMLElement):Promise<void> {
    await renderProgress(root,this.app,this.repo,key=>this.t(key),await this.activeProgram(),
      (parent,programs,chosen)=>this.choosePrograms(parent,programs,chosen));
  }
  private async renderProfile(root:HTMLElement):Promise<void> {
    await renderProfile(root,key=>this.t(key),this.plugin.settings.aiContext,()=>this.locale,()=>this.plugin.saveSettings());
  }
}
