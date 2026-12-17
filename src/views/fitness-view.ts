import { getLanguage, ItemView, TFile, WorkspaceLeaf } from 'obsidian';
import type FitnessTrackerPlugin from '../main';
import type { TrainingProgram } from '../domain/types';
import { FitnessRepository } from '../domain/repository';
import { type UiLocale, resolveLocale } from '../locales';
import { viewText } from '../locales/view';
import { choose, decorativeIcon } from './components/controls';
import { renderNavigation, type Tab } from './components/navigation';
import { SessionController } from './session-controller';
import { TrainingTab } from './tabs/training';
import { renderPrograms } from './tabs/programs';
import { renderProgress, type ProgressFilters } from './tabs/progress';
import { renderProfile } from './tabs/profile';
import { AiExchangeTab } from './tabs/ai-exchange';
import { newLibraryState, renderLibrary } from './tabs/library';

export const FITNESS_VIEW_TYPE = 'fitness-tracker-view';
export class FitnessView extends ItemView {
  private tab: Tab = 'training';
  private repo: FitnessRepository;
  private chosenProgramId: string | null = null;
  private readonly session:SessionController;
  private readonly training:TrainingTab;
  private readonly ai: AiExchangeTab;
  private progressRender:AbortController|null=null;
  private libraryRender:AbortController|null=null;
  private readonly libraryState=newLibraryState();
  private readonly progressFilters:ProgressFilters={period:'30',programId:undefined,from:'',to:''};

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
      app:this.app,repo:this.repo,t:key=>this.t(key),locale:()=>this.locale,
      profile:()=>this.plugin.settings.aiContext,activeId:()=>this.plugin.settings.activeProgramId||this.chosenProgramId,
      redraw:()=>this.draw(),showPrograms:async()=>{this.tab='programs';await this.draw();},
      showLibrary:async()=>{this.tab='exercises';await this.draw();}
    });
  }
  getViewType(): string { return FITNESS_VIEW_TYPE; }
  getDisplayText(): string { return 'Fitness Tracker'; }
  getIcon(): string { return 'dumbbell'; }
  private get locale(): UiLocale { return resolveLocale(this.plugin.settings.language, getLanguage()); }
  private t(key: string): string { return viewText(this.locale,key); }
  async onOpen(): Promise<void> { await this.draw(); }
  async onClose(): Promise<void> {
    this.progressRender?.abort();
    this.progressRender=null;
    this.libraryRender?.abort();
    this.libraryRender=null;
    this.training.dispose();
    this.ai.resetPreview();
  }
  async refresh(): Promise<void> { await this.draw(); }
  async showSection(section:'programs'|'exercises'):Promise<void> {
    this.ai.resetPreview();
    this.tab=section;
    await this.draw();
  }

  private async draw(): Promise<void> {
    this.progressRender?.abort();
    this.progressRender=null;
    this.libraryRender?.abort();
    this.libraryRender=null;
    this.training.dispose();
    const root=this.containerEl.children[1] as HTMLElement;
    root.empty(); root.addClass('fitness-root');
    root.lang=this.locale;
    const shell=root.createDiv({cls:'fitness-shell'});
    const header=shell.createDiv({cls:'fitness-header'});
    decorativeIcon(header,'dumbbell','fitness-brand-icon');
    header.createEl('h2',{text:'Fitness Tracker'});
    renderNavigation(shell,this.tab,key=>this.t(key),async tab=>{
      this.tab=tab;this.ai.resetPreview();await this.draw();
    });
    const content=shell.createDiv({cls:'fitness-content'});
    if (!this.repo.storageReady()) {
      content.createEl('p',{text:this.t('invalidStorage'),cls:'fitness-storage-error'});
      return;
    }
    try {
      if(this.tab==='training') await this.training.render(content);
      if(this.tab==='programs') await renderPrograms(content,{
        app:this.app, repo:this.repo, t:key=>this.t(key), locale:this.locale, settings:()=>this.plugin.settings,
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
      if(this.tab==='exercises') await this.renderExercises(content);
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
    const controller=new AbortController();
    this.progressRender=controller;
    try {
      await renderProgress(root,this.app,this.repo,key=>this.t(key),this.locale,this.progressFilters,
        this.plugin.settings.activeProgramId,this.plugin.settings.programCycleStartDates||{},controller.signal,{
          pageSize:()=>this.plugin.settings.journalPageSize,
          savePageSize:async size=>{this.plugin.settings.journalPageSize=size;await this.plugin.saveSettings();}
        });
    } catch(error) {
      controller.abort();
      if(this.progressRender===controller)this.progressRender=null;
      throw error;
    }
  }
  private async renderExercises(root:HTMLElement):Promise<void> {
    const controller=new AbortController();
    this.libraryRender=controller;
    try {
      await renderLibrary(root,{app:this.app,repo:this.repo,t:key=>this.t(key),locale:this.locale,state:this.libraryState,renderer:this,signal:controller.signal,redraw:()=>this.draw(),
        pageSize:()=>this.plugin.settings.libraryPageSize,
        savePageSize:async size=>{this.plugin.settings.libraryPageSize=size;await this.plugin.saveSettings();}
      });
    } catch(error){
      controller.abort();
      if(this.libraryRender===controller)this.libraryRender=null;
      throw error;
    }
  }
  private async renderProfile(root:HTMLElement):Promise<void> {
    await renderProfile(root,key=>this.t(key),this.plugin.settings.aiContext,()=>this.locale,()=>this.plugin.saveSettings());
  }
}
