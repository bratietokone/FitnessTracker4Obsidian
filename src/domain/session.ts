import { identifier, localTimestamp, type SessionResult, type TrainingProgram, type Workout, type WorkoutStatus } from './types';
import { cloneWorkout } from './validation';

export type SessionOutcome = Pick<SessionResult, 'status' | 'reason' | 'comment'>;

/** Apply an outcome without rewriting the actual session's identity, plan or measurements. */
export function withSessionOutcome(existing: SessionResult, outcome: SessionOutcome): SessionResult {
  const result: SessionResult = {...existing, status: outcome.status};
  delete result.deviationType;
  delete result.reason;
  delete result.comment;
  if (outcome.status === 'partial' || outcome.status === 'skipped' || outcome.status === 'modified') {
    result.deviationType = outcome.status;
    result.reason = (outcome.reason ?? '').trim().slice(0,200);
    result.comment = outcome.comment ?? '';
  }
  return result;
}

export function createSessionResult(program: TrainingProgram, workout: Workout, outcome: SessionOutcome): SessionResult {
  return withSessionOutcome({
    format:'fitness-result', schemaVersion:1, id:identifier('session'), programId:program.id,
    programVersion:program.version, workoutId:workout.id, workoutTitle:workout.title,
    occurredAt:localTimestamp(), status:outcome.status, planSnapshot:cloneWorkout(workout)
  }, outcome);
}
