import type { ExerciseCard } from './exercise';
import { exerciseKey } from './exercise';
import type { Prescription, Workout } from './types';

export function exerciseIndex(cards:readonly ExerciseCard[]):Map<string,ExerciseCard> {
  return new Map(cards.map(card=>[exerciseKey(card.id),card]));
}
/** Explicit ID wins; old prescriptions may still use their own stable ID. Never match names. */
export function referencedExercise(ex:Prescription,cards:ReadonlyMap<string,ExerciseCard>):ExerciseCard|undefined {
  return cards.get(exerciseKey(ex.exerciseId||ex.id));
}
export function attachExercise(ex:Prescription,card:ExerciseCard):void {
  ex.exerciseId=card.id;ex.name=card.title;
}
/** Create a display/snapshot copy, not a mutation of the stored program. */
export function resolveWorkoutExercises(workout:Workout,cards:ReadonlyMap<string,ExerciseCard>):Workout {
  return {...workout,blocks:workout.blocks.map(block=>({...block,exercises:block.exercises.map(ex=>{
    const card=referencedExercise(ex,cards);
    return card?{...ex,exerciseId:card.id,name:card.title}:{...ex};
  })}))};
}
