import { describe, expect, it } from 'vitest';
import { evalInObsidian } from 'obsidian-integration-testing';
import { getTemporaryVault } from 'obsidian-integration-testing/vitest-global-setup-plugin';

describe('Fitness Tracker in real Obsidian (isolated vault)', () => {
  const vault = getTemporaryVault();
  const run = (callback, input = {}) => evalInObsidian({vaultPath: vault.path, callback, input});

  it('loads the plugin and registers its command', async () => {
    const status = await run(({app}) => ({
      enabled: app.plugins.enabledPlugins.has('fitness-tracker'),
      instance: Boolean(app.plugins.plugins['fitness-tracker']),
      command: Boolean(app.commands.commands['fitness-tracker:open-fitness-tracker'])
    }));
    expect(status).toEqual({enabled:true, instance:true, command:true});
  });

  it('creates a sample program, selects the scheduled day and records a workout', async () => {
    const result = await run(async ({app, lib:{waitUntil}}) => {
      const plugin=app.plugins.plugins['fitness-tracker'];
      if(!plugin) throw new Error('Fitness Tracker is not enabled');
      // These paths are synthetic and belong only to the harness-owned temporary vault.
      Object.assign(plugin.settings, {
        language:'en', programsFolder:'E2E/programs', resultsFolder:'E2E/results',
        exercisesFolder:'E2E/exercises', activeProgramId:'', programCycleStartDates:{},
        sameDayPolicy:'update'
      });
      await plugin.saveSettings();
      await plugin.openFitnessView();
      const view=app.workspace.getLeavesOfType('fitness-tracker-view')[0]?.view;
      if(!view) throw new Error('Fitness Tracker workspace view did not open');
      await view.refresh();
      const root=()=>view.containerEl.querySelector('.fitness-root');
      const buttons=()=>[...root().querySelectorAll('button')];
      const byText=text=>buttons().find(b=>b.textContent.trim()===text);
      await waitUntil({message:'Sample program action not rendered',predicate:()=>Boolean(byText('Create sample program'))});
      byText('Create sample program').click();
      const tiles=()=>[...root().querySelectorAll('.fitness-day-tile')];
      const selected=()=>tiles().find(b=>b.getAttribute('aria-pressed')==='true');
      await waitUntil({message:'Sample program did not render',predicate:()=>tiles().length===2 && Boolean(byText('All done'))});
      const initial=selected()?.querySelector('.fitness-day-index')?.textContent;
      const singleRow=getComputedStyle(root().querySelector('.fitness-day-tiles')).flexWrap==='nowrap';
      const programId=plugin.settings.activeProgramId;
      if(!programId) throw new Error('Sample program not active');
      const yesterday=new Date(); yesterday.setDate(yesterday.getDate()-1);
      const dateKey=[yesterday.getFullYear(),String(yesterday.getMonth()+1).padStart(2,'0'),String(yesterday.getDate()).padStart(2,'0')].join('-');
      plugin.settings.programCycleStartDates[programId]=dateKey;
      await plugin.saveSettings();
      await view.refresh();
      await waitUntil({message:'Expected calendar day 2',predicate:()=>selected()?.querySelector('.fitness-day-index')?.textContent==='2'});
      const scheduled=selected().querySelector('.fitness-day-index').textContent;
      tiles()[0].click();
      await waitUntil({message:'Manual choice not applied',predicate:()=>selected()?.querySelector('.fitness-day-index')?.textContent==='1' && Boolean(byText('All done'))});
      const manual=selected().querySelector('.fitness-day-index').textContent;
      byText('All done').click();
      const results=()=>app.vault.getMarkdownFiles().filter(f=>f.path.startsWith('E2E/results/'));
      await waitUntil({message:'Result not saved',predicate:()=>results().length===1 && Boolean(root().querySelector('.fitness-result-button.fitness-done'))});
      const markdown=await app.vault.read(results()[0]);
      const match=markdown.match(/\x60\x60\x60fitness-result\s*\n([\s\S]*?)\n\x60\x60\x60/);
      if(!match) throw new Error('Missing result data block');
      const saved=JSON.parse(match[1]);
      return {initial,scheduled,manual,singleRow,programIdMatches:saved.programId===programId,
        workoutId:saved.workoutId,status:saved.status,version:saved.programVersion,
        snapshotTitle:saved.planSnapshot.title,anchorUnchanged:plugin.settings.programCycleStartDates[programId]===dateKey,
        resultCount:results().length};
    });
    expect(result).toEqual({initial:'1',scheduled:'2',manual:'1',singleRow:true,programIdMatches:true,
      workoutId:'day-1',status:'done',version:1,snapshotTitle:'Upper body',anchorUnchanged:true,resultCount:1});
  });

  it('preserves a recorded plan and notes after program edits and creates a separate new session', async () => {
    const result=await run(async ({app,lib:{waitUntil}})=>{
      const plugin=app.plugins.plugins['fitness-tracker'];
      const dirs={programsFolder:'E2E-history/programs',resultsFolder:'E2E-history/results',exercisesFolder:'E2E-history/exercises'};
      for(const path of ['E2E-history',dirs.programsFolder,dirs.resultsFolder]) await app.vault.createFolder(path);
      const oldWorkout={id:'day-1',title:'Original workout',blocks:[{id:'main',title:'Main',required:true,exercises:[{id:'push',name:'Push-ups',sets:2,reps:'5'}]}]};
      const newWorkout=JSON.parse(JSON.stringify(oldWorkout));
      newWorkout.title='Revised workout';
      newWorkout.blocks[0].exercises[0].sets=4;
      const program={format:'fitness-plan',schemaVersion:1,id:'history-program',version:2,title:'History fixture',days:[newWorkout]};
      const now=new Date();
      const session={format:'fitness-result',schemaVersion:1,id:'history-session',programId:program.id,programVersion:1,workoutId:'day-1',workoutTitle:oldWorkout.title,
        occurredAt:now.toISOString(),status:'partial',deviationType:'partial',reason:'time',comment:'Initial comment',
        planSnapshot:oldWorkout,measured:[{exerciseId:'push',reps:5}]};
      const fence=String.fromCharCode(96).repeat(3);
      await app.vault.create(dirs.programsFolder+'/history-program.md','---\ntype: fitness-program\n---\n\n'+fence+'fitness-plan\n'+JSON.stringify(program,null,2)+'\n'+fence+'\n');
      const originalFile=await app.vault.create(dirs.resultsFolder+'/history-session.md',
        ['---','type: fitness-result','session_id: history-session','status: partial','deviation_type: partial','reason: time','custom_tag: keep','---','','# Original workout','','Initial comment','','## Manual note','Keep this note.','',fence+'fitness-result',JSON.stringify(session,null,2),fence,'','## Tail','Keep the tail.',''].join('\n'));
      Object.assign(plugin.settings,dirs,{language:'en',activeProgramId:program.id,programCycleStartDates:{},sameDayPolicy:'update'});
      await plugin.saveSettings();
      await plugin.openFitnessView();
      const view=app.workspace.getLeavesOfType('fitness-tracker-view')[0]?.view;
      await view.refresh();
      const root=()=>view.containerEl.querySelector('.fitness-root');
      const button=text=>[...root().querySelectorAll('button')].find(b=>b.textContent.trim()===text);
      const results=()=>app.vault.getMarkdownFiles().filter(f=>f.path.startsWith(dirs.resultsFolder+'/'));
      const read=async file=>{
        const text=await app.vault.read(file);
        const block=text.match(/\x60{3}fitness-result\s*\n([\s\S]*?)\n\x60{3}/);
        if(!block)throw new Error('Missing result block');
        return {text,data:JSON.parse(block[1])};
      };
      await waitUntil({message:'Old outcome not shown',predicate:()=>Boolean(root().querySelector('.fitness-result-button.fitness-deviated'))});
      button('All done').click();
      await waitUntil({message:'Updated outcome not shown',predicate:()=>Boolean(root().querySelector('.fitness-result-button.fitness-done'))});
      const updated=await read(originalFile);
      const countAfterUpdate=results().length;
      button('Record another workout').click();
      await waitUntil({message:'New session not ready',predicate:()=>Boolean(button('All done'))&&!root().querySelector('.fitness-result-button.fitness-done')});
      button('All done').click();
      await waitUntil({message:'Separate result not saved',predicate:()=>results().length===2&&Boolean(root().querySelector('.fitness-result-button.fitness-done'))});
      const fresh=await read(results().find(f=>f.path!==originalFile.path));
      const after=await read(originalFile);
      return {countAfterUpdate,oldStatus:updated.data.status,oldVersion:updated.data.programVersion,oldTitle:updated.data.workoutTitle,
        oldTimestamp:updated.data.occurredAt===session.occurredAt,oldPlan:JSON.stringify(updated.data.planSnapshot)===JSON.stringify(oldWorkout),
        measured:updated.data.measured,notes:updated.text.includes('## Manual note\nKeep this note.')&&updated.text.includes('## Tail\nKeep the tail.'),
        metadata:updated.text.includes('custom_tag: keep'),unchanged:after.text===updated.text,
        newVersion:fresh.data.programVersion,newTitle:fresh.data.planSnapshot.title,newSets:fresh.data.planSnapshot.blocks[0].exercises[0].sets,
        newMeasured:fresh.data.measured??null,total:results().length};
    });
    expect(result).toEqual({countAfterUpdate:1,oldStatus:'done',oldVersion:1,oldTitle:'Original workout',oldTimestamp:true,oldPlan:true,
      measured:[{exerciseId:'push',reps:5}],notes:true,metadata:true,unchanged:true,newVersion:2,newTitle:'Revised workout',newSets:4,newMeasured:null,total:2});
  });

  it('blocks invalid persisted storage paths and rejects files moved outside their configured folder', async () => {
    const result=await run(async ({app,lib:{waitUntil}})=>{
      const plugin=app.plugins.plugins['fitness-tracker'];
      const saved={programsFolder:plugin.settings.programsFolder,resultsFolder:plugin.settings.resultsFolder,exercisesFolder:plugin.settings.exercisesFolder};
      await plugin.openFitnessView();
      const view=app.workspace.getLeavesOfType('fitness-tracker-view')[0]?.view;
      const config=app.vault.configDir;
      const sentinel=config+'/fitness-e2e-sentinel';
      const rejected=async callback=>{try{await callback();return false;}catch{return true;}};
      try{
        const before=app.vault.getAbstractFileByPath(sentinel);
        plugin.settings.exercisesFolder=sentinel;
        await plugin.saveSettings();
        await view.refresh();
        await waitUntil({message:'Invalid storage not reported',predicate:()=>Boolean(view.containerEl.querySelector('.fitness-storage-error'))});
        const blockedView=!view.containerEl.querySelector('.fitness-result-buttons');
        const blockedCreate=await rejected(()=>view.repo.ensureFolder(sentinel));
        const blockedExercise=await rejected(()=>view.repo.exercisePath('fixture'));
        const unchanged=app.vault.getAbstractFileByPath(sentinel)===before;
        Object.assign(plugin.settings,saved);
        await plugin.saveSettings();
        await view.refresh();
        const fixture=await app.vault.create('E2E-unrelated-note.md','Unrelated fixture');
        const blockedFile=await rejected(()=>view.repo.assertFileInFolder(fixture,'resultsFolder'));
        const blockedWrite=await rejected(()=>view.repo.saveResult({id:'fixture'},fixture));
        const intact=await app.vault.read(fixture)==='Unrelated fixture';
        return {blockedView,blockedCreate,blockedExercise,unchanged,blockedFile,blockedWrite,intact};
      }finally{
        Object.assign(plugin.settings,saved);
        await plugin.saveSettings();
        await view.refresh();
      }
    });
    expect(result).toEqual({blockedView:true,blockedCreate:true,blockedExercise:true,unchanged:true,blockedFile:true,blockedWrite:true,intact:true});
  });

  it('persists settings and re-registers the command after re-enabling', async () => {
    const result=await run(async ({app}) => {
      const id='fitness-tracker';
      const original=app.plugins.plugins[id];
      if(!original) throw new Error('Plugin not enabled');
      original.settings.sameDayPolicy='create';
      await original.saveSettings();
      try {
        await app.plugins.disablePlugin(id);
        const absent=!app.plugins.plugins[id];
        await app.plugins.enablePlugin(id);
        const restored=app.plugins.plugins[id];
        if(!restored) throw new Error('Plugin failed to re-enable');
        return {absent,newInstance:restored!==original,policy:restored.settings.sameDayPolicy,
          command:Boolean(app.commands.commands[id+':open-fitness-tracker'])};
      } finally {
        if(!app.plugins.plugins[id]) await app.plugins.enablePlugin(id);
      }
    });
    expect(result).toEqual({absent:true,newInstance:true,policy:'create',command:true});
  });
});
