import { exerciseKey, type ExerciseCard } from './exercise';
import type { TrainingProgram } from './types';
export type LibrarySort='title'|'added'|'modified'|'usage';
export interface LibraryFilters {
  query:string;category:string;muscle:string;equipment:string;sort:LibrarySort;
}
export interface LibraryItem {
  exercise:ExerciseCard;created:number;modified:number;programs:readonly TrainingProgram[];
}
export function exercisePrograms(programs:readonly TrainingProgram[]):Map<string,TrainingProgram[]> {
  const map=new Map<string,TrainingProgram[]>();
  for(const program of programs){
    const ids=new Set(program.days.flatMap(day=>day.blocks.flatMap(block=>block.exercises.map(ex=>exerciseKey(ex.exerciseId||ex.id)))));
    for(const id of ids){const existing=map.get(id)??[];existing.push(program);map.set(id,existing);}
  }
  return map;
}
export function muscles(card:ExerciseCard):string[] {
  return [...new Set([...card.primaryMuscles,...card.secondaryMuscles])];
}
const fold=(value:string)=>value.normalize('NFC').toLowerCase();
export function libraryOptions(items:readonly LibraryItem[],locale:string) {
  const sorted=(values:string[])=>[...new Set(values.filter(Boolean))].sort((a,b)=>a.localeCompare(b,locale));
  return {category:sorted(items.map(i=>i.exercise.category??'')),muscle:sorted(items.flatMap(i=>muscles(i.exercise))),equipment:sorted(items.flatMap(i=>i.exercise.equipment))};
}
export function filterLibrary<T extends LibraryItem>(items:readonly T[],filters:LibraryFilters,locale:string):T[] {
  const tokens=fold(filters.query).trim().split(/\s+/).filter(Boolean);
  return items.filter(({exercise:e})=>
    (!filters.category||e.category===filters.category)&&
    (!filters.muscle||muscles(e).includes(filters.muscle))&&
    (!filters.equipment||e.equipment.includes(filters.equipment))&&
    tokens.every(token=>fold([e.title,...e.aliases,e.category??'',...muscles(e),...e.equipment,e.body].join(' ')).includes(token))
  ).sort((a,b)=>{
    const byTitle=a.exercise.title.localeCompare(b.exercise.title,locale)||a.exercise.id.localeCompare(b.exercise.id);
    switch(filters.sort){
      case 'added':return b.created-a.created||byTitle;
      case 'modified':return b.modified-a.modified||byTitle;
      case 'usage':return b.programs.length-a.programs.length||byTitle;
      default:return byTitle;
    }
  });
}
