import { getLanguage, Notice, type ButtonComponent, type Setting } from 'obsidian';
import type FitnessTrackerPlugin from '../../main';
import { FitnessRepository } from '../../domain/repository';
import { resolveLocale } from '../../locales';
import { viewText } from '../../locales/view';
import { AiExchangeTab } from '../tabs/ai-exchange';

/** Temporary settings host for the existing AI exchange. No new exchange
 * logic or persistence; the workspace host remains intact for comparison. */
export class SettingsAiExperiment {
  private button?:ButtonComponent;
  private root?:HTMLElement;
  private exchange?:AiExchangeTab;
  private observer?:MutationObserver;

  constructor(private readonly setting:Setting,private readonly tracker:FitnessTrackerPlugin){
    setting.settingEl.addClass('fitness-settings-ai-row');
    setting.addButton(button=>{
      this.button=button;
      button.setButtonText(this.t('settingsAiOpen')).onClick(()=>{
        if(this.root)this.dispose();
        else void this.open().catch(error=>{this.dispose();new Notice(String(error));});
      });
      button.buttonEl.addClass('fitness-settings-ai-toggle');
      button.buttonEl.setAttribute('aria-expanded','false');
    });
  }
  private get locale(){return resolveLocale(this.tracker.settings.language,getLanguage());}
  private t(key:string):string{return viewText(this.locale,key);}

  private async open():Promise<void>{
    if(this.root||!this.setting.settingEl.isConnected)return;
    const root=this.setting.settingEl.createDiv({cls:'fitness-root fitness-settings-ai-host'});
    root.lang=this.locale;
    this.root=root;
    this.button?.setButtonText(this.t('settingsAiClose'));
    this.button?.buttonEl.setAttribute('aria-expanded','true');
    const repo=new FitnessRepository(this.tracker.app,()=>this.tracker.settings);
    const active=()=>this.root===root&&root.isConnected;
    const show=async(section:'programs'|'exercises')=>{
      if(!active())return;
      await this.tracker.openFitnessView(section);
      if(active())new Notice(this.t('settingsAiWorkspaceUpdated'));
    };
    const redraw=async()=>{
      if(!active())return;
      root.empty();
      const content=root.createDiv({cls:'fitness-content'});
      if(!repo.storageReady()){
        content.createEl('p',{text:this.t('invalidStorage'),cls:'fitness-storage-error'});return;
      }
      try{await exchange.render(content);}
      catch(error){if(active()&&content.isConnected){content.empty();content.createEl('p',{text:String(error),cls:'fitness-storage-error'});}}
    };
    const exchange=new AiExchangeTab({
      app:this.tracker.app,repo,t:key=>this.t(key),locale:()=>this.locale,
      profile:()=>this.tracker.settings.aiContext,activeId:()=>this.tracker.settings.activeProgramId||null,
      redraw,showPrograms:()=>show('programs'),showLibrary:()=>show('exercises')
    });
    this.exchange=exchange;
    // The native renderer may replace a row (language change, search or tab
    // navigation). Invalidate its private review when that DOM is removed.
    this.observer=new MutationObserver(()=>{if(!root.isConnected)this.dispose();});
    this.observer.observe(root.ownerDocument.body,{childList:true,subtree:true});
    await redraw();
  }
  dispose():void{
    this.observer?.disconnect();this.observer=undefined;
    this.exchange?.resetPreview();this.exchange=undefined;
    this.root?.remove();this.root=undefined;
    this.button?.setButtonText(this.t('settingsAiOpen'));
    this.button?.buttonEl.setAttribute('aria-expanded','false');
  }
}
