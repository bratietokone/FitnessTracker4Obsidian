import type { TFile } from 'obsidian';
import type { TrainingProgram } from '../domain/types';

export type ProgramEntry = {program:TrainingProgram;file:TFile};
export type ProgramSelection = {chosen:ProgramEntry|undefined;programs:ProgramEntry[]};
