import { App, FuzzySuggestModal } from 'obsidian';
import type { ExerciseCard } from '../../domain/exercise';
import type { ViewText } from '../../locales/view';

export class ExercisePicker extends FuzzySuggestModal<ExerciseCard> {
  constructor(app:App,t:ViewText,private readonly cards:readonly ExerciseCard[],private readonly selected:(card:ExerciseCard)=>void){
    super(app);
    this.setPlaceholder(t('exerciseSearch'));
  }
  getItems():ExerciseCard[]{return [...this.cards].sort((a,b)=>a.title.localeCompare(b.title)||a.id.localeCompare(b.id));}
  getItemText(card:ExerciseCard):string{return [card.title,...card.aliases,card.id].join(' · ');}
  onChooseItem(card:ExerciseCard):void{this.selected(card);}
}
