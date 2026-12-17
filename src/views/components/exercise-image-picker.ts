import { App, FuzzySuggestModal, TFile } from 'obsidian';
import { imageExtension } from '../../domain/exercise-media';

/** Shared native vault-image picker; callers may narrow eligible paths. */
export class ImagePicker extends FuzzySuggestModal<TFile> {
  constructor(app:App,private readonly picked:(file:TFile)=>void,private readonly allowed:(file:TFile)=>boolean=()=>true){super(app);}
  getItems():TFile[]{return this.app.vault.getFiles().filter(file=>Boolean(imageExtension(file.name))&&this.allowed(file));}
  getItemText(file:TFile):string{return file.path;}
  onChooseItem(file:TFile):void{this.picked(file);}
}
