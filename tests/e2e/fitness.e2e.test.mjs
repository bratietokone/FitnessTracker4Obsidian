import { describe, expect, it, inject } from 'vitest';
import { evalInObsidian } from 'obsidian-integration-testing';
import { getTemporaryVault } from 'obsidian-integration-testing/vitest-global-setup-plugin';
import { withOwnedDownloads, readExportedZip } from './owned-downloads.mjs';

describe('Fitness Tracker in real Obsidian (isolated test data)', () => {
  const vault = getTemporaryVault();
  const fixtureRoot = process.env.FITNESS_E2E_VAULT ? inject('fitnessFixturePrefix') : '';
  if (process.env.FITNESS_E2E_VAULT && !/^Fitness-E2E-[a-zA-Z0-9]+\/$/.test(fixtureRoot))
    throw Error('Permanent fixture directory missing');
  const run = (callback, input = {}) => evalInObsidian({vaultPath: vault.path, callback, input:{...input,fixtureRoot}});

  it('loads the plugin and registers its command', async () => {
    const {version,...status} = await run(({app,obsidianModule}) => ({
      version:obsidianModule.apiVersion,
      enabled: app.plugins.enabledPlugins.has('fitness-tracker'),
      instance: Boolean(app.plugins.plugins['fitness-tracker']),
      command: Boolean(app.commands.commands['fitness-tracker:open-fitness-tracker'])
    }));
    expect(version).toMatch(/^\d+\.\d+\.\d+/);
    console.log('Running Obsidian API version:',version);
    if(process.env.OBSIDIAN_E2E_COMPAT_VERSION)expect(version).toBe(process.env.OBSIDIAN_E2E_COMPAT_VERSION);
    expect(status).toEqual({enabled:true, instance:true, command:true});
  });

  it('creates a sample program, selects the scheduled day and records a workout', async () => {
    const result = await run(async ({app, lib:{waitUntil},fixtureRoot}) => {
      const plugin=app.plugins.plugins['fitness-tracker'];
      if(!plugin) throw new Error('Fitness Tracker is not enabled');
      // These paths are synthetic and belong only to the isolated fixture namespace.
      Object.assign(plugin.settings, {
        language:'en', programsFolder:fixtureRoot+'E2E/programs', resultsFolder:fixtureRoot+'E2E/results',
        exercisesFolder:fixtureRoot+'E2E/exercises', activeProgramId:'', programCycleStartDates:{},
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
      const nav=[...root().querySelectorAll('.fitness-tabs button')].filter(b=>b.getClientRects().length>0);
      const navIcons=nav.length===6&&nav.every(b=>Boolean(b.querySelector('.fitness-tab-icon svg')));
      const selectedNav=nav.filter(b=>b.getAttribute('aria-pressed')==='true').map(b=>b.textContent.trim());
      const combinedSelector=Boolean(root().querySelector('.fitness-training-selector > select'))&&Boolean(root().querySelector('.fitness-training-selector .fitness-day-tiles'));
      const dayIcons=tiles().every(b=>Boolean(b.querySelector('.fitness-day-icon svg')));
      const programSelect=root().querySelector('.fitness-training-selector > select');
      const programSelectorStyle=getComputedStyle(programSelect);
      const oldProgram=programSelect.value;
      programSelect.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',code:'ArrowDown',bubbles:true,cancelable:true}));
      const programPopup=document.querySelector('.fitness-select-popup');
      const programPopupOpened=programSelect.classList.contains('fitness-styled-select')&&!!programPopup&&programPopup.getAttribute('role')==='listbox';
      programPopup?.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true,cancelable:true}));
      const integratedSelector=programPopupOpened&&!document.querySelector('.fitness-select-popup')&&programSelect.value===oldProgram&&programSelectorStyle.borderTopWidth==='0px'&&programSelectorStyle.boxShadow==='none'&&Boolean(programSelect.getAttribute('aria-label'))&&Boolean(root().querySelector('.fitness-cycle-length')?.textContent.includes('2'));
      const unrecorded=root().querySelector('.fitness-result-status')?.textContent.trim()==='Not recorded';
      const requiredOpen=root().querySelector('.fitness-required')?.open===true;
      const exerciseRows=Boolean(root().querySelector('.fitness-exercise-link .fitness-exercise-name'))&&Boolean(root().querySelector('.fitness-exercise-link .fitness-muted'))&&Boolean(root().querySelector('.fitness-exercise-link .fitness-exercise-info svg'))&&!root().querySelector('.fitness-exercise-link-icon')&&!root().querySelector('.fitness-block-inner .fitness-hint');
      const compactBlockCount=root().querySelector('.fitness-required .fitness-block-count')?.textContent==='2';
      root().querySelector('.fitness-exercise-link').click();
      await waitUntil({message:'Exercise instructions did not open',predicate:()=>Boolean(document.querySelector('.fitness-exercise-dialog'))});
      const exerciseModal=document.querySelector('.fitness-exercise-dialog');
      const exerciseOpened=exerciseModal.textContent.includes('Push-ups');
      [...exerciseModal.querySelectorAll('button')].find(b=>b.textContent.trim()==='Cancel').click();
      const resultGrid=getComputedStyle(root().querySelector('.fitness-result-buttons')).display==='grid';
      const programId=plugin.settings.activeProgramId;
      if(!programId) throw new Error('Sample program not active');
      const yesterday=new Date(); yesterday.setDate(yesterday.getDate()-1);
      const dateKey=[yesterday.getFullYear(),String(yesterday.getMonth()+1).padStart(2,'0'),String(yesterday.getDate()).padStart(2,'0')].join('-');
      plugin.settings.programCycleStartDates[programId]=dateKey;
      await plugin.saveSettings();
      await view.refresh();
      await waitUntil({message:'Expected calendar day 2',predicate:()=>selected()?.querySelector('.fitness-day-index')?.textContent==='2'});
      const scheduled=selected().querySelector('.fitness-day-index').textContent;
      const recoveryCard=Boolean(root().querySelector('.fitness-recovery-card'));
      tiles()[0].click();
      await waitUntil({message:'Manual choice not applied',predicate:()=>selected()?.querySelector('.fitness-day-index')?.textContent==='1' && Boolean(byText('All done'))});
      const manual=selected().querySelector('.fitness-day-index').textContent;
      byText('All done').click();
      const results=()=>app.vault.getMarkdownFiles().filter(f=>f.path.startsWith(fixtureRoot+'E2E/results/'));
      await waitUntil({message:'Result not saved',predicate:()=>results().length===1 && Boolean(root().querySelector('.fitness-result-button.fitness-done'))});
      const completeButton=root().querySelector('.fitness-result-button.fitness-done');
      const otherButton=root().querySelectorAll('.fitness-result-button')[1];
      const savedIndicator=root().querySelector('.fitness-result-status.is-complete')?.textContent.trim()==='Saved: Completed';
      const visibleSavedState=getComputedStyle(completeButton).backgroundColor!==getComputedStyle(otherButton).backgroundColor&&getComputedStyle(completeButton).borderTopColor!==getComputedStyle(otherButton).borderTopColor;
      // Exercise narrow-pane behavior without resizing the host window or emulating a mobile OS.
      const pane=root();
      const originalMaxWidth=pane.style.maxWidth;
      const originalWidth=pane.style.width;
      const narrowChecks=[];
      try {
        for(const width of [390,320]){
          pane.style.width=width+'px';
          pane.style.maxWidth=width+'px';
          await waitUntil({message:'Narrow pane not laid out',predicate:()=>pane.clientWidth<=width&&pane.clientWidth>0});
          const actions=[...pane.querySelectorAll('.fitness-result-button')];
          const navButtons=[...pane.querySelectorAll('.fitness-tabs button')].filter(b=>b.getClientRects().length>0);
          const more=pane.querySelector('.fitness-tab-more');
          const compactNav=navButtons.map(b=>b.textContent.trim()).join('|')==='Training|Programs|Progress|More';
          more.click();
          const secondaryNav=[...pane.querySelectorAll('.fitness-tab-secondary')];
          const disclosure=more.getAttribute('aria-expanded')==='true'&&secondaryNav.every(b=>b.getBoundingClientRect().height>=44)&&secondaryNav.map(b=>b.textContent.trim()).join('|')==='Exercises|Work with AI|Profile';
          more.click();
          const collapsed=more.getAttribute('aria-expanded')==='false'&&secondaryNav.every(b=>b.getClientRects().length===0);
          const dayButtons=tiles();
          const selector=pane.querySelector('.fitness-training-selector > select');
          const secondary=[...pane.querySelectorAll('.fitness-result-secondary button')];
          narrowChecks.push({
            width,compactNav,disclosure,collapsed,
            noPageOverflow:pane.scrollWidth<=pane.clientWidth+1,
            touchTargets:[...actions,...navButtons,...dayButtons,selector,...secondary].every(b=>b.getBoundingClientRect().height>=44&&b.getBoundingClientRect().width>=44),
            dayRow:getComputedStyle(pane.querySelector('.fitness-day-tiles')).flexWrap==='nowrap',
            stacked:Math.abs(actions[0].getBoundingClientRect().top-actions[1].getBoundingClientRect().top)>1
          });
        }
      } finally {
        pane.style.width=originalWidth;
        pane.style.maxWidth=originalMaxWidth;
      }
      const markdown=await app.vault.read(results()[0]);
      const match=markdown.match(/\x60\x60\x60fitness-result\s*\n([\s\S]*?)\n\x60\x60\x60/);
      if(!match) throw new Error('Missing result data block');
      const saved=JSON.parse(match[1]);
      return {initial,scheduled,manual,singleRow,navIcons,selectedNav,combinedSelector,dayIcons,integratedSelector,unrecorded,savedIndicator,visibleSavedState,narrowChecks,requiredOpen,exerciseRows,compactBlockCount,exerciseOpened,resultGrid,recoveryCard,programIdMatches:saved.programId===programId,
        workoutId:saved.workoutId,status:saved.status,version:saved.programVersion,
        snapshotTitle:saved.planSnapshot.title,anchorUnchanged:plugin.settings.programCycleStartDates[programId]===dateKey,
        resultCount:results().length};
    });
    expect(result).toEqual({initial:'1',scheduled:'2',manual:'1',singleRow:true,navIcons:true,selectedNav:['Training'],combinedSelector:true,dayIcons:true,integratedSelector:true,unrecorded:true,savedIndicator:true,visibleSavedState:true,narrowChecks:[{width:390,compactNav:true,disclosure:true,collapsed:true,noPageOverflow:true,touchTargets:true,dayRow:true,stacked:false},{width:320,compactNav:true,disclosure:true,collapsed:true,noPageOverflow:true,touchTargets:true,dayRow:true,stacked:true}],requiredOpen:true,exerciseRows:true,compactBlockCount:true,exerciseOpened:true,resultGrid:true,recoveryCard:true,programIdMatches:true,
      workoutId:'day-1',status:'done',version:1,snapshotTitle:'Upper body',anchorUnchanged:true,resultCount:1});
  });

  it('preserves a recorded plan and notes after program edits and creates a separate new session', async () => {
    const result=await run(async ({app,lib:{waitUntil},fixtureRoot})=>{
      const plugin=app.plugins.plugins['fitness-tracker'];
      const dirs={programsFolder:fixtureRoot+'E2E-history/programs',resultsFolder:fixtureRoot+'E2E-history/results',exercisesFolder:fixtureRoot+'E2E-history/exercises'};
      for(const path of [fixtureRoot+'E2E-history',dirs.programsFolder,dirs.resultsFolder]) await app.vault.createFolder(path);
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
    const result=await run(async ({app,lib:{waitUntil},fixtureRoot})=>{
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
        const fixture=await app.vault.create(fixtureRoot+'E2E-unrelated-note.md','Unrelated fixture');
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

  it('edits and archives a program without changing saved results, and protects the active program from deletion', async () => {
    const result=await run(async ({app,lib:{waitUntil},fixtureRoot})=>{
      const plugin=app.plugins.plugins['fitness-tracker'];
      const dirs={programsFolder:fixtureRoot+'E2E-editor/programs',resultsFolder:fixtureRoot+'E2E-editor/results',exercisesFolder:fixtureRoot+'E2E-editor/exercises'};
      for(const path of [fixtureRoot+'E2E-editor',dirs.programsFolder,dirs.resultsFolder]) await app.vault.createFolder(path);
      const workout={id:'day-1',title:'Original day',kind:'recovery',blocks:[]};
      const make=(id,title)=>({format:'fitness-plan',schemaVersion:1,id,version:1,title,days:[workout]});
      const original=make('editor-original','Editor original');
      const other=make('editor-other','Editor alternative');
      const fence=String.fromCharCode(96).repeat(3);
      const serialize=p=>['---','type: fitness-program','---','',fence+'fitness-plan',JSON.stringify(p,null,2),fence,''].join('\n');
      const originalFile=await app.vault.create(dirs.programsFolder+'/editor-original.md',serialize(original));
      await app.vault.create(dirs.programsFolder+'/editor-other.md',serialize(other));
      const session={format:'fitness-result',schemaVersion:1,id:'editor-history',programId:original.id,programVersion:1,workoutId:workout.id,workoutTitle:workout.title,occurredAt:new Date().toISOString(),status:'recovery',planSnapshot:workout};
      const resultText=['---','type: fitness-result','---','',fence+'fitness-result',JSON.stringify(session,null,2),fence,''].join('\n');
      const resultFile=await app.vault.create(dirs.resultsFolder+'/editor-history.md',resultText);
      Object.assign(plugin.settings,dirs,{language:'en',activeProgramId:original.id,programCycleStartDates:{},sameDayPolicy:'update'});
      await plugin.saveSettings();
      await plugin.openFitnessView();
      const view=app.workspace.getLeavesOfType('fitness-tracker-view')[0]?.view;
      await view.refresh();
      const root=()=>view.containerEl.querySelector('.fitness-root');
      const button=(container,text)=>[...container.querySelectorAll('button')].find(b=>b.textContent.trim()===text);
      const row=title=>[...root().querySelectorAll('.fitness-program-entry')].find(r=>r.querySelector('strong')?.textContent===title);
      button(root(),'Programs').click();
      await waitUntil({message:'Program rows missing',predicate:()=>Boolean(row('Editor original')&&row('Editor alternative'))});
      const activeProtected=button(row('Editor original'),'Remove').disabled;
      button(row('Editor original'),'Edit program').click();
      await waitUntil({message:'Editor did not open',predicate:()=>Boolean(document.querySelector('.fitness-editor-modal'))});
      const editor=document.querySelector('.fitness-editor-modal');
      const titleInput=editor.querySelector('input');
      titleInput.value='Editor revised';
      titleInput.dispatchEvent(new Event('input',{bubbles:true}));
      button(editor,'Save program').click();
      await waitUntil({message:'Updated program not shown',predicate:()=>Boolean(row('Editor revised'))});
      const updated=await app.vault.read(originalFile);
      const archive=app.vault.getMarkdownFiles().filter(f=>f.path.startsWith(dirs.programsFolder+'/_history/'));
      const archived=archive.length===1 && await app.vault.read(archive[0])===serialize(original);
      const updatedVersion=JSON.parse(updated.match(/\x60{3}fitness-plan\s*\n([\s\S]*?)\n\x60{3}/)[1]).version;
      button(row('Editor alternative'),'Make active').click();
      await waitUntil({message:'Active program not changed',predicate:()=>plugin.settings.activeProgramId===other.id && Boolean(row('Editor revised'))&&!button(row('Editor revised'),'Remove').disabled});
      button(row('Editor revised'),'Remove').click();
      await waitUntil({message:'Delete confirmation missing',predicate:()=>[...document.querySelectorAll('.modal')].some(m=>m.textContent.includes('Delete program'))});
      const modal=[...document.querySelectorAll('.modal')].find(m=>m.textContent.includes('Delete program'));
      // The harness owns a temporary vault on /tmp; GIO system trash may
      // refuse internal mounts. Exercise Obsidian's recoverable local trash
      // instead, without changing production behavior or a personal vault.
      if(typeof app.vault.getConfig!=='function'||typeof app.vault.setConfig!=='function')
        throw new Error('Test vault trash configuration API unavailable');
      const originalPath=originalFile.path;
      const previousTrash=app.vault.getConfig('trashOption');
      let trashed=false;
      try{
        await app.vault.setConfig('trashOption','local');
        if(app.vault.getConfig('trashOption')!=='local')throw new Error('Could not select vault-local trash');
        button(modal,'Remove').click();
        await waitUntil({message:'Program not removed',predicate:()=>!app.vault.getAbstractFileByPath(originalPath)&&!row('Editor revised')});
        const pending=['.trash'];
        while(pending.length&&!trashed){
          const trash=await app.vault.adapter.list(pending.pop());
          pending.push(...trash.folders);
          for(const path of trash.files){
            if(await app.vault.adapter.read(path)===updated){trashed=true;break;}
          }
        }
      }finally{
        await app.vault.setConfig('trashOption',previousTrash);
      }
      const intact=await app.vault.read(resultFile)===resultText;
      const archiveIntact=archive.length===1 && await app.vault.read(archive[0])===serialize(original);
      return {activeProtected,updatedVersion,archived,intact,archiveIntact,trashed,otherActive:plugin.settings.activeProgramId===other.id};
    });
    expect(result).toEqual({activeProtected:true,updatedVersion:2,archived:true,intact:true,archiveIntact:true,trashed:true,otherActive:true});
  });

  it('reviews AI Markdown before importing and never writes an unconfirmed draft', async () => {
    const result=await run(async ({app,lib:{waitUntil},fixtureRoot})=>{
      const plugin=app.plugins.plugins['fitness-tracker'];
      const dirs={programsFolder:fixtureRoot+'E2E-import/programs',resultsFolder:fixtureRoot+'E2E-import/results',exercisesFolder:fixtureRoot+'E2E-import/exercises',reportsFolder:fixtureRoot+'E2E-import/reports'};
      Object.assign(plugin.settings,dirs,{language:'en',activeProgramId:'',programCycleStartDates:{}});
      await plugin.saveSettings();
      await plugin.openFitnessView();
      const view=app.workspace.getLeavesOfType('fitness-tracker-view')[0]?.view;
      await view.refresh();
      const root=()=>view.containerEl.querySelector('.fitness-root');
      const button=(text,container=root())=>[...container.querySelectorAll('button')].find(b=>b.textContent.trim()===text);
      button('Work with AI',root().querySelector('.fitness-tabs')).click();
      await waitUntil({message:'AI navigation missing',predicate:()=>Boolean(root().querySelector('[data-ai-mode="import"]'))});
      root().querySelector('[data-ai-mode="import"]').click();
      await waitUntil({message:'AI form missing',predicate:()=>Boolean(button('Review response'))});
      const separate=!button('Prepare AI package')&&root().querySelector('[data-ai-mode="import"]').getAttribute('aria-pressed')==='true';
      const localizedFile=Boolean(button('Choose file'))&&root().querySelector('input[type=file]').hidden;
      if(root().querySelector('.fitness-ai-surface .fitness-surface-heading'))throw Error('Duplicate import heading');
      const program={format:'fitness-plan',schemaVersion:1,id:'review-fixture',version:1,title:'Imported fixture',days:[{id:'day-1',title:'Recovery',kind:'recovery',blocks:[]}]};
      const fence=String.fromCharCode(96).repeat(3);
      const responsePlan={program_id:program.id,version:1,name:program.title,workouts:[{workout_id:'day-1',name:'Strength',kind:'strength',blocks:[{id:'main',name:'Main',required:true,exercises:[{item_id:'item-1',exercise_id:'import-push',name:'Push-ups',sets:3,reps:8}]}]}]};
      const cards={exercises:[{exercise_id:'import-push',title:'Push-ups',description:'Technique from AI'}]};
      const markdown=['---','ft_type: fitness_exchange','ft_schema: 2','task: create','---','',fence+'fitness-plan',JSON.stringify(responsePlan,null,2),fence,'',fence+'fitness-exercises',JSON.stringify(cards,null,2),fence,'',fence+'fitness-report',JSON.stringify({title:'Optional report',body:'Not saved by default'}),fence,''].join('\n');
      const input=()=>[...root().querySelectorAll('textarea')].at(-1);
      const set=text=>{const el=input();el.value=text;el.dispatchEvent(new Event('input',{bubbles:true}));};
      const programs=()=>app.vault.getMarkdownFiles().filter(f=>f.path.startsWith(dirs.programsFolder+'/'));
      const transfer=new DataTransfer();
      transfer.items.add(new File([markdown],'response.md',{type:'text/markdown'}));
      root().querySelector('.fitness-ai-dropzone').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}));
      await waitUntil({message:'Dropped response not loaded',predicate:()=>input().value===markdown});
      const dropped=root().querySelector('.fitness-ai-source-name').textContent==='response.md';
      button('Review response').click();
      await waitUntil({message:'Review missing',predicate:()=>Boolean(root().querySelector('.fitness-review'))});
      const exercises=()=>app.vault.getMarkdownFiles().filter(f=>f.path.startsWith(dirs.exercisesFolder+'/'));
      const reports=()=>app.vault.getMarkdownFiles().filter(f=>f.path.startsWith(dirs.reportsFolder+'/'));
      const reportOptIn=root().querySelector('.fitness-ai-save-report');
      const noWrite=programs().length===0&&exercises().length===0&&reports().length===0&&reportOptIn&&!reportOptIn.checked;
      const reviewed=root().querySelector('.fitness-review').textContent.includes(program.title)&&!root().querySelector('.fitness-ai-source-disclosure').open&&root().querySelector('.fitness-ai-review-actions button:last-child').textContent.trim()==='Cancel';
      const group=root().querySelector('[data-review-group="aiNewCards"]');
      const compact=Boolean(group&&!group.open);
      group.open=true;
      const groupContent=group.textContent.includes('Push-ups')&&group.textContent.includes('Technique from AI')&&!!group.querySelector('.fitness-ai-technical')&&!group.querySelector('pre');
      button('Cancel',root().querySelector('.fitness-review')).click();
      const cancelled=!root().querySelector('.fitness-review')&&input().value===markdown&&programs().length===0&&root().querySelector('.fitness-ai-source-disclosure').open;
      button('Review response').click();
      await waitUntil({message:'Review after cancellation missing',predicate:()=>Boolean(root().querySelector('.fitness-review'))});
      const staleButton=button('Import',root().querySelector('.fitness-review'));
      root().querySelector('.fitness-ai-source-disclosure').open=true;
      set('invalid edited Markdown');
      staleButton.click();
      const invalidated=!root().querySelector('.fitness-review')&&programs().length===0&&exercises().length===0;
      button('Review response').click();
      await waitUntil({message:'Invalid draft was not reported',predicate:()=>[...document.querySelectorAll('.notice')].some(n=>n.textContent.includes('Invalid AI response'))});
      const invalidNoWrite=!root().querySelector('.fitness-review')&&programs().length===0&&exercises().length===0;
      set(markdown);
      button('Review response').click();
      await waitUntil({message:'Fresh review missing',predicate:()=>Boolean(root().querySelector('.fitness-review'))});
      const confirm=button('Import',root().querySelector('.fitness-review'));
      confirm.click();
      confirm.click();
      await waitUntil({message:'Confirmed import missing',predicate:()=>programs().length===1&&Boolean(root().querySelector('.fitness-program-entry'))});
      const data=await app.vault.read(programs()[0]);
      const restored=JSON.parse(data.match(/\x60{3}fitness-plan\s*\n([\s\S]*?)\n\x60{3}/)[1]);
      const cardText=await app.vault.read(exercises()[0]);
      return {separate,localizedFile,dropped,compact,groupContent,cancelled,noWrite,reviewed,invalidated,invalidNoWrite,imported:restored.id===program.id&&restored.title===program.title,count:programs().length,reportNotSaved:reports().length===0,card:exercises().length===1&&cardText.includes('Technique from AI')&&restored.days[0].blocks[0].exercises[0].exerciseId==='import-push'};
    });
    expect(result).toEqual({separate:true,localizedFile:true,dropped:true,compact:true,groupContent:true,cancelled:true,noWrite:true,reviewed:true,invalidated:true,invalidNoWrite:true,imported:true,count:1,reportNotSaved:true,card:true});
  });


  it('saves an explicitly confirmed AI report and opens the resulting Markdown note', async () => {
    const result=await run(async ({app,lib:{waitUntil},fixtureRoot})=>{
      const plugin=app.plugins.plugins['fitness-tracker'];
      const dirs={programsFolder:fixtureRoot+'E2E-reports/programs',resultsFolder:fixtureRoot+'E2E-reports/results',exercisesFolder:fixtureRoot+'E2E-reports/exercises',reportsFolder:fixtureRoot+'E2E-reports/reports'};
      Object.assign(plugin.settings,dirs,{language:'en',activeProgramId:'',programCycleStartDates:{}});
      await plugin.saveSettings();
      await plugin.openFitnessView();
      const view=app.workspace.getLeavesOfType('fitness-tracker-view')[0]?.view;
      await view.refresh();
      const root=()=>view.containerEl.querySelector('.fitness-root');
      const button=(text,container=root())=>[...container.querySelectorAll('button')].find(b=>b.textContent.trim()===text);
      const review=()=>root().querySelector('.fitness-review');
      const sourceDisclosure=()=>root().querySelector('.fitness-ai-source-disclosure');
      const saveButton=()=>button('Save report',review());
      const reports=()=>app.vault.getMarkdownFiles().filter(f=>f.path.startsWith(dirs.reportsFolder+'/'));
      button('Work with AI',root().querySelector('.fitness-tabs')).click();
      await waitUntil({message:'AI navigation missing',predicate:()=>Boolean(root().querySelector('[data-ai-mode="import"]'))});
      if(root().querySelector('[data-ai-mode="import"]').getAttribute('aria-pressed')!=='true')root().querySelector('[data-ai-mode="import"]').click();
      await waitUntil({message:'AI form missing',predicate:()=>Boolean(button('Review response'))});
      const fence=String.fromCharCode(96).repeat(3);
      const body='## Analysis\n\nSynthetic **recommendations**.\n\n- First\n- Second\n\n> Quoted text\n\n| Exercise | Sets |\n| --- | --- |\n| Push | 3 |\n';
      const markdown=['---','ft_type: fitness_exchange','ft_schema: 2','task: analyze','---','',fence+'fitness-report',JSON.stringify({title:'Test report',body}),fence,''].join('\n');
      const set=text=>{const el=root().querySelector('textarea');el.value=text;el.dispatchEvent(new Event('input',{bubbles:true}));};
      const check=async()=>{button('Review response').click();await waitUntil({message:'Report review missing',predicate:()=>Boolean(review())});};
      set(markdown);
      await check();
      const formatted=review().querySelector('.fitness-ai-report-markdown');
      const initial=!review().querySelector('.fitness-ai-save-report')&&!saveButton().disabled&&review().textContent.includes(dirs.reportsFolder)&&!sourceDisclosure().open&&reports().length===0;
      const enabled=formatted.querySelector('h4')?.textContent==='Analysis'&&formatted.querySelector('strong')?.textContent==='recommendations'&&formatted.querySelectorAll('li').length===2&&!!formatted.querySelector('blockquote')&&formatted.querySelector('table td')?.textContent==='Push'&&review().querySelector('.fitness-ai-review-actions button:last-child').textContent.trim()==='Cancel';
      button('Cancel',review()).click();
      const cancelled=!review()&&reports().length===0&&sourceDisclosure().open;
      const dangerous='<img src="https://invalid.invalid/no-request" onerror="alert(1)">\n\n![[private-note]]\n\n[link](https://invalid.invalid/)\n\n'+fence+'dataviewjs\nthrow Error("Never run");\n'+fence;
      set(markdown.replace(JSON.stringify({title:'Test report',body}),JSON.stringify({title:'Test report',body:dangerous})));
      await check();
      const inert=review().querySelector('.fitness-ai-report-markdown');
      const reset=!inert.querySelector('img,a,iframe,script,object,embed,svg,video,audio')&&inert.textContent.includes('<img src=')&&inert.textContent.includes('![[private-note]]')&&inert.querySelector('pre code')?.textContent.includes('Never run')&&reports().length===0;
      const stale=saveButton();
      sourceDisclosure().open=true;
      set(markdown);
      stale.click();
      const invalidated=!review()&&reports().length===0;
      plugin.settings.reportsFolder=dirs.programsFolder;
      await check();
      const unavailable=saveButton().disabled&&review().textContent.includes('Report storage is unavailable')&&getComputedStyle(saveButton()).backgroundColor!==getComputedStyle(button('Review response')).backgroundColor;
      button('Cancel',review()).click();
      plugin.settings.reportsFolder=dirs.reportsFolder;
      await check();
      const save=saveButton();save.click();save.click();
      await waitUntil({message:'Saved report confirmation missing',predicate:()=>reports().length===1&&Boolean(root().querySelector('.fitness-ai-report-saved'))});
      const saved=root().querySelector('.fitness-ai-report-saved');
      const path=reports()[0].path;
      const source=await app.vault.read(reports()[0]);
      const stillAi=root().querySelector('[data-ai-mode="import"]').getAttribute('aria-pressed')==='true'&&saved.textContent.includes(path)&&root().querySelector('textarea').value==='';
      const noOtherWrites=app.vault.getMarkdownFiles().filter(f=>Object.values(dirs).some(dir=>f.path.startsWith(dir+'/'))).length===1;
      button('Open note',saved).click();
      await waitUntil({message:'Saved note did not open',predicate:()=>app.workspace.getActiveFile()?.path===path});
      return {initial,enabled,cancelled,reset,invalidated,unavailable,stillAi,noOtherWrites,content:source.includes('type: fitness-ai-report')&&source.includes('task: analyze')&&source.endsWith(body),count:reports().length};
    });
    expect(result).toEqual({initial:true,enabled:true,cancelled:true,reset:true,invalidated:true,unavailable:true,stillAi:true,noOtherWrites:true,content:true,count:1});
  });


  it('reviews a real PNG and animated GIF from ZIP, cancels and imports deduplicated local images',async()=>{
    const result=await run(async ({app,lib:{waitUntil},fixtureRoot})=>{
      const plugin=app.plugins.plugins['fitness-tracker'];
      const dirs={programsFolder:fixtureRoot+'E2E-media/programs',resultsFolder:fixtureRoot+'E2E-media/results',exercisesFolder:fixtureRoot+'E2E-media/exercises',reportsFolder:fixtureRoot+'E2E-media/reports'};
      Object.assign(plugin.settings,dirs,{language:'en',activeProgramId:'',programCycleStartDates:{}});
      await plugin.saveSettings();await plugin.openFitnessView();
      const view=app.workspace.getLeavesOfType('fitness-tracker-view')[0].view;await view.refresh();
      const root=()=>view.containerEl.querySelector('.fitness-root');
      const button=(text,container=root())=>[...container.querySelectorAll('button')].find(b=>b.textContent.trim()===text);
      const review=()=>root().querySelector('.fitness-review');
      button('Work with AI',root().querySelector('.fitness-tabs')).click();
      await waitUntil({message:'AI navigation missing',predicate:()=>Boolean(root().querySelector('[data-ai-mode="import"]'))});
      if(root().querySelector('[data-ai-mode="import"]').getAttribute('aria-pressed')!=='true')root().querySelector('[data-ai-mode="import"]').click();
      await waitUntil({message:'AI form missing',predicate:()=>Boolean(button('Review response'))});
      const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
      const png=decode('iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEElEQVR4nGP8zwAFTDAGAwATKQED8NgHhAAAAABJRU5ErkJggg==');
      const gif=decode('R0lGODlhAwACAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAAAwACAAAIBgABCBwYEAAh+QQBCgABACwAAAAAAwACAIEAAP8AAAAAAAAAAAAIBgABCBwYEAA7');
      const encoder=new TextEncoder(),fence=String.fromCharCode(96).repeat(3);
      const card={exercise_id:'media-fixture',title:'Media fixture',image:'attachments/cover.png',description:'Technique\n\n![Step](attachments/step.png)\n\n![Animation](attachments/motion.gif)'};
      const response=['---','ft_type: fitness_exchange','ft_schema: 2','task: library','---',fence+'fitness-exercises',JSON.stringify({exercises:[card]}),fence,''].join('\n');
      function zip(entries){
        const local=[],central=[];let offset=0;
        for(const [name,bytes] of entries){
          let crc=0xffffffff;
          for(const b of bytes){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
          crc=(crc^0xffffffff)>>>0;
          const n=encoder.encode(name),l=new Uint8Array(30),c=new Uint8Array(46),lv=new DataView(l.buffer),cv=new DataView(c.buffer);
          lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint32(14,crc,true);lv.setUint32(18,bytes.length,true);lv.setUint32(22,bytes.length,true);lv.setUint16(26,n.length,true);
          cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint32(16,crc,true);cv.setUint32(20,bytes.length,true);cv.setUint32(24,bytes.length,true);cv.setUint16(28,n.length,true);cv.setUint32(42,offset,true);
          local.push(l,n,bytes);central.push(c,n);offset+=l.length+n.length+bytes.length;
        }
        const end=new Uint8Array(22),v=new DataView(end.buffer);
        v.setUint32(0,0x06054b50,true);v.setUint16(8,entries.length,true);v.setUint16(10,entries.length,true);
        v.setUint32(12,central.reduce((n,b)=>n+b.length,0),true);v.setUint32(16,offset,true);
        return new File([...local,...central,end],'response.zip',{type:'application/zip'});
      }
      const transfer=new DataTransfer();
      transfer.items.add(zip([['response.md',encoder.encode(response)],['attachments/cover.png',png],['attachments/step.png',png],['attachments/motion.gif',gif]]));
      root().querySelector('.fitness-ai-dropzone').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}));
      const files=()=>app.vault.getFiles().filter(f=>f.path.startsWith(dirs.exercisesFolder+'/'));
      const check=async()=>{button('Review response').click();await waitUntil({message:'ZIP review missing; check browser codec support',predicate:()=>Boolean(review())});};
      await check();
      const noWrite=files().length===0&&root().querySelector('.fitness-ai-source-name').textContent==='response.zip'&&!root().querySelector('.fitness-ai-source-disclosure').open;
      const group=root().querySelector('[data-review-group="aiNewCards"]');
      const details=review().querySelector('.fitness-ai-media-detail');
      if(group.open||details.querySelectorAll('img').length)throw new Error('Proposed thumbnails generated before group expansion');
      group.open=true;
      if(!details.open)throw new Error('Image comparison should be open when the card group expands');
      // Disclosure expansion, not viewport proximity, starts bounded previews.
      // Keep the original deadline and require actual decoded image dimensions.
      try{
        await waitUntil({message:'Static image previews missing',predicate:()=>[...details.querySelectorAll('img')].filter(i=>i.complete&&i.naturalWidth>0&&i.naturalHeight>0).length===3});
      }catch(error){
        const state=[...details.querySelectorAll('.fitness-ai-media-frame')].map(frame=>{
          const img=frame.querySelector('img');
          return img?{loading:img.loading,complete:img.complete,width:img.naturalWidth,height:img.naturalHeight,top:img.getBoundingClientRect().top}: {status:frame.textContent};
        });
        throw new Error(String(error)+'; preview state: '+JSON.stringify(state));
      }
      const previews=[...details.querySelectorAll('img')].every(i=>i.src.startsWith('data:image/png;base64,')&&i.loading==='eager'&&i.naturalWidth===3&&i.naturalHeight===2);
      details.querySelector('.fitness-ai-media-figure:last-child')?.scrollIntoView({block:'nearest'});
      details.querySelector('.fitness-ai-main-image-choice[value="keep"]').click();
      const omitted=review().querySelector('.fitness-ai-media-status').textContent.includes('Images: 2');
      const cancelLast=review().querySelector('.fitness-ai-review-actions button:last-child').textContent.trim()==='Cancel';
      button('Cancel',review()).click();
      const cancelled=!review()&&files().length===0&&root().querySelector('.fitness-ai-source-disclosure').open;
      await check();
      const save=button('Import',review());save.click();save.click();
      await waitUntil({message:'ZIP import did not complete',predicate:()=>files().length===3&&files().some(f=>f.path.endsWith('/media-fixture.md'))});
      const text=await app.vault.read(files().find(f=>f.path.endsWith('/media-fixture.md')));
      const stored=files().filter(f=>f.path.includes('/attachments/'));
      const cover=stored.find(f=>f.path.endsWith('.png')),motion=stored.find(f=>f.path.endsWith('.gif'));
      const persisted=!!cover&&!!motion&&text.includes('[['+cover.path+']]')&&text.includes('![Step](attachments/'+cover.name+')')&&text.includes('![Animation](attachments/'+motion.name+')');
      const exact=stored.length===2&&new Uint8Array(await app.vault.readBinary(cover)).every((b,i)=>b===png[i])&&new Uint8Array(await app.vault.readBinary(motion)).every((b,i)=>b===gif[i]);
      await waitUntil({message:'Library not restored',predicate:()=>!review()&&!!button('Work with AI',root().querySelector('.fitness-tabs'))});
      button('Work with AI',root().querySelector('.fitness-tabs')).click();
      await waitUntil({message:'AI navigation missing',predicate:()=>Boolean(root().querySelector('[data-ai-mode="import"]'))});
      if(root().querySelector('[data-ai-mode="import"]').getAttribute('aria-pressed')!=='true')root().querySelector('[data-ai-mode="import"]').click();
      await waitUntil({message:'AI form missing',predicate:()=>Boolean(button('Review response'))});
      const update={exercise_id:'media-fixture',operation:'update',image:'attachments/replacement.gif'};
      const markdown=['---','ft_type: fitness_exchange','ft_schema: 2','task: library','---',fence+'fitness-exercises',JSON.stringify({exercises:[update]}),fence,''].join('\n');
      const next=new DataTransfer();
      next.items.add(zip([['response.md',encoder.encode(markdown)],['attachments/replacement.gif',gif]]));
      root().querySelector('.fitness-ai-dropzone').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:next}));
      await check();
      const updateCard=review().querySelector('.fitness-ai-review-card');
      const updateDetails=updateCard.querySelector('.fitness-ai-media-detail');
      const apply=()=>button('Import',review());
      const keep=updateDetails.querySelector('.fitness-ai-main-image-choice[value="keep"]');
      const use=updateDetails.querySelector('.fitness-ai-main-image-choice[value="use"]');
      const technical=updateCard.querySelector('.fitness-ai-technical');
      const imageOnly=keep.checked&&!use.disabled&&apply().disabled&&!updateCard.querySelector('select')&&
        !technical.open&&!updateCard.querySelector('pre')&&updateCard.textContent.includes('Only the main image')&&updateDetails.open;
      await waitUntil({message:'Proposed replacement thumbnail missing',predicate:()=>[...updateDetails.querySelectorAll('img')].some(i=>i.src.startsWith('data:image/png;base64,')&&i.complete&&i.naturalWidth>0)});
      const proposedImage=[...updateDetails.querySelectorAll('img')].find(i=>i.src.startsWith('data:image/png;base64,'));
      const proposedButton=proposedImage.closest('button');
      const indicators=!!proposedButton.querySelector('.fitness-ai-media-enlarge svg')&&
        !!proposedButton.querySelector('.fitness-ai-media-animation svg')&&
        proposedButton.getAttribute('aria-label').includes('Animated image')&&
        [...updateDetails.querySelectorAll('.fitness-ai-media-open')].every(b=>b.querySelector('.fitness-ai-media-enlarge svg'));
      proposedButton.click();
      const modal=()=>document.querySelector('.fitness-ai-image-preview');
      await waitUntil({message:'Full image preview missing',predicate:()=>!!modal()?.querySelector('img')?.naturalWidth});
      const previewUrl=modal().querySelector('img').src;
      const previewBlob=await (await fetch(previewUrl)).blob();
      const fullPreview=previewUrl.startsWith('blob:')&&previewBlob.type==='image/gif'&&
        new Uint8Array(await previewBlob.arrayBuffer()).every((b,i)=>b===gif[i])&&previewBlob.size===gif.length&&files().length===3;
      button('Close',modal()).click();
      await waitUntil({message:'Image preview did not close',predicate:()=>!modal()?.isConnected});
      let revoked=false;try{await fetch(previewUrl);}catch{revoked=true;}
      const pane=root(),oldWidth=pane.style.width,oldMax=pane.style.maxWidth;
      const layout=[];
      try{
        for(const width of [720,390]){
          pane.style.width=width+'px';pane.style.maxWidth=width+'px';
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          const row=updateDetails.querySelector('.fitness-ai-image-option-row');
          const columns=getComputedStyle(row).gridTemplateColumns.split(/\s+/).length;
          const circle=keep.nextElementSibling;
          const bounds=circle.getBoundingClientRect();
          layout.push(columns===(pane.clientWidth>560?2:1)&&row.scrollWidth<=row.clientWidth+1&&
            circle.classList.contains('fitness-ai-radio-indicator')&&Math.abs(bounds.width-bounds.height)<=1&&bounds.width>=16&&
            getComputedStyle(keep).opacity==='0'&&getComputedStyle(circle,'::after').backgroundColor!=='rgba(0, 0, 0, 0)');
        }
      }finally{pane.style.width=oldWidth;pane.style.maxWidth=oldMax;}
      const adaptive=layout.every(Boolean);
      use.click();
      const useEnabled=!apply().disabled&&review().querySelector('.fitness-ai-selection-status').textContent.includes('Updated: 1');
      const selectedDot=use.nextElementSibling,unselectedDot=keep.nextElementSibling;
      const radioAppearance=use.checked&&!keep.checked&&
        getComputedStyle(selectedDot,'::after').backgroundColor!=='rgba(0, 0, 0, 0)'&&
        getComputedStyle(unselectedDot,'::after').backgroundColor==='rgba(0, 0, 0, 0)';
      const summaryValues=[...review().querySelectorAll('.fitness-ai-summary-value')].map(el=>el.textContent);
      const summaryPolish=summaryValues.length===3&&summaryValues[0]==='1'&&summaryValues[1]==='1'&&summaryValues[2].endsWith(' KiB')&&apply().textContent.trim()==='Import';
      keep.click();
      const keepRestored=apply().disabled&&files().length===3&&review().querySelector('.fitness-ai-selection-status').textContent.trim()==='No changes selected'&&review().querySelector('.fitness-ai-media-status').hidden;
      use.click();apply().click();
      const cardFile=files().find(f=>f.path.endsWith('/media-fixture.md'));
      await waitUntil({message:'Image-only update did not finish',predicate:()=>!review()&&button('Exercises',root().querySelector('.fitness-tabs'))?.getAttribute('aria-pressed')==='true'});
      const updated=await app.vault.read(cardFile);
      const unchangedDescription=updated.split(/\r?\n---\r?\n/)[1]===text.split(/\r?\n---\r?\n/)[1];
      const replacement=updated.includes('image:')&&updated.includes('[['+motion.path+']]')&&unchangedDescription&&files().length===3;
      button('Work with AI',root().querySelector('.fitness-tabs')).click();
      await waitUntil({message:'AI navigation missing',predicate:()=>Boolean(root().querySelector('[data-ai-mode="import"]'))});
      if(root().querySelector('[data-ai-mode="import"]').getAttribute('aria-pressed')!=='true')root().querySelector('[data-ai-mode="import"]').click();
      await waitUntil({message:'AI form missing',predicate:()=>Boolean(button('Review response'))});
      const identicalTransfer=new DataTransfer();
      identicalTransfer.items.add(zip([['response.md',encoder.encode(markdown)],['attachments/replacement.gif',gif]]));
      root().querySelector('.fitness-ai-dropzone').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:identicalTransfer}));
      await check();
      await waitUntil({message:'Exact current image not recognized',predicate:()=>review().querySelector('.fitness-ai-identical')?.textContent.includes('already in use')});
      const identical=apply().disabled&&review().querySelector('.fitness-ai-image-options').hidden&&
        review().querySelector('.fitness-ai-main-image-choice[value="use"]').disabled&&files().length===3&&await app.vault.read(cardFile)===updated;
      await waitUntil({message:'Current animated image marker missing',predicate:()=>!!review().querySelector('.fitness-ai-media-figure:not([hidden]) .fitness-ai-media-animation svg')});
      button('Cancel',review()).click();
      return {noWrite,previews,omitted,cancelLast,cancelled,persisted,exact,imageOnly,useEnabled,keepRestored,replacement,fullPreview,revoked,adaptive,identical,indicators,radioAppearance,summaryPolish,count:files().length};
    });
    expect(result).toEqual({noWrite:true,previews:true,omitted:true,cancelLast:true,cancelled:true,persisted:true,exact:true,imageOnly:true,useEnabled:true,keepRestored:true,replacement:true,fullPreview:true,revoked:true,adaptive:true,identical:true,indicators:true,radioAppearance:true,summaryPolish:true,count:3});
  });

  it('downloads actual AI ZIPs locally and consumes health consent once', async () => {
    await withOwnedDownloads(async download=>{
      await run(async ({app,lib:{waitUntil},fixtureRoot})=>{
        const plugin=app.plugins.plugins['fitness-tracker'];
        Object.assign(plugin.settings,{
          language:'en',programsFolder:fixtureRoot+'E2E-export/programs',resultsFolder:fixtureRoot+'E2E-export/results',
          exercisesFolder:fixtureRoot+'E2E-export/exercises',activeProgramId:'',programCycleStartDates:{},
          aiContext:{goal:'SYNTHETIC_E2E_GOAL',experience:'',equipment:'',schedule:'',preferences:'',health:'SYNTHETIC_E2E_HEALTH'}
        });
        await plugin.saveSettings();
        await plugin.openFitnessView();
        const view=app.workspace.getLeavesOfType('fitness-tracker-view')[0]?.view;
        await view.refresh();
        const root=()=>view.containerEl.querySelector('.fitness-root');
        const tab=[...root().querySelectorAll('.fitness-tabs button')].find(b=>b.textContent.trim()==='Work with AI');
        if(!tab)throw Error('AI tab missing');
        tab.click();
        await waitUntil({message:'AI navigation missing',predicate:()=>Boolean(root().querySelector('[data-ai-mode="export"]'))});
        root().querySelector('[data-ai-mode="export"]').click();
        await waitUntil({message:'Export form missing',predicate:()=>[...root().querySelectorAll('button')].some(b=>b.textContent.trim()==='Prepare AI package')});
        if(root().querySelector('.fitness-ai-dropzone'))throw Error('Import panel should be hidden');
        if(root().querySelector('.fitness-ai-surface .fitness-surface-heading'))throw Error('Duplicate export heading');
        if(!root().querySelector('.fitness-ai-inventory summary').textContent.includes('Archive contents'))throw Error('Archive label missing');
        if(root().querySelector('.fitness-ai-inventory details').open)throw Error('Archive contents must be collapsed initially');
        const groups=[...root().querySelectorAll('.fitness-ai-export-group > .fitness-ai-export-section')];
        if(groups.length!==4||!groups.every(section=>section.querySelector('.fitness-ai-export-title')&&section.querySelector('.fitness-action-icon svg')))
          throw Error('Compact export groups missing');
        const actions=root().querySelector('.fitness-ai-export-actions');
        if(!actions?.querySelector('button')||getComputedStyle(actions).justifyContent!=='flex-end')throw Error('Export action not right aligned');
        if(root().querySelector('.fitness-ai-export-prompt textarea')?.rows!==2)throw Error('Compact prompt missing');
        const fields=()=>[root().querySelector('.fitness-ai-profile'),root().querySelector('.fitness-ai-health')].filter(Boolean);
        if(fields().length!==2)throw Error('Expected two consent fields');
        const pane=root(),oldWidth=pane.style.width,oldMax=pane.style.maxWidth;
        try{
          for(const width of [720,390]){
            pane.style.width=width+'px';pane.style.maxWidth=width+'px';
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
            const wide=pane.clientWidth>560;
            const row=pane.querySelector('.fitness-ai-export-profile-row');
            const [profile,health]=fields();
            const p=profile.closest('label').getBoundingClientRect(),h=health.closest('label').getBoundingClientRect();
            const group=pane.querySelector('.fitness-ai-export-group');
            const footer=pane.querySelector('.fitness-ai-export-footer');
            const details=pane.querySelector('.fitness-ai-inventory details').getBoundingClientRect();
            const action=actions.getBoundingClientRect();
            const columns=getComputedStyle(row).gridTemplateColumns.split(/\s+/).length;
            const flat=getComputedStyle(group).backgroundColor==='rgba(0, 0, 0, 0)'&&getComputedStyle(group).borderTopWidth==='0px';
            const checkFirst=[...group.querySelectorAll('.fitness-ai-export-primary')].every(label=>label.firstElementChild?.matches('input[type="checkbox"]'));
            const primaryIcons=[...group.querySelectorAll('.fitness-ai-export-primary > .fitness-action-icon,.fitness-ai-export-library-row .fitness-ai-export-title > .fitness-action-icon')];
            if(primaryIcons.length!==4||primaryIcons.some(icon=>Math.abs(icon.getBoundingClientRect().left-primaryIcons[0].getBoundingClientRect().left)>2))
              throw Error('Export section icons are not aligned');
            const archiveSummary=pane.querySelector('.fitness-ai-inventory summary');
            if(getComputedStyle(archiveSummary,'::after').order!=='-1')throw Error('Archive disclosure arrow should precede its label');
            const compactSelects=[...pane.querySelectorAll('.fitness-ai-export-compact select')].every(select=>getComputedStyle(select).borderTopWidth==='0px');
            if(!flat||!checkFirst||!compactSelects||columns!==(wide?2:1)||group.scrollWidth>group.clientWidth+1||footer.scrollWidth>footer.clientWidth+1)
              throw Error('Export design differs from shared compact controls at '+pane.clientWidth);
            if(wide?(Math.abs((p.top+p.bottom)/2-(h.top+h.bottom)/2)>2||h.left<p.right-1||Math.abs(details.top-action.top)>2):(h.top<p.bottom-1||action.top<details.bottom-1))
              throw Error('Profile consent or export footer does not adapt at '+pane.clientWidth);
          }
        }finally{pane.style.width=oldWidth;pane.style.maxWidth=oldMax;}
        // Explicitly initialize the view even if an earlier test selected a mode.
        const selects=[...root().querySelectorAll('select')];
        selects[0].value='update';selects[0].dispatchEvent(new Event('change',{bubbles:true}));
        const requiredProgram=root().querySelector('.fitness-ai-program-check');
        const requiredLabel=requiredProgram.closest('label');
        const requiredNote=requiredLabel.querySelector('.fitness-ai-export-required-note');
        if(!requiredProgram.checked||!requiredProgram.disabled||requiredProgram.getAttribute('aria-label')!=='Selected program (required)'||requiredNote?.textContent!=='Required'||
          requiredLabel.querySelector('strong')?.textContent!=='Selected program'||getComputedStyle(requiredNote).fontWeight!=='400')
          throw Error('Required program not indicated separately');
        const programRow=root().querySelector('.fitness-ai-export-program-row');
        if(!programRow?.querySelector('select[aria-label]')||!programRow.querySelector('.fitness-ai-export-captionless'))
          throw Error('Program selector should share the row and retain an accessible label');
        const historyRow=[...root().querySelectorAll('.fitness-ai-export-section')].at(-1);
        const historyFields=historyRow.querySelector('.fitness-ai-export-history-fields');
        if(!historyFields||[...historyFields.querySelectorAll('select')].length!==2||[...historyFields.querySelectorAll('select')].some(s=>!s.getAttribute('aria-label')))
          throw Error('History selectors must retain their accessible labels');
        selects[0].value='create';selects[0].dispatchEvent(new Event('change',{bubbles:true}));
        await waitUntil({message:'Create mode missing',predicate:()=>root().querySelectorAll('select')[0]?.value==='create'});
        const [profile,health]=fields();
        if(profile.checked)profile.click();
        if(health.checked||!health.disabled)throw Error('Health consent should be off without profile');
        const images=()=>root().querySelector('.fitness-ai-export-images');
        const status=()=>root().querySelector('.fitness-ai-export-media-status');
        const summary=()=>root().querySelector('.fitness-ai-export-summary');
        images().click();
        await waitUntil({message:'Empty image inventory missing',predicate:()=>!!status()?.textContent.includes('Files: 0')});
        if(status().querySelector('.fitness-ai-export-media-omitted'))throw Error('Zero omitted references should be hidden');
        if(!summary().textContent.includes('Documents: 4')||!summary().textContent.includes('Images: 0'))throw Error('Empty image summary missing');
        images().click();
        if(status()||summary().textContent.includes('Images:'))throw Error('Disabled image summary should be removed');
      });

      const trigger=(consent)=>run(async ({app,lib:{waitUntil},consent})=>{
        const view=app.workspace.getLeavesOfType('fitness-tracker-view')[0]?.view;
        const root=()=>view.containerEl.querySelector('.fitness-root');
        const button=()=>[...root().querySelectorAll('button')].find(b=>b.textContent.trim()==='Prepare AI package');
        const fields=()=>[root().querySelector('.fitness-ai-profile'),root().querySelector('.fitness-ai-health')].filter(Boolean);
        await waitUntil({message:'Export button not ready',predicate:()=>button()&&!button().disabled&&fields().length===2});
        const [profile,health]=fields();
        if(consent==='both'){
          if(!profile.checked)profile.click();
          if(health.disabled)throw Error('Health option not enabled');
          if(!health.checked)health.click();
        }else if(consent==='repeat'){
          if(!profile.checked||health.checked)throw Error('Health consent was not consumed');
        }else if(profile.checked||health.checked)throw Error('Unexpected default consent');
        const before=button();
        before.click();
        await waitUntil({message:'Export did not finish',predicate:()=>button()&&button()!==before&&!button().disabled});
        if(fields()[1].checked)throw Error('Health consent remained enabled after export');
      },{consent});
      const first=readExportedZip(await download(()=>trigger('none'),'fitness-ai-package-en.zip'));
      expect([...first.keys()]).toEqual(['ai-request.md','format-spec.md','example-response.md','exercise-library.md']);
      expect([...first.values()].join('\n')).not.toContain('SYNTHETIC_E2E_');
      const second=readExportedZip(await download(()=>trigger('both'),'fitness-ai-package-en.zip'));
      expect([...second.keys()]).toEqual(['ai-request.md','format-spec.md','example-response.md','ai-context.md','exercise-library.md']);
      expect(second.get('ai-context.md')).toContain('SYNTHETIC_E2E_GOAL');
      expect(second.get('ai-context.md')).toContain('SYNTHETIC_E2E_HEALTH');
      const third=readExportedZip(await download(()=>trigger('repeat'),'fitness-ai-package-en.zip'));
      expect([...third.keys()]).toEqual([...second.keys()]);
      expect(third.get('ai-context.md')).toContain('SYNTHETIC_E2E_GOAL');
      expect([...third.values()].join('\n')).not.toContain('SYNTHETIC_E2E_HEALTH');
    });
  },60000);

  it('exports opted-in exercise images in actual downloaded ZIPs without modifying the vault',async()=>{
    const png64='iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEElEQVR4nGP8zwAFTDAGAwATKQED8NgHhAAAAABJRU5ErkJggg==';
    const gif64='R0lGODlhAwACAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAAAwACAAAIBgABCBwYEAAh+QQBCgABACwAAAAAAwACAIEAAP8AAAAAAAAAAAAIBgABCBwYEAA7';
    const base=fixtureRoot+'E2E-media-export';
    const markdown=[
      '---','type: fitness-exercise','schema_version: 1','exercise_id: export-media',
      'title: Export fixture','image: "[['+base+'/exercises/attachments/cover.png]]"','---','',
      '## EXPORT_TECHNIQUE_SENTINEL','',
      '![[attachments/cover-copy.png|Cover]]','',
      '![Motion](../shared/motion.gif)','',
      '![[attachments/missing.png]]','',
      '![Remote](https://example.invalid/never-fetch.png)','',
      '![[attachments/unsupported.svg]]',''
    ].join('\n');
    const original=await run(async ({app,lib:{waitUntil},base,markdown,png64,gif64})=>{
      const plugin=app.plugins.plugins['fitness-tracker'];
      const dirs={programsFolder:base+'/programs',resultsFolder:base+'/results',exercisesFolder:base+'/exercises',reportsFolder:base+'/reports'};
      for(const path of [base,dirs.exercisesFolder,dirs.exercisesFolder+'/attachments',base+'/shared',base+'/private'])await app.vault.createFolder(path);
      const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer;
      await app.vault.createBinary(dirs.exercisesFolder+'/attachments/cover.png',bytes(png64));
      await app.vault.createBinary(dirs.exercisesFolder+'/attachments/cover-copy.png',bytes(png64));
      await app.vault.createBinary(base+'/shared/motion.gif',bytes(gif64));
      await app.vault.createBinary(base+'/private/unrelated.png',bytes(png64));
      await app.vault.create(dirs.exercisesFolder+'/attachments/unsupported.svg','<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>');
      const note=await app.vault.create(dirs.exercisesFolder+'/export-media.md',markdown);
      Object.assign(plugin.settings,dirs,{language:'en',activeProgramId:'',programCycleStartDates:{}});
      await plugin.saveSettings();await plugin.openFitnessView();
      const view=app.workspace.getLeavesOfType('fitness-tracker-view')[0]?.view;
      await view.refresh();
      const root=()=>view.containerEl.querySelector('.fitness-root');
      const button=()=>[...root().querySelectorAll('button')].find(b=>b.textContent.trim()==='Prepare AI package');
      const change=(select,value)=>{select.value=value;select.dispatchEvent(new Event('change',{bubbles:true}));};
      [...root().querySelectorAll('.fitness-tabs button')].find(b=>b.textContent.trim()==='Work with AI').click();
      await waitUntil({message:'AI export navigation missing',predicate:()=>!!root().querySelector('[data-ai-mode="export"]')});
      root().querySelector('[data-ai-mode="export"]').click();
      await waitUntil({message:'Media export form missing',predicate:()=>!!button()});
      change(root().querySelectorAll('select')[0],'library');
      const language=root().querySelectorAll('select')[1];change(language,'en');
      const images=()=>root().querySelector('.fitness-ai-export-images');
      const level=()=>root().querySelector('select[aria-label="Exercise library context"]');
      if(!images()||images().checked||images().disabled)throw Error('Images must be off by default with a selected library');
      // Switching to no library clears the option, even if preparation started.
      images().click();change(level(),'none');
      if(!images().disabled||images().checked||root().querySelector('.fitness-ai-export-media-status'))throw Error('No-library consent must be cleared');
      change(level(),'short');
      if(images().checked||images().disabled)throw Error('Image consent must not carry over');
      return {text:await app.vault.read(note),paths:app.vault.getFiles().filter(f=>f.path.startsWith(base+'/')).map(f=>f.path).sort()};
    },{base,markdown,png64,gif64});

    await withOwnedDownloads(async download=>{
      const expectedSize=((Buffer.from(png64,'base64').length+Buffer.from(gif64,'base64').length)/1024).toFixed(1)+' KiB';
      const trigger=(level,include)=>run(async ({app,lib:{waitUntil},level,include,expectedSize})=>{
        const view=app.workspace.getLeavesOfType('fitness-tracker-view')[0]?.view;
        const root=()=>view.containerEl.querySelector('.fitness-root');
        const button=()=>[...root().querySelectorAll('button')].find(b=>b.textContent.trim()==='Prepare AI package');
        const images=()=>root().querySelector('.fitness-ai-export-images');
        const status=()=>root().querySelector('.fitness-ai-export-media-status');
        const selector=()=>root().querySelector('select[aria-label="Exercise library context"]');
        await waitUntil({message:'Export form not restored',predicate:()=>!!selector()&&!!button()&&!button().disabled});
        if(images().checked)throw Error('Image consent must reset after export');
        selector().value=level;selector().dispatchEvent(new Event('change',{bubbles:true}));
        if(include){
          images().click();
          if(!button().disabled)throw Error('Export must wait for actual preparation');
          await waitUntil({message:'Prepared attachment inventory missing',predicate:()=>!button().disabled&&!!status()?.textContent.includes('Files: 2')});
          const info=status().textContent;
          if(!info.includes('Omitted image references: 3')||!info.includes(expectedSize)||!status().closest('.fitness-ai-export-media'))throw Error('Unexpected image inventory: '+info);
          const summary=root().querySelector('.fitness-ai-export-summary');
          const values=[...summary.querySelectorAll('.fitness-ai-summary-value')].map(el=>el.textContent);
          if(values.join('|')!==['4','2',expectedSize].join('|')||!summary.textContent.includes('Documents: 4')||!summary.textContent.includes('Images: 2'))
            throw Error('Unexpected compact export totals: '+summary.textContent);
          const pane=root(),oldWidth=pane.style.width,oldMax=pane.style.maxWidth;
          try{
            for(const width of [720,390]){
              pane.style.width=width+'px';pane.style.maxWidth=width+'px';
              await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
              const library=pane.querySelector('.fitness-ai-export-library-row > .fitness-field');
              const group=pane.querySelector('.fitness-ai-export-group');
              const columns=getComputedStyle(library).gridTemplateColumns.split(/\s+/).length;
              if(columns!==(pane.clientWidth>560?2:1)||group.scrollWidth>group.clientWidth+1||summary.scrollWidth>summary.clientWidth+1)
                throw Error('Export layout overflow or wrong columns at '+pane.clientWidth);
            }
          }finally{pane.style.width=oldWidth;pane.style.maxWidth=oldMax;}
          const inventory=root().querySelector('.fitness-ai-inventory details');
          inventory.open=true;
          const listed=[...inventory.querySelectorAll('li')].map(li=>li.textContent);
          if(listed.length!==6||!listed.includes('attachments/image-0001.png')||!listed.includes('attachments/image-0002.gif')||
            inventory.querySelector('summary').textContent.trim()!=='Archive contents (6)')throw Error('Prepared files or total not listed');
        }else if(images().checked||status()||root().querySelector('.fitness-ai-export-summary').textContent.includes('Images:'))throw Error('Text-only export should not prepare image files');
        const before=button();before.click();
        await waitUntil({message:'Media export did not finish',predicate:()=>!!button()&&button()!==before&&!button().disabled});
        if(images().checked)throw Error('Image consent was not consumed');
      },{level,include,expectedSize});
      const files=['ai-request.md','format-spec.md','example-response.md','exercise-library.md'];
      const expected=[...files,'attachments/image-0001.png','attachments/image-0002.gif'];
      const short=readExportedZip(await download(()=>trigger('short',true),'fitness-ai-package-en.zip'),{allowMedia:true});
      const full=readExportedZip(await download(()=>trigger('full',true),'fitness-ai-package-en.zip'),{allowMedia:true});
      for(const archive of [short,full]){
        expect([...archive.keys()]).toEqual(expected);
        expect(archive.get('attachments/image-0001.png')).toEqual(Buffer.from(png64,'base64'));
        expect(archive.get('attachments/image-0002.gif')).toEqual(Buffer.from(gif64,'base64'));
        const request=archive.get('ai-request.md');
        expect(request).toContain('attachments/image-0001.png');
        expect(request).toContain('attachments/image-0002.gif');
        expect(archive.get('exercise-library.md')).not.toContain(base+'/');
      }
      expect(short.get('exercise-library.md')).toContain('additional_images:');
      expect(short.get('exercise-library.md')).not.toContain('EXPORT_TECHNIQUE_SENTINEL');
      expect(full.get('exercise-library.md')).toContain('EXPORT_TECHNIQUE_SENTINEL');
      expect(full.get('exercise-library.md')).toContain('![Cover](attachments/image-0001.png)');
      expect(full.get('exercise-library.md')).toContain('![Motion](attachments/image-0002.gif)');
      expect(full.get('exercise-library.md')).toContain('[Image omitted: Remote]');
      expect(full.get('exercise-library.md')).not.toContain('never-fetch.png');
      const plain=readExportedZip(await download(()=>trigger('short',false),'fitness-ai-package-en.zip'));
      expect([...plain.keys()]).toEqual(files);
      expect(plain.get('exercise-library.md')).not.toContain('additional_images:');
      expect(plain.get('exercise-library.md')).not.toContain('image:');
    });
    const after=await run(async ({app,base})=>{
      const note=app.vault.getAbstractFileByPath(base+'/exercises/export-media.md');
      return {text:await app.vault.read(note),paths:app.vault.getFiles().filter(f=>f.path.startsWith(base+'/')).map(f=>f.path).sort()};
    },{base});
    expect(after).toEqual(original);
    expect(after.text).toBe(markdown);
  },90000);

  it('navigates native settings pages and preserves validation and persistence', async () => {
    const result=await run(async ({app,lib:{waitUntil},fixtureRoot})=>{
      const plugin=app.plugins.plugins['fitness-tracker'];
      plugin.settings.language='en';
      await plugin.saveSettings();
      const before=plugin.settings.resultsFolder;
      const previousPolicy=plugin.settings.sameDayPolicy;
      const previousEquipmentFolder=plugin.settings.equipmentFolder;
      const previousContext=plugin.settings.aiContext,previousMigrated=plugin.settings.profileMigrated;
      const profilePath='Fitness/profile/profile.md';
      const hadProfile=!!app.vault.getAbstractFileByPath(profilePath);
      // Obsidian keeps outgoing and incoming settings pages in the DOM during
      // native slide transitions. A nonempty client rect does not mean a page
      // is ready for interaction (observed in Obsidian 1.13.4).
      const visible=el=>!!el&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden';
      const modal=()=>[...document.querySelectorAll('.modal.mod-settings')].find(visible);
      const rows=()=>[...(modal()?.querySelectorAll('.setting-item')??[])].filter(visible);
      const namedRows=name=>rows().filter(row=>row.querySelector('.setting-item-name')?.textContent.trim()===name);
      const named=name=>namedRows(name)[0];
      const inputRows=()=>rows().filter(row=>row.querySelector('input,select'));
      const homeNames=['General','Profile','Equipment','Equipment catalog','AI settings','Storage'];
      const hittable=el=>{
        if(!visible(el))return false;
        const rect=el.getBoundingClientRect();
        const hit=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);
        return !!hit&&el.contains(hit);
      };
      const label=el=>[el.getAttribute('aria-label'),el.getAttribute('title'),el.getAttribute('data-tooltip')].filter(Boolean).join(' ');
      const enabled=el=>visible(el)&&!el.disabled&&el.getAttribute('aria-disabled')!=='true';
      // Only the test harness inspects Obsidian's rendered navigation DOM.
      const backs=()=>{
        const root=modal();
        if(!root)return [];
        const native=[...root.querySelectorAll('.setting-page-back-button')].filter(visible);
        if(native.length)return native;
        const controls=[...root.querySelectorAll('button,.clickable-icon,[role="button"]')].filter(el=>visible(el)&&el.closest('.vertical-tab-content,.settings-content,.setting-page,.setting-page-header'));
        return controls.filter(el=>/^(?:back\b|go back\b|navigate back\b)/i.test(label(el).trim())||el.querySelector('svg.lucide-arrow-left,svg.lucide-chevron-left'));
      };
      const transitioning=()=>[...(modal()?.querySelectorAll('.setting-page,.vertical-tab-content,.vertical-tab-content-container')??[])]
        .some(el=>el.getAnimations().some(animation=>animation.pending||animation.playState==='running'));
      const atHome=()=>homeNames.every(name=>namedRows(name).length===1)&&backs().length===0&&!transitioning()&&homeNames.some(name=>hittable(named(name)));
      const atSubpage=()=>{
        const candidates=backs();
        return homeNames.every(name=>!named(name))&&candidates.length===1&&enabled(candidates[0])&&hittable(candidates[0])&&!transitioning();
      };
      const describe=el=>{
        const rect=el.getBoundingClientRect();
        return {label:label(el),className:el.className,hit:hittable(el),rect:[rect.left,rect.top,rect.width,rect.height]};
      };
      const state=()=>JSON.stringify({
        rows:rows().map(el=>el.querySelector('.setting-item-name')?.textContent.trim()),
        backs:backs().map(describe),transitioning:transitioning()
      });
      const waitForNavigation=async(message,predicate)=>{
        try{
          await waitUntil({message,predicate});
        }catch(error){
          throw Error(message+'; settings state: '+state(),{cause:error});
        }
      };
      const open=async name=>{
        await waitForNavigation('Settings home not ready before '+name,atHome);
        const row=named(name);
        row.scrollIntoView({block:'nearest'});
        await waitForNavigation('Settings destination not reachable: '+name,()=>atHome()&&hittable(named(name)));
        named(name).click();
        await waitForNavigation('Settings subpage not ready: '+name,atSubpage);
      };
      const back=async()=>{
        await waitForNavigation('Native settings Back control not ready',atSubpage);
        const beforeBack=state();
        backs()[0].click();
        await waitForNavigation('Native settings home not restored; before click: '+beforeBack,atHome);
      };
      const change=(input,value)=>{input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));};
      // Observe public keymap calls while exercising one dropdown at a time.
      // Whether Escape on a *closed* native select navigates back is up to
      // Obsidian and can depend on focus/version. The invariant is that the
      // exact temporary scope is popped and native settings stay usable.
      const withDropdownScope=async(name,interaction)=>{
        const keymap=app.keymap;
        const pushed=[],popped=[];
        const originalPush=keymap.pushScope,originalPop=keymap.popScope;
        const pushDescriptor=Object.getOwnPropertyDescriptor(keymap,'pushScope');
        const popDescriptor=Object.getOwnPropertyDescriptor(keymap,'popScope');
        let ownedScope;
        const assertOpened=()=>{
          const popup=document.querySelector('.fitness-select-popup');
          // The dropdown pushes its scope after constructing the popup and
          // before focusing it. Ignore unrelated host focus/navigation scopes.
          ownedScope=popup&&pushed.find(entry=>entry.popupId===popup.id)?.scope;
          if(!ownedScope||popped.includes(ownedScope))
            throw Error(name+' dropdown scope was not active: '+JSON.stringify({pushed:pushed.length,popped:popped.length}));
        };
        try{
          keymap.pushScope=function(scope){
            const popupId=document.querySelector('.fitness-select-popup.is-positioned')?.id;
            const result=originalPush.call(this,scope);pushed.push({scope,popupId});return result;
          };
          keymap.popScope=function(scope){const result=originalPop.call(this,scope);popped.push(scope);return result;};
          const result=await interaction(assertOpened);
          if(!ownedScope||popped.filter(scope=>scope===ownedScope).length!==1)
            throw Error(name+' dropdown scope was not released: '+JSON.stringify({
              pushed:pushed.length,popped:popped.length,ownedScopeReleased:popped.includes(ownedScope)
            }));
          return result;
        }finally{
          if(pushDescriptor)Object.defineProperty(keymap,'pushScope',pushDescriptor);else delete keymap.pushScope;
          if(popDescriptor)Object.defineProperty(keymap,'popScope',popDescriptor);else delete keymap.popScope;
        }
      };
      try{
        app.setting.open();
        await app.setting.openTabById('fitness-tracker');
        await waitForNavigation('Fitness Tracker settings home missing',atHome);
        const separated=!named('Interface language')&&!named('Results');
        await open('General');
        await waitUntil({message:'General settings missing',predicate:()=>!!named('Interface language')});
        const policy=inputRows().map(row=>row.querySelector('select')).find(select=>select&&[...select.options].some(option=>option.value==='update')&&[...select.options].some(option=>option.value==='create'));
        if(!policy)throw Error('General controls not rendered');
        const nextPolicy=previousPolicy==='create'?'update':'create';
        if(!policy.classList.contains('fitness-styled-select'))throw Error('General dropdown not enhanced');
        await withDropdownScope('Same-day policy',async assertOpened=>{
          policy.dispatchEvent(new PointerEvent('pointerdown',{button:0,bubbles:true,cancelable:true}));
          const policyPopup=document.querySelector('.fitness-select-popup');
          const policyOption=[...policy.options].findIndex(option=>option.value===nextPolicy);
          const policyRow=policyPopup?.querySelectorAll('[role="option"]')[policyOption];
          if(!policyRow)throw Error('Styled general dropdown did not open');
          assertOpened();
          policyRow.click();
          await waitUntil({message:'Dropdown not saved',predicate:()=>plugin.settings.sameDayPolicy===nextPolicy&&!document.querySelector('.fitness-select-popup')});
        });
        await back();
        const pages=[];
        if(hadProfile)throw Error('Profile test requires a fresh isolated vault');
        plugin.settings.aiContext={goal:'',experience:'',equipment:'',schedule:'',preferences:'',health:''};
        plugin.settings.profileMigrated=false;
        await open('Profile');
        const field=label=>[...document.querySelectorAll('.fitness-profile-form [aria-label="'+label+'"]')].find(visible);
        const action=label=>[...document.querySelectorAll('.fitness-profile-form button')].find(button=>button.textContent.trim()===label&&visible(button));
        await waitUntil({message:'Empty profile editor missing',predicate:()=>!!field('Name')});
        const emptyForm=field('Name').closest('.fitness-profile-form');
        // Test the three profile fields by their accessible labels rather than
        // assuming every incidental select in the native settings DOM is ours.
        const dropdownLabels=['Sex','Priority goal','Training level'];
        const profileDropdowns=dropdownLabels.map(name=>field(name));
        const profileDropdownsStyled=profileDropdowns.every(select=>select?.tagName==='SELECT'&&select.classList.contains('fitness-styled-select'));
        const initialState={
          saveDisabled:action('Save').disabled,cancelDisabled:action('Cancel').disabled,
          priorityDisabled:field('Priority goal').disabled,noticeAbsent:!emptyForm.querySelector('.fitness-profile-notice')
        };
        const initiallyClean=Object.values(initialState).every(Boolean);
        if(!initiallyClean||!profileDropdownsStyled)throw Error('Initial profile state: '+JSON.stringify({
          ...initialState,dropdowns:profileDropdowns.map((select,index)=>({
            name:dropdownLabels[index],tag:select?.tagName,cls:select?.className,disabled:select?.disabled,options:select?.options?.length
          })),allSelects:[...emptyForm.querySelectorAll('select')].map(select=>({label:select.getAttribute('aria-label'),cls:select.className}))
        }));
        const keyboardOpen=select=>select.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',code:'ArrowDown',bubbles:true,cancelable:true}));
        keyboardOpen(field('Priority goal'));
        const disabledDropdownBlocked=!document.querySelector('.fitness-select-popup');
        const openProfileDropdown=async name=>{
          const select=field(name);
          select.scrollIntoView({block:'center'});
          await waitUntil({message:'Profile dropdown not reachable: '+name,predicate:()=>hittable(select)});
          keyboardOpen(select);
          const popup=document.querySelector('.fitness-select-popup');
          if(!popup||select.getAttribute('aria-expanded')!=='true'||popup.id!==select.getAttribute('aria-controls'))
            throw Error('Profile dropdown did not open: '+name+'; '+JSON.stringify(describe(select)));
          return {select,popup};
        };
        const profileDropdownCancelled=await withDropdownScope('Profile Escape',async assertOpened=>{
          const {select,popup}=await openProfileDropdown('Sex');
          const originalSex=select.value;
          assertOpened();
          popup.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true,cancelable:true}));
          await waitForNavigation('Escape must close the dropdown, not the profile page',()=>atSubpage()&&
            select.isConnected&&field('Sex')===select&&!document.querySelector('.fitness-select-popup'));
          return select.value===originalSex&&action('Save').disabled&&action('Cancel').disabled&&document.activeElement===select;
        });
        const profileOutsideClosed=await withDropdownScope('Profile outside click',async assertOpened=>{
          const {select}=await openProfileDropdown('Sex');
          const originalSex=select.value;
          assertOpened();
          field('Name').dispatchEvent(new PointerEvent('pointerdown',{button:0,bubbles:true,cancelable:true}));
          await waitForNavigation('Outside click must close only the dropdown',()=>atSubpage()&&select.isConnected&&!document.querySelector('.fitness-select-popup'));
          return select.value===originalSex&&action('Save').disabled&&action('Cancel').disabled;
        });
        const chooseProfileValue=(name,value)=>withDropdownScope('Profile '+name,async assertOpened=>{
          const {select,popup}=await openProfileDropdown(name);
          assertOpened();
          const index=[...select.options].findIndex(option=>option.value===value);
          const entry=popup.querySelectorAll('[role="option"]')[index];
          if(!entry)throw Error('Missing profile dropdown option: '+name);
          entry.click();
          if(select.value!==value||document.querySelector('.fitness-select-popup'))throw Error('Profile dropdown selection not applied: '+name);
        });
        change(field('Height (cm)'),'175');
        const heightDirty=!action('Save').disabled&&!action('Cancel').disabled;
        change(field('Height (cm)'),'');
        const revertedHeight=action('Save').disabled&&action('Cancel').disabled&&!app.vault.getAbstractFileByPath(profilePath);
        // The scope was released above; use the actual native Back control,
        // rather than asserting a particular closed-select Escape action.
        await back();
        plugin.settings.aiContext={goal:'E2E_LEGACY_GOAL',experience:'E2E_EXPERIENCE',equipment:'E2E_EQUIPMENT',schedule:'',preferences:'',health:'E2E_HEALTH'};
        plugin.settings.profileMigrated=false;
        await open('Profile');
        await waitUntil({message:'Profile editor missing',predicate:()=>!!field('Name')});
        const profileForm=field('Name').closest('.fitness-profile-form');
        const body=profileForm.querySelector('.fitness-profile-fields');
        const footer=profileForm.querySelector('.fitness-profile-actions');
        const initialFooter=footer.getBoundingClientRect();
        body.scrollTop=body.scrollHeight;
        const endFooter=footer.getBoundingClientRect();
        const bodyRect=body.getBoundingClientRect();
        const lastCard=body.querySelector('.fitness-surface:last-child').getBoundingClientRect();
        const layoutOk=profileForm.querySelectorAll('.fitness-surface').length===6&&
          getComputedStyle(field('Additional details').closest('.setting-item')).flexDirection==='column'&&
          !body.contains(footer)&&body.scrollTop>0&&
          Math.abs(initialFooter.top-endFooter.top)<=1&&bodyRect.bottom<=endFooter.top+1&&lastCard.bottom<=bodyRect.bottom+1&&
          profileForm.scrollWidth<=profileForm.clientWidth+1&&body.scrollWidth<=body.clientWidth+1;
        body.scrollTop=0;
        const migratedDraft=field('Additional details').value==='E2E_LEGACY_GOAL'&&field('Available equipment').value==='E2E_EQUIPMENT'&&
          !!body.querySelector('.fitness-profile-notice')&&!action('Save').disabled&&action('Cancel').disabled;
        const descriptions=field('Name').closest('.setting-item').querySelector('.setting-item-description').textContent.trim().length>0&&
          field('Goals').placeholder.includes('\n')&&field('Height (cm)').placeholder==='175'&&
          !!body.querySelector('.fitness-profile-privacy');
        change(field('Name'),'Discard me');
        const dirtyActions=!action('Save').disabled&&!action('Cancel').disabled;
        action('Cancel').click();
        await waitUntil({message:'Cancel did not restore draft',predicate:()=>field('Name')?.value===''});
        const cancelled=!app.vault.getAbstractFileByPath(profilePath)&&action('Cancel').disabled;
        change(field('Name'),'E2E_LOCAL_NAME');
        change(field('Date of birth'),'1990-12-19');
        await chooseProfileValue('Sex','female');
        change(field('Height (cm)'),'172.5');
        change(field('Goals'),'Strength\nEndurance');
        if(field('Priority goal').disabled)throw Error('Priority goal not enabled');
        await chooseProfileValue('Priority goal','Endurance');
        await chooseProfileValue('Training level','intermediate');
        body.scrollTop=body.scrollHeight;
        const beforeSaveScroll=body.scrollTop;
        action('Save').click();
        await waitUntil({message:'Profile save not confirmed',predicate:()=>[...document.querySelectorAll('.fitness-profile-message')].some(el=>visible(el)&&el.textContent==='Profile saved.')});
        const cleanAfterSave=action('Save').disabled&&action('Cancel').disabled&&!profileForm.querySelector('.fitness-profile-notice')&&beforeSaveScroll>0&&body.scrollTop>0&&profileForm.querySelector('.fitness-profile-buttons button:first-child')===action('Save');
        const storedProfile=(await plugin.profileStore.read()).profile;
        const persisted=plugin.settings.profileMigrated&&storedProfile.name==='E2E_LOCAL_NAME'&&storedProfile.sex==='female'&&storedProfile.heightCm===172.5&&storedProfile.priorityGoal==='Endurance'&&storedProfile.trainingLevel==='intermediate'&&storedProfile.goals.join('|')==='Strength|Endurance'&&storedProfile.goalDetails==='E2E_LEGACY_GOAL'&&storedProfile.health==='E2E_HEALTH';
        await back();
        await open('Profile');
        await waitUntil({message:'Saved profile not reloaded',predicate:()=>field('Name')?.value==='E2E_LOCAL_NAME'});
        change(field('Goals'),'Strength');
        const priorityCleared=field('Priority goal').value===''&&!action('Save').disabled;
        action('Cancel').click();
        await waitUntil({message:'Saved priority not restored',predicate:()=>field('Priority goal')?.value==='Endurance'});
        const cleanAfterCancel=action('Save').disabled&&action('Cancel').disabled;
        await back();
        const profileChecks={initiallyClean,profileDropdownsStyled,disabledDropdownBlocked,profileDropdownCancelled,profileOutsideClosed,heightDirty,revertedHeight,layoutOk,descriptions,migratedDraft,dirtyActions,cancelled,persisted,cleanAfterSave,priorityCleared,cleanAfterCancel};
        const profileOk=Object.values(profileChecks).every(Boolean);
        if(!profileOk)throw Error('Profile editor checks: '+JSON.stringify(profileChecks));
        plugin.settings.equipmentFolder=fixtureRoot+'E2E-settings/equipment';
        const equipmentPath=plugin.settings.equipmentFolder+'/inventory.md';
        await open('Equipment');
        const equipmentRoot=()=>[...document.querySelectorAll('.fitness-equipment-editor')].find(visible);
        const equipmentAction=text=>[...(equipmentRoot()?.querySelectorAll('button')??[])].find(b=>b.textContent.trim()===text&&visible(b));
        const equipmentField=id=>equipmentRoot().querySelector('[data-field-id="'+id+'"]');
        const chooseEquipment=async(category,type)=>{
          equipmentAction('Add equipment').click();
          change(equipmentRoot().querySelector('select[aria-label="Category"]'),category);
          change(equipmentRoot().querySelector('select[aria-label="Equipment type"]'),type);
          equipmentAction('Continue').click();
          await waitUntil({message:'Equipment characteristics missing',predicate:()=>!!equipmentField('quantity')});
        };
        await waitUntil({message:'Equipment page missing',predicate:()=>!!equipmentAction('Add equipment')});
        await chooseEquipment('free-weights','dumbbell');
        const cleanEquipment=equipmentRoot().querySelector('input[aria-label="Name"]').value==='Dumbbells'&&
          equipmentField('quantity').querySelector('input').value===''&&equipmentField('unit-weight').hidden;
        change(equipmentField('quantity').querySelector('input'),'2');
        equipmentAction('Cancel').click();
        const equipmentCancelled=!app.vault.getAbstractFileByPath(equipmentPath);
        await chooseEquipment('free-weights','dumbbell');
        change(equipmentField('quantity').querySelector('input'),'2');
        change(equipmentField('weight-mode').querySelector('select'),'set');
        const stock=equipmentField('weight-stock');
        const stockInputs=stock.querySelectorAll('input');
        change(stockInputs[0],'5,5');change(stockInputs[1],'2');
        const unitRequired=equipmentAction('Save').disabled;
        change(stock.querySelector('select'),'kg');
        const stockReady=!equipmentAction('Save').disabled&&!stock.hidden;
        change(stockInputs[1],'1');
        const stockMismatch=equipmentAction('Save').disabled;
        change(stockInputs[1],'2');
        change(equipmentField('weight-mode').querySelector('select'),'fixed');
        const stockHidden=stock.hidden;
        const fixed=equipmentField('unit-weight');
        change(fixed.querySelector('input'),'7.5');change(fixed.querySelector('select'),'kg');
        change(equipmentField('weight-mode').querySelector('select'),'set');
        const preserved=stockInputs[0].value==='5,5'&&stockInputs[1].value==='2'&&fixed.hidden;
        equipmentAction('Save').click();
        await waitUntil({message:'Equipment was not saved',predicate:()=>!!equipmentAction('Add equipment')&&!!app.vault.getAbstractFileByPath(equipmentPath)});
        const savedEquipment=(await plugin.equipmentStore.read()).data.inventory.items[0];
        const persistedEquipment=savedEquipment.name==='Dumbbells'&&savedEquipment.properties.quantity.value===2&&
          savedEquipment.properties['weight-stock'].values[0].value===5.5&&savedEquipment.properties['unit-weight'].value===7.5;
        equipmentRoot().querySelector('button[aria-label="Edit equipment: Dumbbells"]').click();
        const reopenedEquipment=equipmentField('weight-stock').querySelector('input').value==='5.5'&&equipmentAction('Save').disabled;
        const editorRoot=equipmentRoot(),oldWidth=editorRoot.style.width,oldMax=editorRoot.style.maxWidth;
        const equipmentBody=editorRoot.querySelector('.fitness-profile-fields');
        const equipmentFooter=editorRoot.querySelector('.fitness-profile-actions');
        const equipmentButtons=[...equipmentFooter.querySelectorAll('button')];
        const equipmentActionOrder=equipmentButtons.map(button=>button.textContent.trim()).join('|')==='Save|Cancel';
        const equipmentSeparateScroll=getComputedStyle(equipmentBody).overflowY==='auto'&&getComputedStyle(equipmentFooter).position==='static';
        const equipmentUnitAlignment=getComputedStyle(equipmentField('weight-stock').querySelector('.fitness-characteristic-unit')).textAlign;
        const equipmentLabelsAligned=['start','left'].includes(equipmentUnitAlignment);
        const equipmentFits=()=>equipmentBody.scrollWidth<=equipmentBody.clientWidth+1&&editorRoot.scrollWidth<=editorRoot.clientWidth+1&&
          [...equipmentBody.querySelectorAll('input,select,textarea,button')].filter(el=>el.getClientRects().length).every(el=>{
            const control=el.getBoundingClientRect(),area=equipmentBody.getBoundingClientRect();
            return control.left>=area.left-1&&control.right<=area.right+1;
          });
        let narrow=true,rangeLayout=true;
        try{
          for(const width of [240,300,390]){
            editorRoot.style.width=width+'px';editorRoot.style.maxWidth='100%';
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
            narrow=narrow&&equipmentFits();
          }
          change(equipmentField('weight-mode').querySelector('select'),'stepped');
          const range=equipmentField('weight-steps');
          for(const width of [240,300,390,540]){
            editorRoot.style.width=width+'px';editorRoot.style.maxWidth='100%';
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
            rangeLayout=rangeLayout&&!range.hidden&&equipmentFits()&&[...range.querySelectorAll('.fitness-characteristic-subfield')].every(el=>
              ['start','left'].includes(getComputedStyle(el).textAlign));
          }
        }finally{editorRoot.style.width=oldWidth;editorRoot.style.maxWidth=oldMax;}
        equipmentAction('Cancel').click();
        await chooseEquipment('bodyweight','pullup-bar');
        const pullupFields=!equipmentField('brand')&&!equipmentField('model')&&!!equipmentField('load-limit');
        const pullupBody=equipmentRoot().querySelector('.fitness-profile-fields');
        const pullupFooter=equipmentRoot().querySelector('.fitness-profile-actions');
        const pullupForm=equipmentRoot().querySelector('.fitness-profile-form');
        const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        const separate=()=>pullupBody.getBoundingClientRect().bottom<=pullupFooter.getBoundingClientRect().top+1;
        const initialSeparate=separate();
        const oldHeight=pullupForm.style.maxHeight;
        let footerAnchored=false,notesReachable=false,pullupLayout=false;
        try{
          pullupForm.style.maxHeight='250px';
          pullupBody.scrollTop=0;await frame();
          const beforeScroll=pullupFooter.getBoundingClientRect();
          const scrollable=pullupBody.scrollHeight>pullupBody.clientHeight+1;
          pullupBody.scrollTop=pullupBody.scrollHeight;await frame();
          const afterScroll=pullupFooter.getBoundingClientRect();
          const notes=equipmentField('notes').querySelector('textarea').getBoundingClientRect();
          const area=pullupBody.getBoundingClientRect();
          footerAnchored=scrollable&&pullupBody.scrollTop>0&&Math.abs(beforeScroll.top-afterScroll.top)<=1&&
            Math.abs(beforeScroll.bottom-afterScroll.bottom)<=1&&initialSeparate&&separate();
          notesReachable=notes.bottom<=area.bottom+1&&notes.top>=area.top-1;
          const scalar=equipmentField('length');
          pullupLayout=!scalar.classList.contains('setting-item')&&
            scalar.querySelector('.fitness-characteristic-unit').children.length===1;
        }finally{pullupForm.style.maxHeight=oldHeight;pullupBody.scrollTop=0;}
        equipmentAction('Cancel').click();
        const equipmentChecks={cleanEquipment,equipmentCancelled,unitRequired,stockReady,stockMismatch,stockHidden,preserved,persistedEquipment,reopenedEquipment,narrow,rangeLayout,equipmentActionOrder,equipmentSeparateScroll,equipmentLabelsAligned,pullupFields,footerAnchored,notesReachable,pullupLayout};
        if(!Object.values(equipmentChecks).every(Boolean))throw Error('Equipment editor checks: '+JSON.stringify(equipmentChecks));
        // Complete inventory management: raw drafts survive scope changes, references
        // block deletion, and legacy review writes only on explicit batch confirmation.
        const equipmentControl=label=>equipmentRoot().querySelector('[aria-label="'+label+'"]');
        const openMetadata=()=>{equipmentRoot().querySelector('.fitness-inventory-advanced').open=true;};
        const assign=(label,id)=>{
          change(equipmentRoot().querySelector('select[aria-label="'+label+'"]'),id);
          const add=equipmentControl('Add — '+label);
          if(!add||add.disabled)throw Error('Missing inventory assignment: '+label+' '+id);
          add.click();
        };
        const inventoryData=async()=>(await plugin.equipmentStore.read()).data.inventory;
        const waitList=async(operation)=>{
          try{
            await waitUntil({message:'Inventory list missing after '+operation,predicate:()=>!!equipmentControl('Search equipment')});
          }catch(error){
            throw Error(error.message+'; visible status: '+equipmentRoot()?.querySelector('.fitness-profile-message')?.textContent);
          }
        };
        const inventoryBefore=await inventoryData();
        await chooseEquipment('accessories','lifting-belt');
        change(equipmentRoot().querySelector('input[aria-label="Name"]'),'Stage 5 belt');
        openMetadata();
        assign('Individual characteristics','diameter');
        const diameterInput=()=>equipmentField('diameter').querySelector('input');
        change(diameterInput(),'12,5');change(equipmentField('diameter').querySelector('select'),'mm');
        equipmentControl('Remove: Diameter').click();
        const valueRemovalBlocked=!!equipmentField('diameter')&&diameterInput().value==='12,5'&&
          equipmentRoot().querySelector('.fitness-profile-message').textContent.includes('Clear the affected');
        assign('Additional equipment types','dumbbell');
        const inputRetained=diameterInput().value==='12,5'&&!!equipmentField('weight-mode');
        assign('Shared equipment',savedEquipment.id);
        change(equipmentRoot().querySelector('select[aria-label="Availability"]'),'portable');
        equipmentAction('Save').click();await waitList('save item');
        const storedBelt=(await inventoryData()).items.find(item=>item.name==='Stage 5 belt');
        const inventoryMetadata=storedBelt?.fieldIds?.includes('diameter')&&storedBelt.properties?.diameter?.value===12.5&&
          storedBelt.capabilityTypeIds?.includes('dumbbell')&&storedBelt.sharedResourceIds?.includes(savedEquipment.id)&&storedBelt.availability==='portable';
        change(equipmentControl('Search equipment'),'stage 5');
        const searchWorks=!!equipmentControl('Edit equipment: Stage 5 belt')&&!equipmentControl('Edit equipment: Dumbbells');
        change(equipmentControl('Search equipment'),'');
        change(equipmentRoot().querySelector('select[aria-label="Category"]'),'free-weights');
        const filterWorks=!!equipmentControl('Edit equipment: Dumbbells')&&!equipmentControl('Edit equipment: Stage 5 belt');
        change(equipmentRoot().querySelector('select[aria-label="Category"]'),'');
        equipmentControl('Delete: Dumbbells').click();
        const deletionProtected=equipmentAction('Delete').disabled&&equipmentRoot().textContent.includes('Stage 5 belt');
        equipmentAction('Cancel').click();
        equipmentControl('Edit equipment: Dumbbells').click();openMetadata();
        const cycleExcluded=!equipmentRoot().querySelector('select[aria-label="Shared equipment"]').querySelector('option[value="'+storedBelt.id+'"]');
        equipmentAction('Cancel').click();
        equipmentControl('Delete: Stage 5 belt').click();equipmentAction('Delete').click();await waitList('delete item');
        const deletedSafely=JSON.stringify(await inventoryData())===JSON.stringify(inventoryBefore);
        const startLegacyReview=async()=>{
          equipmentAction('Review equipment from profile').click();
          await waitUntil({message:'Legacy review not opened',predicate:()=>!!equipmentAction('Confirm review')});
        };
        const oldProfileMarkdown=await app.vault.read(app.vault.getAbstractFileByPath(profilePath));
        await startLegacyReview();
        const exactLegacy=equipmentRoot().querySelector('.fitness-inventory-legacy-text').textContent==='E2E_EQUIPMENT';
        await chooseEquipment('bodyweight','pullup-bar');equipmentAction('Save').click();
        const stagedOnly=!!equipmentAction('Confirm review')&&JSON.stringify(await inventoryData())===JSON.stringify(inventoryBefore);
        equipmentAction('Cancel').click();await waitList('cancel review');
        const reviewCancelled=JSON.stringify(await inventoryData())===JSON.stringify(inventoryBefore);
        await startLegacyReview();
        await chooseEquipment('bodyweight','pullup-bar');equipmentAction('Save').click();
        // The review screen is immediately actionable after staging an item.
        // Confirm in the same task as the draft Save, not after an artificial delay.
        const confirmReview=equipmentAction('Confirm review');
        if(!confirmReview||confirmReview.disabled)throw Error('Staged review cannot be confirmed immediately');
        confirmReview.click();
        if(!confirmReview.disabled)throw Error('Review confirmation did not lock controls during persistence');
        confirmReview.click();
        await waitList('confirm review');
        const migratedInventory=await inventoryData();
        const reviewConfirmed=migratedInventory.legacyEquipmentMigrations?.includes('E2E_EQUIPMENT')&&
          migratedInventory.items.length===inventoryBefore.items.length+1&&
          JSON.stringify(migratedInventory.items[0])===JSON.stringify(inventoryBefore.items[0])&&
          await app.vault.read(app.vault.getAbstractFileByPath(profilePath))===oldProfileMarkdown;
        equipmentAction('Review equipment from profile').click();
        await waitUntil({message:'Reviewed source was offered a second time',predicate:()=>equipmentRoot().querySelector('.fitness-profile-message').textContent==='There is no new equipment text to review.'});
        const inventoryChecks={valueRemovalBlocked,inputRetained,inventoryMetadata,searchWorks,filterWorks,deletionProtected,cycleExcluded,deletedSafely,exactLegacy,stagedOnly,reviewCancelled,reviewConfirmed};
        if(!Object.values(inventoryChecks).every(Boolean))throw Error('Inventory management checks: '+JSON.stringify(inventoryChecks));
        pages.push(true);
        await back();
        await open('Equipment catalog');
        const catalogPath=plugin.settings.equipmentFolder+'/custom-catalog.md';
        const catalogRoot=()=>[...document.querySelectorAll('.fitness-catalog-editor')].find(visible);
        const catalogControl=label=>[...(catalogRoot()?.querySelectorAll('button,input,select')??[])].find(el=>el.getAttribute('aria-label')===label&&visible(el));
        const catalogClick=label=>{
          const el=catalogControl(label);
          if(!el||el.disabled)throw Error('Missing or disabled catalog control: '+label);
          el.click();
        };
        const catalogChange=(label,value)=>change(catalogControl(label),value);
        const catalogSaved=async()=>await waitUntil({message:'Catalog save did not finish',predicate:()=>catalogRoot()?.querySelector('.fitness-profile-message').textContent==='Catalog saved.'});
        const readCatalog=async()=>(await plugin.equipmentStore.read()).data.customCatalog;
        await waitUntil({message:'Catalog page missing',predicate:()=>!!catalogControl('Equipment categories')});
        const bottomNote=()=>{
          const body=catalogRoot().querySelector('.fitness-profile-fields');
          const info=body.querySelector('.fitness-catalog-info'),note=body.querySelector('.fitness-catalog-note');
          return !!info?.textContent.trim()&&!!note?.textContent.trim()&&
            body.firstElementChild===info&&body.lastElementChild===note&&!info.textContent.includes(note.textContent);
        };
        const menuInfo=bottomNote()&&
          [...catalogRoot().querySelectorAll('.fitness-catalog-nav-copy')].length===7&&
          [...catalogRoot().querySelectorAll('.fitness-catalog-nav-copy')].every(row=>row.children[1]?.textContent.trim());
        let sectionsInfo=true;
        for(const label of ['Equipment categories','Equipment types','Characteristics','Units','Training location categories','Assign characteristics','Additional units']){
          catalogClick(label);
          sectionsInfo=sectionsInfo&&!!catalogRoot().querySelector('.fitness-catalog-info .fitness-catalog-info-copy')?.textContent.trim()&&
            (['Assign characteristics','Additional units'].includes(label)?!catalogRoot().querySelector('.fitness-catalog-note'):bottomNote());
          catalogClick('Back');
        }
        catalogClick('Equipment categories');catalogClick('Add');catalogChange('Name','Discarded category');catalogClick('Cancel');
        const catalogCancel=!app.vault.getAbstractFileByPath(catalogPath);
        catalogClick('Add');catalogChange('Name','Custom equipment category');catalogClick('Save');await catalogSaved();
        const category=(await readCatalog()).categories.find(c=>c.label==='Custom equipment category');
        catalogClick('Back');catalogClick('Equipment types');catalogClick('Add');catalogChange('Name','Custom equipment type');
        catalogChange('Category',category.id);catalogClick('Save');await catalogSaved();
        const customType=(await readCatalog()).types.find(t=>t.label==='Custom equipment type');
        catalogClick('Back');catalogClick('Units');catalogClick('Add');catalogChange('Name','test unit');catalogClick('Save');await catalogSaved();
        const customUnit=(await readCatalog()).units.find(u=>u.label==='test unit');
        catalogClick('Back');catalogClick('Characteristics');catalogClick('Add');catalogChange('Name','Custom measurement');
        catalogChange('Value format','number');
        const unitControl=()=>catalogControl('Unit');
        const unitInitial=unitControl().disabled&&catalogControl('Add — Units').disabled;
        catalogChange('Unit dimension','mass');
        const massOnly=!!unitControl().querySelector('option[value="kg"]')&&!unitControl().querySelector('option[value="cm"]')&&!unitControl().querySelector('optgroup');
        catalogChange('Unit','kg');
        catalogChange('Unit dimension','length');
        const resetUnit=unitControl().value===''&&catalogControl('Add — Units').disabled&&
          !!unitControl().querySelector('option[value="cm"]')&&!unitControl().querySelector('option[value="kg"]');
        catalogChange('Unit dimension','custom');catalogChange('Unit',customUnit.id);catalogClick('Add — Units');
        const excludedAssigned=!catalogControl('Unit dimension').querySelector('option[value="custom"]')&&unitControl().disabled;
        catalogClick('Remove: test unit');
        const restoredGroup=!!catalogControl('Unit dimension').querySelector('option[value="custom"]');
        catalogChange('Unit dimension','custom');catalogChange('Unit',customUnit.id);catalogClick('Add — Units');
        const unitsGrouped=[...catalogRoot().querySelectorAll('select')].every(select=>select.classList.contains('fitness-styled-select'))&&unitInitial&&massOnly&&resetUnit&&excludedAssigned&&restoredGroup;
        // Exercise the real native settings viewport, not only an artificial form size.
        await waitUntil({message:'Catalog form did not fit the native settings viewport',predicate:()=>{
          const root=catalogRoot();
          if(!root?.style.getPropertyValue('--fitness-catalog-form-height'))return false;
          const footer=root.querySelector('.fitness-profile-actions');
          for(let node=root.parentElement;node;node=node.parentElement){
            if(!['auto','scroll'].includes(getComputedStyle(node).overflowY)||node.clientHeight<240)continue;
            if(footer.getBoundingClientRect().bottom>node.getBoundingClientRect().top+node.clientTop+node.clientHeight+2)return false;
            if(node.scrollHeight>node.clientHeight+3)return false;
          }
          return true;
        }});
        const catalogForm=catalogRoot().querySelector('.fitness-profile-form');
        const catalogBody=catalogForm.querySelector('.fitness-profile-fields');
        const catalogFooter=catalogForm.querySelector('.fitness-profile-actions');
        const oldCatalogHeight=catalogForm.style.maxHeight;
        let catalogScroll;
        try{
          catalogForm.style.maxHeight='220px';catalogBody.scrollTop=0;
          const beforeScroll=catalogFooter.getBoundingClientRect().top;
          catalogBody.scrollTop=catalogBody.scrollHeight;
          catalogScroll=catalogBody.scrollHeight>catalogBody.clientHeight&&catalogBody.scrollTop>0&&
            Math.abs(catalogFooter.getBoundingClientRect().top-beforeScroll)<=1&&
            catalogBody.getBoundingClientRect().bottom<=catalogFooter.getBoundingClientRect().top+1;
        }finally{catalogForm.style.maxHeight=oldCatalogHeight;catalogBody.scrollTop=0;}
        catalogClick('Save');await catalogSaved();
        const customField=(await readCatalog()).fields.find(f=>f.label==='Custom measurement');
        catalogClick('Add');catalogChange('Name','Dependent characteristic');
        catalogRoot().querySelector('.fitness-catalog-advanced summary').click();
        catalogChange('Characteristic',customField.id);catalogChange('Equals','25');
        catalogClick('Save');await catalogSaved();
        const dependent=(await readCatalog()).fields.find(f=>f.label==='Dependent characteristic');
        catalogClick('Back');catalogClick('Assign characteristics');
        const target=catalogControl('Apply to');
        target.scrollIntoView({block:'center'});
        await waitUntil({message:'Catalog target dropdown not reachable',predicate:()=>hittable(target)});
        const {popupFits,popupScroll,popupEscape}=await withDropdownScope('Catalog target',async assertOpened=>{
          target.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',code:'ArrowDown',bubbles:true,cancelable:true}));
          const targetPopup=document.querySelector('.fitness-select-popup');
          if(!targetPopup)throw Error('Long catalog dropdown not opened');
          assertOpened();
          const bounds=targetPopup.getBoundingClientRect();
          const popupFits=bounds.left>=0&&bounds.top>=0&&bounds.right<=window.innerWidth+1&&bounds.bottom<=window.innerHeight+1&&
            bounds.height<=301&&targetPopup.scrollHeight>targetPopup.clientHeight;
          targetPopup.dispatchEvent(new KeyboardEvent('keydown',{key:'End',code:'End',bubbles:true,cancelable:true}));
          const popupScroll=targetPopup.scrollTop>0&&!!targetPopup.querySelector('.is-active');
          targetPopup.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true,cancelable:true}));
          await waitForNavigation('Escape closed the catalog settings page',()=>atSubpage()&&target.isConnected&&!document.querySelector('.fitness-select-popup'));
          const popupEscape=target.value===''&&target.getAttribute('aria-expanded')==='false'&&document.activeElement===target;
          return {popupFits,popupScroll,popupEscape};
        });
        catalogChange('Apply to','type:'+customType.id);
        catalogClick('Edit');catalogChange('Characteristics',dependent.id);
        const dependencyPreview=catalogRoot().querySelector('.fitness-catalog-add-preview').textContent.includes('Custom measurement');
        catalogClick('Add — Characteristics');catalogClick('Save');await catalogSaved();
        const assignedFields=(await readCatalog()).types.find(t=>t.id===customType.id).fieldIds;
        const assigned=assignedFields.includes(customField.id)&&assignedFields.includes(dependent.id);
        catalogChange('Apply to','type:'+customType.id);catalogClick('Edit');catalogClick('Remove: Custom measurement');
        const dependencyBlocked=catalogControl('Save').disabled&&
          catalogRoot().querySelector('.fitness-catalog-issue')?.textContent.includes('Dependent characteristic')&&
          !catalogRoot().querySelector('.fitness-catalog-issue details')?.open;
        catalogClick('Cancel');
        catalogChange('Apply to','type:lifting-belt');catalogClick('Edit');
        const groupChoice=catalogControl('Characteristics').querySelector('option[value="weight-mode"]')!==null&&
          catalogControl('Characteristics').querySelector('option[value="unit-weight"]')===null;
        catalogChange('Characteristics','weight-mode');catalogClick('Add — Characteristics');
        catalogChange('Characteristics','diameter');catalogClick('Add — Characteristics');catalogClick('Save');await catalogSaved();
        const beltFields=(await readCatalog()).typeFields['lifting-belt'];
        const beltGroupSaved=['weight-mode','unit-weight','weight-stock','weight-range','weight-steps','weight-list','diameter'].every(id=>beltFields.includes(id));
        catalogClick('Back');catalogClick('Characteristics');catalogClick('Edit: Custom measurement');
        const unchangedDisabled=catalogControl('Save').disabled;
        catalogChange('Name','Renamed measurement');catalogClick('Save');await catalogSaved();
        const stableField=(await readCatalog()).fields.find(f=>f.label==='Renamed measurement');
        catalogClick('Edit: Renamed measurement');catalogClick('Delete');
        const deletionBlocked=catalogControl('Delete').disabled&&!!catalogRoot().querySelector('.fitness-catalog-issue');
        catalogClick('Cancel');catalogClick('Cancel');catalogClick('Back');
        catalogClick('Additional units');catalogChange('Characteristic','unit-weight');catalogClick('Edit');
        const additionalPicker=!!catalogRoot().querySelector('.fitness-catalog-unit-controls')&&
          !catalogControl('Unit dimension').querySelector('option[value="mass"]');
        catalogChange('Unit dimension','custom');catalogChange('Unit',customUnit.id);catalogClick('Add — Units');catalogClick('Save');await catalogSaved();
        const additionalSaved=(await readCatalog()).fieldUnits['unit-weight']?.includes(customUnit.id);
        catalogClick('Back');
        await back();
        await open('Equipment');
        await waitUntil({message:'Equipment page not reopened',predicate:()=>!!equipmentAction('Add equipment')});
        await chooseEquipment('accessories','lifting-belt');
        change(equipmentField('weight-mode').querySelector('select'),'fixed');
        const beltFieldsVisible=!!equipmentField('unit-weight')&&!equipmentField('unit-weight').hidden&&!!equipmentField('diameter');
        equipmentAction('Cancel').click();
        await chooseEquipment(category.id,customType.id);
        const resolvedCustom=equipmentField(customField.id);
        const customVisible=!!resolvedCustom&&resolvedCustom.querySelector('.fitness-characteristic-fixed-unit')?.textContent==='test unit';
        change(resolvedCustom.querySelector('input'),'12.5');equipmentAction('Save').click();
        await waitUntil({message:'Custom item was not saved',predicate:()=>!!equipmentAction('Add equipment')});
        const customItem=(await plugin.equipmentStore.read()).data.inventory.items.find(item=>item.typeId===customType.id);
        const customStored=customItem?.properties?.[customField.id]?.unitId===customUnit.id&&customItem.properties[customField.id].value===12.5;
        await back();await open('Equipment catalog');
        await waitUntil({message:'Catalog page not reopened',predicate:()=>!!catalogControl('Characteristics')});
        catalogClick('Characteristics');catalogClick('Edit: Renamed measurement');
        catalogChange('Minimum (optional)','20');
        const incompatibleBlocked=catalogControl('Save').disabled&&!!catalogRoot().querySelector('.fitness-catalog-issue')&&
          !catalogRoot().querySelector('.fitness-catalog-issue details')?.open&&
          (await readCatalog()).fields.find(f=>f.id===customField.id).minimum===undefined;
        catalogClick('Cancel');catalogClick('Back');
        const catalogChecks={menuInfo,sectionsInfo,popupFits,popupScroll,popupEscape,catalogCancel,unitsGrouped,catalogScroll,additionalPicker,additionalSaved,assigned,dependencyPreview,dependencyBlocked,groupChoice,beltGroupSaved,beltFieldsVisible,unchangedDisabled,deletionBlocked,customVisible,customStored,incompatibleBlocked,stableId:stableField.id===customField.id};
        if(!Object.values(catalogChecks).every(Boolean))throw Error('Catalog editor checks: '+JSON.stringify(catalogChecks));
        pages.push(true);
        await back();
        await open('AI settings');
        await waitUntil({message:'AI settings page missing',predicate:()=>!!named('Planned section')});
        pages.push(named('Planned section').querySelector('.setting-item-description')?.textContent.trim().length>0);
        await back();
        await open('Storage');
        await waitUntil({message:'Storage controls missing',predicate:()=>inputRows().some(row=>row.querySelector('input')?.value===before)});
        const folder=inputRows().find(row=>row.querySelector('input')?.value===before)?.querySelector('input');
        if(!folder)throw Error('Storage folder input not rendered');
        change(folder,'../outside');
        const rejected=plugin.settings.resultsFolder===before;
        change(folder,fixtureRoot+'E2E-settings/results');
        await waitUntil({message:'Valid path not saved',predicate:()=>plugin.settings.resultsFolder===(fixtureRoot+'E2E-settings/results')});
        let data;
        await waitUntil({message:'Settings persistence not yet reflected',predicate:async()=>{data=await plugin.loadData();return data&&data.resultsFolder===(fixtureRoot+'E2E-settings/results')&&data.sameDayPolicy===nextPolicy;}});
        await back();
        return {separated,pages,profileOk,rejected,path:data.resultsFolder,policy:data.sameDayPolicy,expectedPolicy:nextPolicy};
      }finally{
        app.setting.close();
        plugin.settings.resultsFolder=before;plugin.settings.sameDayPolicy=previousPolicy;
        plugin.settings.equipmentFolder=previousEquipmentFolder;
        plugin.settings.aiContext=previousContext;plugin.settings.profileMigrated=previousMigrated;
        const profileFile=app.vault.getAbstractFileByPath(profilePath);
        if(!hadProfile&&profileFile)await app.vault.delete(profileFile,true);
        await plugin.saveSettings();
      }
    });
    expect(result.separated).toBe(true);
    expect(result.pages).toEqual([true,true,true]);
    expect(result.profileOk).toBe(true);
    expect(result.rejected).toBe(true);
    expect(result.path).toBe(fixtureRoot+'E2E-settings/results');
    expect(result.policy).toBe(result.expectedPolicy);
  },120000);

  it('renders the secondary pages without horizontal overflow and preserves recorded outcome counts', async () => {
    const result=await run(async ({app,lib:{waitUntil},fixtureRoot})=>{
      const plugin=app.plugins.plugins['fitness-tracker'];
      const dirs={programsFolder:fixtureRoot+'E2E-layout/programs',resultsFolder:fixtureRoot+'E2E-layout/results',exercisesFolder:fixtureRoot+'E2E-layout/exercises'};
      for(const path of [fixtureRoot+'E2E-layout',dirs.programsFolder,dirs.resultsFolder])await app.vault.createFolder(path);
      const workout={id:'day-1',title:'Long workout title for the narrow pane',blocks:[{id:'main',title:'Main',required:true,exercises:[{id:'push',name:'Push-ups',sets:2,reps:'5'}]}]};
      const program={format:'fitness-plan',schemaVersion:1,id:'layout-program',version:1,title:'Long program title for narrow pane verification',days:[workout]};
      const fence=String.fromCharCode(96).repeat(3);
      const serialize=(kind,value)=>fence+kind+'\n'+JSON.stringify(value)+'\n'+fence+'\n';
      await app.vault.create(dirs.programsFolder+'/layout-program.md',serialize('fitness-plan',program));
      await app.vault.create(dirs.programsFolder+'/layout-alternative.md',serialize('fitness-plan',{...program,id:'layout-alternative',title:'Alternative program'}));
      for(const [i,status] of ['done','partial','modified','skipped','recovery'].entries()){
        const snapshot=status==='recovery'?{id:'day-2',title:'Recovery',kind:'recovery',blocks:[]}:workout;
        const entry={format:'fitness-result',schemaVersion:1,id:'layout-result-'+i,programId:program.id,programVersion:1,workoutId:snapshot.id,workoutTitle:snapshot.title,occurredAt:new Date(Date.now()-i*86400000).toISOString(),status,planSnapshot:snapshot};
        if(['partial','modified','skipped'].includes(status))entry.deviationType=status;
        if(status==='partial'||status==='modified')entry.reason='time';
        await app.vault.create(dirs.resultsFolder+'/'+entry.id+'.md',serialize('fitness-result',entry));
      }
      const old={format:'fitness-result',schemaVersion:1,id:'layout-old',programId:program.id,programVersion:1,workoutId:workout.id,workoutTitle:workout.title,occurredAt:new Date(Date.now()-100*86400000).toISOString(),status:'done',planSnapshot:workout};
      await app.vault.create(dirs.resultsFolder+'/layout-old.md',serialize('fitness-result',old));
      await app.vault.create(dirs.resultsFolder+'/layout-other.md',serialize('fitness-result',{...old,id:'layout-other',programId:'layout-alternative',occurredAt:new Date().toISOString()}));
      await app.vault.create(dirs.resultsFolder+'/layout-orphan.md',serialize('fitness-result',{...old,id:'layout-orphan',programId:'deleted-program',occurredAt:new Date().toISOString()}));
      Object.assign(plugin.settings,dirs,{language:'en',activeProgramId:program.id,programCycleStartDates:{}});
      await plugin.saveSettings();await plugin.openFitnessView();
      const view=app.workspace.getLeavesOfType('fitness-tracker-view')[0]?.view;
      await view.refresh();
      const pane=view.containerEl.querySelector('.fitness-root');
      const width=pane.style.width,max=pane.style.maxWidth;
      const nav=()=>pane.querySelector('.fitness-tabs');
      const go=async(label,selector)=>{
        const target=[...nav().querySelectorAll('button')].find(b=>b.textContent.trim()===label);
        if(!target.getClientRects().length)nav().querySelector('.fitness-tab-more').click();
        target.click();
        await waitUntil({message:label+' not ready',predicate:()=>Boolean(pane.querySelector(selector))});
      };
      const checks=[],selectThemes=[],metricLayouts=[];
      let counts,collapsed,journalCount,activeProtected;
      try{
        for(const size of [700,390,320]){
          pane.style.width=size+'px';pane.style.maxWidth=size+'px';
          for(const [label,selector] of [['Programs','.fitness-program-list .fitness-program-entry'],['Progress','.fitness-metrics'],['Work with AI','.fitness-ai-consent'],['Profile','.fitness-content textarea']]){
            await go(label,selector);
            if(label==='Programs')activeProtected=pane.querySelector('.fitness-program-active .fitness-danger-action').disabled;
            if(label==='Progress'){
              const values=[...pane.querySelectorAll('.fitness-metric-value')];
              counts=values.map(el=>Number(el.textContent));
              const tops=values.map(el=>el.getBoundingClientRect().top);
              const rowSize=Number(pane.querySelector('.fitness-metrics').dataset.columns);
              metricLayouts.push(tops.every((top,i)=>Math.abs(top-tops[Math.floor(i/rowSize)*rowSize])<1));
              const journal=pane.querySelector('.fitness-journal');collapsed=!journal.open;journal.open=true;
              await waitUntil({message:'Journal did not render',predicate:()=>journal.querySelectorAll('.fitness-journal-entry').length===5});
              journalCount=journal.querySelectorAll('.fitness-journal-entry').length;
            }
            const noOverflow=pane.scrollWidth<=pane.clientWidth+1;
            const targets=[...pane.querySelectorAll('.fitness-content button.fitness-action')].filter(b=>b.getClientRects().length>0);
            checks.push({size,label,noOverflow,touch:size>480||targets.every(b=>b.getBoundingClientRect().height>=44&&b.getBoundingClientRect().width>=44)});
          }
        }
        // Computed option colors are testable; the operating system's native
        // popup itself still needs manual visual verification.
        const body=pane.ownerDocument.body;
        const wasLight=body.classList.contains('theme-light'),wasDark=body.classList.contains('theme-dark');
        const probe=pane.ownerDocument.createElement('span');
        probe.style.cssText='position:absolute;visibility:hidden;background-color:var(--background-primary);color:var(--text-normal)';
        try{
          pane.style.width='700px';pane.style.maxWidth='700px';
          for(const [label,selector] of [['Training','.fitness-training-selector select'],['Progress','.fitness-progress-selector select'],['Work with AI','.fitness-ai-consent']]){
            await go(label,selector);
            pane.appendChild(probe);
            for(const theme of ['light','dark']){
              body.classList.toggle('theme-light',theme==='light');
              body.classList.toggle('theme-dark',theme==='dark');
              const expected=getComputedStyle(probe);
              const selects=[...pane.querySelectorAll('.fitness-content select')];
              const options=selects.flatMap(s=>[...s.options]);
              selectThemes.push({
                label,theme,
                scheme:selects.length>0&&selects.every(s=>getComputedStyle(s).colorScheme===theme),
                options:options.length>=2&&options.every(o=>{
                  const style=getComputedStyle(o);
                  return style.backgroundColor===expected.backgroundColor&&style.backgroundColor!=='rgba(0, 0, 0, 0)'&&style.color===expected.color;
                })
              });
            }
          }
        }finally{
          probe.remove();
          body.classList.toggle('theme-light',wasLight);
          body.classList.toggle('theme-dark',wasDark);
        }
        await go('Progress','.fitness-progress-content .fitness-metrics');
        const selects=()=>pane.querySelectorAll('.fitness-progress-selector select');
        const change=(el,value)=>{el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}));};
        const read=()=>[...pane.querySelectorAll('.fitness-metric-value')].map(el=>Number(el.textContent));
        const readReasons=()=>Array.from(pane.querySelectorAll('.fitness-reason-row'),row=>({label:row.querySelector('.fitness-reason-label').textContent,count:Number(row.querySelector('.fitness-reason-count').textContent),percent:row.querySelector('.fitness-reason-percent').textContent}));
        const defaultReasons=readReasons();
        const defaultPeriod=selects()[1].value;
        const defaultRate=pane.querySelector('.fitness-completion-value').textContent;
        const activity=Boolean(pane.querySelector('.fitness-activity-plot'));
        const bars=[...pane.querySelectorAll('button.fitness-activity-column')];
        const ticks=[...pane.querySelectorAll('.fitness-activity-tick')].map(el=>Number(el.textContent));
        const first=bars[0];
        first.click();
        const chartSelection=first.getAttribute('aria-pressed')==='true'&&bars.filter(b=>b.getAttribute('aria-pressed')==='true').length===1&&Boolean(pane.querySelector('.fitness-activity-detail-date').textContent)&&pane.querySelectorAll('.fitness-activity-detail-item').length===4;
        const chartDates=bars.every(b=>b.querySelector('.fitness-activity-date span')&&b.getAttribute('aria-label'));
        const consistentSelectors=Array.from(selects()).every(s=>getComputedStyle(s).borderTopWidth==='0px'&&getComputedStyle(s).boxShadow==='none');
        change(selects()[1],'all');
        const allTime=read();
        change(selects()[0],'');
        const allPrograms=read();
        const allReasons=readReasons();
        const cycleDisabled=Array.from(selects()[1].options).find(o=>o.value==='cycle').disabled;
        change(selects()[0],'layout-alternative');
        const otherProgram=read();
        const otherReasonsEmpty=Boolean(pane.querySelector('.fitness-deviation-reasons-empty'))&&readReasons().length===0;
        const activeUnchanged=plugin.settings.activeProgramId===program.id;
        change(selects()[1],'custom');
        const inputs=pane.querySelectorAll('.fitness-progress-dates input');
        change(inputs[0],'2020-01-02');change(inputs[1],'2020-01-01');
        const invalidNoCounts=!pane.querySelector('.fitness-metrics')&&!pane.querySelector('.fitness-progress-range').hidden;
        change(inputs[0],'2020-01-01');
        const empty=read();
        const emptyReasons=Boolean(pane.querySelector('.fitness-deviation-reasons-empty'))&&readReasons().length===0;
        const customRangeHidden=pane.querySelector('.fitness-progress-range').hidden;
        const emptyRate=pane.querySelector('.fitness-completion-value').textContent;
        change(selects()[0],program.id);change(selects()[1],'30');
        // Real transition: keep the same rendered chart, selection and filters
        // while shrinking and expanding the pane, using the Russian labels.
        plugin.settings.language='ru';
        const resizeChecks=[];
        try{
          await view.refresh();
          await waitUntil({message:'Russian progress not ready',predicate:()=>Boolean(pane.querySelector('.fitness-activity-plot'))});
          const currentPlot=pane.querySelector('.fitness-activity-plot');
          const selected=currentPlot.querySelector('button[aria-pressed="true"]');
          const interval=pane.querySelector('.fitness-activity-detail-date').textContent;
          const fields=pane.querySelector('.fitness-progress-fields');
          const metrics=pane.querySelector('.fitness-metrics');
          const labelFits=()=>[...metrics.querySelectorAll('.fitness-fit-slot')].every(el=>el.querySelector('.fitness-fit-intrinsic').getBoundingClientRect().width<=el.clientWidth+1);
          const selectedVisible=()=>{
            const a=currentPlot.getBoundingClientRect(),b=selected.getBoundingClientRect();
            return b.left>=a.left-1&&b.right<=a.left+currentPlot.clientWidth+1;
          };
          for(const size of [700,660,569,480,390,320,700]){
            pane.style.width=size+'px';pane.style.maxWidth=size+'px';
            // Container queries use the content box, not the requested
            // border-box width (Obsidian padding and scrollbars may differ).
            const columns=el=>getComputedStyle(el).gridTemplateColumns.split(' ').length;
            const contentWidth=()=>{
              const style=getComputedStyle(pane);
              return pane.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
            };
            // ResizeObserver is asynchronous; on expansion labels may already
            // fit the previous, narrower grid before it has added columns.
            const expectedColumns=()=>{
              const required=Math.ceil(Math.max(...Array.from(metrics.querySelectorAll('.fitness-fit-slot'),slot=>
                slot.closest('.fitness-metric').getBoundingClientRect().width-slot.getBoundingClientRect().width+
                slot.querySelector('.fitness-fit-intrinsic').getBoundingClientRect().width)))+1;
              const gap=parseFloat(getComputedStyle(metrics).columnGap)||0;
              return [4,2,1].find(n=>n*required+(n-1)*gap<=metrics.clientWidth)??1;
            };
            await waitUntil({message:'Progress content does not fit at '+size,predicate:()=>selectedVisible()&&labelFits()&&columns(metrics)===expectedColumns()});
            const fits=labelFits();
            const shell=pane.querySelector('.fitness-shell');
            const shellBounds=shell.getBoundingClientRect(),paneBounds=pane.getBoundingClientRect();
            resizeChecks.push({size,contentWidth:contentWidth(),metrics:columns(metrics),expectedMetrics:expectedColumns(),fields:columns(fields),fits,
              geometry:{scrollWidth:pane.scrollWidth,clientWidth:pane.clientWidth,shellLeft:shellBounds.left,paneLeft:paneBounds.left,shellRight:shellBounds.right,paneRight:paneBounds.right},
              noOverflow:pane.scrollWidth<=pane.clientWidth+1&&shellBounds.left>=paneBounds.left-1&&shellBounds.right<=paneBounds.right+1,
              preserved:pane.querySelector('.fitness-activity-plot')===currentPlot&&selected.getAttribute('aria-pressed')==='true'&&pane.querySelector('.fitness-activity-detail-date').textContent===interval});
          }
          const before=Number(metrics.dataset.columns);
          const intrinsic=metrics.querySelector('.fitness-fit-intrinsic');
          intrinsic.style.fontSize='2rem';
          await waitUntil({message:'Grid did not adapt to larger label',predicate:()=>labelFits()&&Number(metrics.dataset.columns)<=before});
          intrinsic.style.fontSize='';
          await waitUntil({message:'Grid did not restore after font change',predicate:()=>labelFits()&&Number(metrics.dataset.columns)===before});
        }finally{
          plugin.settings.language='en';
          pane.style.width='700px';pane.style.maxWidth='700px';
          await view.refresh();
        }
        const localizedDates=[],localizedReasons=[];
        try{
          for(const [language,locale] of [['en','en-US'],['ru','ru-RU'],['es','es-ES'],['zh-CN','zh-CN']]){
            plugin.settings.language=language;
            await view.refresh();
            const scope=pane.querySelector('.fitness-progress-range');
            const now=new Date();
            const today=Date.UTC(now.getFullYear(),now.getMonth(),now.getDate());
            const formatter=new Intl.DateTimeFormat(locale,{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'UTC'});
            const expected=formatter.format(new Date(today-29*86400000))+' — '+formatter.format(new Date(today));
            localizedDates.push({language,matches:scope.textContent===expected,underPeriod:scope.parentElement.contains(selects()[1])});
            localizedReasons.push({language,rows:readReasons()});
          }
        }finally{
          plugin.settings.language='en';
          await view.refresh();
        }
        return {checks,counts,collapsed,journalCount,activeProtected,selectThemes,metricLayouts,chartSelection,chartDates,ticks,consistentSelectors,defaultPeriod,defaultRate,activity,allTime,allPrograms,cycleDisabled,otherProgram,activeUnchanged,invalidNoCounts,empty,emptyRate,customRangeHidden,resizeChecks,localizedDates,defaultReasons,allReasons,otherReasonsEmpty,emptyReasons,localizedReasons};
      }finally{
        pane.style.width=width;pane.style.maxWidth=max;
        await go('Training','.fitness-training-selector');
      }
    });
    expect(result.counts).toEqual([1,2,1,1]);
    expect(result.collapsed).toBe(true);
    expect(result.journalCount).toBe(5);
    expect(result.activeProtected).toBe(true);
    expect(result.checks).toHaveLength(12);
    expect(result.checks.every(c=>c.noOverflow&&c.touch)).toBe(true);
    expect(result.selectThemes).toHaveLength(6);
    expect(result.selectThemes.filter(c=>!c.scheme||!c.options)).toEqual([]);
    expect(result.defaultPeriod).toBe('30');
    expect(result.defaultRate).toBe('25%');
    expect(result.activity).toBe(true);
    expect(result.metricLayouts).toEqual([true,true,true]);
    expect(result.chartSelection).toBe(true);
    expect(result.chartDates).toBe(true);
    expect(result.ticks[0]).toBe(0);
    expect(result.ticks.length).toBeGreaterThan(1);
    expect(result.consistentSelectors).toBe(true);
    expect(result.allTime).toEqual([2,2,1,1]);
    expect(result.allPrograms).toEqual([4,2,1,1]);
    expect(result.cycleDisabled).toBe(true);
    expect(result.otherProgram).toEqual([1,0,0,0]);
    expect(result.activeUnchanged).toBe(true);
    expect(result.invalidNoCounts).toBe(true);
    expect(result.empty).toEqual([0,0,0,0]);
    expect(result.emptyRate).toBe('—');
    expect(result.customRangeHidden).toBe(true);
    expect(result.defaultReasons).toEqual([{label:'Not enough time',count:2,percent:'67%'},{label:'No reason specified',count:1,percent:'33%'}]);
    expect(result.allReasons).toEqual(result.defaultReasons);
    expect(result.otherReasonsEmpty).toBe(true);
    expect(result.emptyReasons).toBe(true);
    expect(result.localizedReasons.map(x=>x.rows.map(r=>r.label))).toEqual([
      ['Not enough time','No reason specified'],['Не хватило времени','Причина не указана'],
      ['Falta de tiempo','Sin motivo indicado'],['时间不足','未注明原因']
    ]);
    expect(result.resizeChecks.map(c=>c.size)).toEqual([700,660,569,480,390,320,700]);
    expect(result.resizeChecks.filter(c=>![1,2,4].includes(c.metrics)||c.metrics!==c.expectedMetrics||c.fields!==(c.contentWidth>640?2:1)||!c.fits||!c.noOverflow||!c.preserved)).toEqual([]);
    expect(result.resizeChecks[4].metrics).toBeLessThan(4);
    expect(result.resizeChecks[5].metrics).toBeLessThan(4);
    expect(result.resizeChecks.at(-1).metrics).toBe(result.resizeChecks[0].metrics);
    expect(result.localizedDates).toEqual(['en','ru','es','zh-CN'].map(language=>({language,matches:true,underPeriod:true})));
  });

  it('filters the entire journal and mounts at most the selected page of records', async () => {
    const result=await run(async ({app,lib:{waitUntil},fixtureRoot})=>{
      const plugin=app.plugins.plugins['fitness-tracker'];
      const dirs={programsFolder:fixtureRoot+'E2E-journal/programs',resultsFolder:fixtureRoot+'E2E-journal/results',exercisesFolder:fixtureRoot+'E2E-journal/exercises'};
      for(const path of [fixtureRoot+'E2E-journal',dirs.programsFolder,dirs.resultsFolder])await app.vault.createFolder(path);
      const workout={id:'day-1',title:'Regular workout',blocks:[{id:'main',title:'Main',required:true,exercises:[{id:'push',name:'Push-ups',sets:2,reps:'5'}]}]};
      const rare={...workout,id:'day-2',title:'Rare older workout'};
      const program={format:'fitness-plan',schemaVersion:1,id:'journal-program',version:1,title:'Journal program',days:[workout,rare]};
      const fence=String.fromCharCode(96).repeat(3);
      const serialize=(kind,value)=>fence+kind+'\n'+JSON.stringify(value)+'\n'+fence+'\n';
      await app.vault.create(dirs.programsFolder+'/program.md',serialize('fitness-plan',program));
      for(let i=0;i<126;i++){
        const snapshot=i===125?rare:workout;
        const status=i===125?'skipped':i===10?'modified':i===20?'partial':'done';
        const entry={format:'fitness-result',schemaVersion:1,id:'journal-'+i,programId:program.id,programVersion:1,workoutId:snapshot.id,workoutTitle:snapshot.title,occurredAt:new Date(Date.now()-i*86400000).toISOString(),status,planSnapshot:snapshot};
        if(status!=='done')entry.deviationType=status;
        if(i===125)entry.reason='Travel';
        if(i===10)entry.reason='time';
        await app.vault.create(dirs.resultsFolder+'/'+entry.id+'.md',serialize('fitness-result',entry));
      }
      Object.assign(plugin.settings,dirs,{language:'en',activeProgramId:program.id,journalPageSize:25,programCycleStartDates:{}});
      await plugin.saveSettings();await plugin.openFitnessView();
      const view=app.workspace.getLeavesOfType('fitness-tracker-view')[0]?.view;
      await view.refresh();
      const pane=view.containerEl.querySelector('.fitness-root');
      const oldWidth=pane.style.width,oldMax=pane.style.maxWidth;
      const change=(el,value)=>{el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}));};
      const q=selector=>pane.querySelector(selector);
      const count=()=>pane.querySelectorAll('.fitness-journal-entry').length;
      const go=label=>[...pane.querySelectorAll('.fitness-tabs button')].find(b=>b.textContent.trim()===label).click();
      try{
        pane.style.width='390px';pane.style.maxWidth='390px';go('Progress');
        await waitUntil({message:'Journal progress not ready',predicate:()=>Boolean(q('.fitness-journal'))});
        const filters=()=>pane.querySelectorAll('.fitness-progress-selector select');
        change(filters()[0],program.id);change(filters()[1],'all');
        const collapsed=!q('.fitness-journal').open&&count()===0;
        q('.fitness-journal').open=true;
        await waitUntil({message:'First page not mounted',predicate:()=>count()===25});
        const firstPage=q('.fitness-journal-shown').textContent;
        const initialControls={clearHidden:q('.fitness-journal-clear-search').hidden,resetHidden:q('.fitness-journal-reset').hidden,searchIcon:Boolean(q('.fitness-journal-search-icon svg')),openLabel:q('.fitness-journal-open-note').getAttribute('aria-label'),openTitle:q('.fitness-journal-open-note').title,statusIcon:Boolean(q('.fitness-journal-status-icon svg')),sizeCompact:q('.fitness-journal-size').getBoundingClientRect().width<=80,flatFilters:[...q('.fitness-journal-fields').querySelectorAll('select')].every(s=>getComputedStyle(s).borderTopWidth==='0px'&&getComputedStyle(s).boxShadow==='none')};
        const limits=[...q('.fitness-journal-size').options].map(o=>o.value);
        q('.fitness-journal-last').click();
        const lastPage={count:count(),text:q('.fitness-journal-shown').textContent,rare:q('.fitness-journal-entry').textContent.includes('Rare older workout')};
        q('.fitness-journal-prev').click();
        const previous=count();
        q('.fitness-journal-first').click();
        q('.fitness-journal-next').click();
        const second=q('.fitness-journal-shown').textContent;
        change(q('.fitness-journal-size'),'50');
        const fifty={count:count(),text:q('.fitness-journal-shown').textContent};
        change(q('.fitness-journal-size'),'100');
        const hundred=count();
        await waitUntil({message:'Page size not saved',predicate:()=>plugin.settings.journalPageSize===100});
        const savedSize=plugin.settings.journalPageSize;
        const search=q('.fitness-journal-search');
        search.value='rare older';search.dispatchEvent(new Event('input',{bubbles:true}));
        const searchResult={count:count(),text:q('.fitness-journal-shown').textContent};
        const activeControls=!q('.fitness-journal-clear-search').hidden&&!q('.fitness-journal-reset').hidden;
        q('.fitness-journal-clear-search').click();
        const cleared={value:search.value,count:count(),clearHidden:q('.fitness-journal-clear-search').hidden,resetHidden:q('.fitness-journal-reset').hidden,focused:search.ownerDocument.activeElement===search};
        const day=q('.fitness-journal-day-filter');
        change(day,[...day.options].find(o=>o.textContent==='Rare older workout').value);
        const dayResult=count();
        change(q('.fitness-journal-status-filter'),'done');
        const combined=count();
        q('.fitness-journal-reset').click();
        const beforeStats=[...pane.querySelectorAll('.fitness-metric-value')].map(e=>e.textContent);
        const reasonButton=Array.from(pane.querySelectorAll('.fitness-reason-link')).find(b=>b.textContent.includes('Travel'));
        q('.fitness-journal').open=false;
        reasonButton.click();
        const reasonResult={open:q('.fitness-journal').open,count:count(),value:q('.fitness-journal-reason-filter').value,reason:q('.fitness-journal-reason').textContent};
        const unchanged=JSON.stringify(beforeStats)===JSON.stringify([...pane.querySelectorAll('.fitness-metric-value')].map(e=>e.textContent));
        const missingButton=Array.from(pane.querySelectorAll('.fitness-reason-link')).find(b=>b.textContent.includes('No reason specified'));
        missingButton.click();
        const missingResult={count:count(),value:q('.fitness-journal-reason-filter').value};
        const noOverflow=pane.scrollWidth<=pane.clientWidth+1;
        const layouts=[];
        for(const size of [700,390,320]){
          pane.style.width=size+'px';pane.style.maxWidth=size+'px';
          const box=q('.fitness-journal-search-box'),journal=q('.fitness-journal');
          const open=q('.fitness-journal-open-note'),rect=open.getBoundingClientRect();
          layouts.push({size,noOverflow:pane.scrollWidth<=pane.clientWidth+1,searchFits:box.scrollWidth<=box.clientWidth+1,searchWidth:search.clientWidth>80,journalFits:journal.scrollWidth<=journal.clientWidth+1,touch:size>480||rect.width>=44&&rect.height>=44});
        }
        await view.refresh();
        const reopenedCollapsed=!q('.fitness-journal').open&&count()===0;
        q('.fitness-journal').open=true;
        await waitUntil({message:'Saved page size not restored',predicate:()=>count()===100});
        return {collapsed,firstPage,limits,lastPage,previous,second,fifty,hundred,savedSize,searchResult,dayResult,combined,reasonResult,unchanged,missingResult,noOverflow,reopenedCollapsed,restoredSize:q('.fitness-journal-size').value,initialControls,activeControls,cleared,layouts};
      }finally{
        pane.style.width=oldWidth;pane.style.maxWidth=oldMax;
        plugin.settings.journalPageSize=25;await plugin.saveSettings();
        go('Training');
        await waitUntil({message:'Training not restored',predicate:()=>Boolean(q('.fitness-training-selector'))});
      }
    });
    expect(result).toEqual({collapsed:true,firstPage:'Showing 1–25 of 126',limits:['25','50','100'],lastPage:{count:1,text:'Showing 126–126 of 126',rare:true},previous:25,second:'Showing 26–50 of 126',fifty:{count:50,text:'Showing 1–50 of 126'},hundred:100,savedSize:100,searchResult:{count:1,text:'Showing 1–1 of 1'},dayResult:1,combined:0,reasonResult:{open:true,count:1,value:'"Travel"',reason:'Travel'},unchanged:true,missingResult:{count:1,value:'null'},noOverflow:true,reopenedCollapsed:true,restoredSize:'100',initialControls:{clearHidden:true,resetHidden:true,searchIcon:true,openLabel:'Open note',openTitle:'Open note',statusIcon:true,sizeCompact:true,flatFilters:true},activeControls:true,cleared:{value:'',count:100,clearHidden:true,resetHidden:true,focused:true},layouts:[700,390,320].map(size=>({size,noOverflow:true,searchFits:true,searchWidth:true,journalFits:true,touch:true}))});
  });

  it('browses the exercise library and shares the renamed card with training', async () => {
    const result=await run(async ({app,lib:{waitUntil},fixtureRoot})=>{
      const plugin=app.plugins.plugins['fitness-tracker'];
      const dirs={programsFolder:fixtureRoot+'E2E-library/programs',resultsFolder:fixtureRoot+'E2E-library/results',exercisesFolder:fixtureRoot+'E2E-library/exercises'};
      for(const path of [fixtureRoot+'E2E-library',dirs.programsFolder,dirs.resultsFolder,dirs.exercisesFolder,dirs.exercisesFolder+'/nested'])await app.vault.createFolder(path);
      const imagePath=dirs.exercisesFolder+'/demo.png';
      await app.vault.createBinary(imagePath,Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0U8AAAAASUVORK5CYII='),c=>c.charCodeAt(0)).buffer);
      const cardPath=dirs.exercisesFolder+'/nested/renamed.md';
      const original='---\ntype: fitness-exercise\nexercise_id: shared\ntitle: Zebra exercise\naliases: [Rare alias]\ncategory: Custom category\nprimary_muscles: [Custom muscle]\nequipment: [Custom equipment]\nimage: "[['+imagePath+']]"\n---\n\n## Technique\nUnique instructions.\n';
      const file=await app.vault.create(cardPath,original);
      for(let i=0;i<26;i++)await app.vault.create(dirs.exercisesFolder+'/other-'+i+'.md','---\ntype: fitness-exercise\nexercise_id: other-'+i+'\ntitle: Exercise '+String(i).padStart(2,'0')+'\n---\n\nOther description.\n');
      await app.vault.create(dirs.exercisesFolder+'/ordinary.md','# Ordinary note');
      const workout={id:'day-1',title:'Day',blocks:[{id:'main',title:'Main',required:true,exercises:[{id:'item-1',exerciseId:'shared',name:'Old prescription name',sets:2,reps:'5'},{id:'item-2',exerciseId:'SHARED',name:'Same card',sets:1,reps:'4'}]}]};
      const program={format:'fitness-plan',schemaVersion:1,id:'library-program',version:1,title:'Library program',days:[workout]};
      const fence=String.fromCharCode(96).repeat(3);
      await app.vault.create(dirs.programsFolder+'/program.md',fence+'fitness-plan\n'+JSON.stringify(program)+'\n'+fence+'\n');
      Object.assign(plugin.settings,dirs,{language:'en',activeProgramId:program.id,libraryPageSize:25,programCycleStartDates:{}});
      await plugin.saveSettings();await plugin.openFitnessView();
      const view=app.workspace.getLeavesOfType('fitness-tracker-view')[0]?.view;
      await view.refresh();
      const pane=view.containerEl.querySelector('.fitness-root');
      const oldWidth=pane.style.width,oldMax=pane.style.maxWidth;
      const q=selector=>pane.querySelector(selector);
      const count=()=>pane.querySelectorAll('.fitness-library-card').length;
      const go=label=>{
        const target=[...pane.querySelectorAll('.fitness-tabs button')].find(b=>b.textContent.trim()===label);
        if(!target.getClientRects().length)q('.fitness-tab-more').click();
        target.click();
      };
      const change=(el,value)=>{el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}));};
      try{
        pane.style.width='390px';pane.style.maxWidth='390px';go('Exercises');
        await waitUntil({message:'Library not loaded',predicate:()=>count()===25});
        const initial={count:count(),more:q('.fitness-tab-more').classList.contains('contains-selected'),first:q('.fitness-library-card').textContent.includes('Exercise 00')};
        q('.fitness-library-next').click();
        const second={count:count(),last:Boolean(q('[data-exercise-id="shared"]'))};
        const search=q('.fitness-library-search');
        const searchFor=value=>{search.value=value;search.dispatchEvent(new Event('input',{bubbles:true}));};
        searchFor('zEbRa');
        const titleMatch=count()===1&&Boolean(q('[data-exercise-id="shared"]'));
        const excludedText=['Unique instructions','Custom category','Custom muscle','Custom equipment'].every(value=>{searchFor(value);return count()===0;});
        searchFor('rare alias');
        const filtered=count()===1&&Boolean(q('[data-exercise-id="shared"]'));
        change(q('.fitness-library-category'),'Custom category');
        change(q('.fitness-library-muscle'),'Custom muscle');
        change(q('.fitness-library-equipment'),'Custom equipment');
        const combined=count()===1;
        const row=q('.fitness-library-card');
        const thumbnail=Boolean(row.querySelector('img'))&&row.textContent.includes('Programs: 1');
        row.click();
        await waitUntil({message:'Detail not rendered',predicate:()=>Boolean(q('.fitness-library-usage'))});
        const detail=q('.fitness-library-detail');
        const content=detail.textContent.includes('Unique instructions.')&&detail.textContent.includes('Custom muscle')&&Boolean(detail.querySelector('.fitness-exercise-cover img'));
        const used=q('.fitness-library-usage').textContent.includes('Library program');
        q('.fitness-library-back').click();
        const preserved=q('.fitness-library-search').value==='rare alias'&&q('.fitness-library-equipment').value==='Custom equipment'&&count()===1;
        q('.fitness-journal-reset').click();
        change(q('.fitness-library-sort'),'usage');
        const usageSort=q('.fitness-library-card').dataset.exerciseId==='shared';
        change(q('.fitness-library-size'),'50');
        const all=count()===27&&plugin.settings.libraryPageSize===50;
        const widths=[];
        for(const size of [700,390,320]){
          pane.style.width=size+'px';pane.style.maxWidth=size+'px';
          widths.push(pane.scrollWidth<=pane.clientWidth+1&&q('.fitness-library-card').scrollWidth<=q('.fitness-library-card').clientWidth+1);
        }
        go('Training');
        await waitUntil({message:'Training not ready',predicate:()=>Boolean(q('.fitness-exercise-link'))});
        q('.fitness-exercise-link').click();
        await waitUntil({message:'Shared exercise preview missing',predicate:()=>Boolean(document.querySelector('.fitness-exercise-dialog .fitness-exercise-body'))&&document.querySelector('.fitness-exercise-dialog').textContent.includes('Unique instructions.')});
        const modal=document.querySelector('.fitness-exercise-dialog');
        const sameCard=modal.textContent.includes('Zebra exercise')&&Boolean(modal.querySelector('.fitness-exercise-cover img'));
        [...modal.querySelectorAll('button')].find(b=>b.textContent.trim()==='Cancel').click();
        return {initial,second,titleMatch,excludedText,filtered,combined,thumbnail,content,used,preserved,usageSort,all,widths,sameCard,unchanged:(await app.vault.read(file))===original};
      }finally{
        pane.style.width=oldWidth;pane.style.maxWidth=oldMax;
        plugin.settings.libraryPageSize=25;await plugin.saveSettings();
        go('Training');
        await waitUntil({message:'Training not restored',predicate:()=>Boolean(q('.fitness-training-selector'))});
      }
    });
    expect(result).toEqual({initial:{count:25,more:true,first:true},second:{count:2,last:true},titleMatch:true,excludedText:true,filtered:true,combined:true,thumbnail:true,content:true,used:true,preserved:true,usageSort:true,all:true,widths:[true,true,true],sameCard:true,unchanged:true});
  });

  it('creates, edits and removes an unused exercise without losing user properties',async()=>{
    const result=await run(async ({app,lib:{waitUntil},fixtureRoot})=>{
      const plugin=app.plugins.plugins['fitness-tracker'];
      const dirs={programsFolder:fixtureRoot+'E2E-exercise-edit/programs',resultsFolder:fixtureRoot+'E2E-exercise-edit/results',exercisesFolder:fixtureRoot+'E2E-exercise-edit/exercises'};
      for(const path of [fixtureRoot+'E2E-exercise-edit',dirs.programsFolder,dirs.resultsFolder,dirs.exercisesFolder])await app.vault.createFolder(path);
      Object.assign(plugin.settings,dirs,{language:'en',activeProgramId:'',libraryPageSize:25});
      await plugin.saveSettings();await plugin.openFitnessView();
      const view=app.workspace.getLeavesOfType('fitness-tracker-view')[0].view;
      await view.refresh();
      const pane=view.containerEl.querySelector('.fitness-root');
      const tab=[...pane.querySelectorAll('.fitness-tabs button')].find(b=>b.textContent.trim()==='Exercises');
      if(!tab.getClientRects().length)pane.querySelector('.fitness-tab-more').click();
      tab.click();
      const q=selector=>pane.querySelector(selector);
      const modal=()=>document.querySelector('.fitness-exercise-editor');
      const fill=(el,value)=>{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));};
      await waitUntil({message:'Add exercise missing',predicate:()=>Boolean(q('.fitness-library-add'))});
      q('.fitness-library-add').click();
      await waitUntil({message:'Editor missing',predicate:()=>Boolean(modal())});
      fill(modal().querySelector('.fitness-exercise-editor-name'),'New exercise');
      const classification=()=>modal().querySelector('.fitness-exercise-classification');
      const tags=()=>[...modal().querySelectorAll('.fitness-exercise-tag-field')];
      const input=field=>field.querySelector('input');
      const addTag=(field,value,enter=false)=>{
        fill(input(field),value);
        const add=field.querySelector('.fitness-exercise-tag-add');
        if(add.disabled)throw Error('Tag addition unexpectedly disabled');
        if(enter)input(field).dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
        else add.click();
        if(input(field).value||!add.disabled)throw Error('Tag input did not reset after adding');
      };
      if(!classification().open||tags().length!==4||tags().some(field=>!field.querySelector('.fitness-exercise-tag-add').disabled))
        throw Error('New exercise should expose empty compact classification inputs');
      addTag(tags()[0],'Alias, one',true);addTag(tags()[0],'Alias, one');
      if(tags()[0].querySelectorAll('.fitness-exercise-chip').length!==1)throw Error('Duplicate tag was added');
      addTag(tags()[1],'Chest',true);addTag(tags()[2],'Triceps');addTag(tags()[3],'Temporary gear');
      tags()[3].querySelector('.fitness-exercise-tag-remove').click();
      if(tags()[3].querySelector('.fitness-exercise-chip'))throw Error('Removed tag remains');
      fill(input(tags()[3]),'Mat');
      classification().querySelector('summary').click();
      const overview=classification().querySelector('.fitness-exercise-classification-summary');
      if(classification().open||!overview.textContent.includes('Chest')||!overview.textContent.includes('Triceps')||!overview.textContent.includes('Mat')||overview.textContent.includes('Temporary gear'))
        throw Error('Collapsed classification did not reflect the current draft');
      fill(modal().querySelector('.fitness-exercise-editor-description'),'## Technique\n\nKeep this text.');
      const upload=modal().querySelector('.fitness-exercise-upload');
      if(!upload.hidden||!modal().querySelector('.fitness-exercise-cover-upload')||!modal().querySelector('.fitness-exercise-choose-image'))
        throw Error('Cover actions should use localized buttons and hidden file input');
      const data=new DataTransfer();
      data.items.add(new File([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0U8AAAAASUVORK5CYII='),c=>c.charCodeAt(0))],'local.png',{type:'image/png'}));
      upload.files=data.files;upload.dispatchEvent(new Event('change',{bubbles:true}));
      modal().querySelector('.fitness-exercise-save').click();
      await waitUntil({message:'Created card missing',predicate:()=>Boolean(q('.fitness-library-edit'))});
      const file=app.vault.getMarkdownFiles().find(f=>f.path.startsWith(dirs.exercisesFolder+'/'));
      const original=await app.vault.read(file);
      const attachment=app.vault.getFiles().find(f=>f.path.startsWith(dirs.exercisesFolder+'/attachments/'));
      const propertiesSaved=['Alias, one','Chest','Triceps','Mat'].every(value=>original.includes(value))&&!original.includes('Temporary gear');
      const created=original.includes('New exercise')&&original.includes('Keep this text.')&&Boolean(attachment)&&Boolean(q('.fitness-exercise-cover img'))&&propertiesSaved;
      await app.vault.process(file,text=>text.replace('type: fitness-exercise','type: fitness-exercise\ncustom: preserve'));
      q('.fitness-library-edit').click();
      await waitUntil({message:'Edit dialog missing',predicate:()=>Boolean(modal())});
      fill(modal().querySelector('.fitness-exercise-editor-name'),'Renamed exercise');
      if(classification().open||!classification().querySelector('.fitness-exercise-classification-summary').textContent.includes('Mat'))
        throw Error('Existing card classification should start collapsed with saved values');
      classification().querySelector('summary').click();
      if(!classification().open||!tags()[0].querySelector('.fitness-exercise-chip').textContent.includes('Alias, one')||
        !tags()[1].querySelector('.fitness-exercise-chip').textContent.includes('Chest')||
        !tags()[2].querySelector('.fitness-exercise-chip').textContent.includes('Triceps')||
        !tags()[3].querySelector('.fitness-exercise-chip').textContent.includes('Mat'))
        throw Error('Saved tag values not restored when disclosure opened');
      classification().querySelector('summary').click();
      const coverOpen=modal().querySelector('.fitness-exercise-cover-open');
      if(!coverOpen||!coverOpen.title||!coverOpen.querySelector('img'))throw Error('Cover thumbnail preview action missing');
      coverOpen.click();
      await waitUntil({message:'Cover enlargement missing',predicate:()=>!!document.querySelector('.fitness-ai-image-preview-frame img')});
      const enlarged=document.querySelector('.fitness-ai-image-preview');
      [...enlarged.querySelectorAll('button')].find(b=>b.textContent.trim()==='Close').click();
      await waitUntil({message:'Cover enlargement not closed',predicate:()=>!document.querySelector('.fitness-ai-image-preview')});
      modal().querySelector('.fitness-exercise-unlink-image').click();
      modal().querySelector('.fitness-exercise-save').click();
      await waitUntil({message:'Edited card missing',predicate:()=>Boolean(q('.fitness-library-detail-heading'))&&q('.fitness-library-detail-heading').textContent.includes('Renamed exercise')});
      const updated=await app.vault.read(file);
      const edited=updated.includes('custom: preserve')&&updated.includes('Keep this text.')&&!q('.fitness-exercise-cover img')&&Boolean(app.vault.getAbstractFileByPath(attachment.path))&&['Alias, one','Chest','Triceps','Mat'].every(value=>updated.includes(value));
      q('.fitness-library-delete').click();
      await waitUntil({message:'Delete confirmation missing',predicate:()=>Boolean(document.querySelector('.fitness-exercise-confirm-delete'))});
      // The isolated vault is on /tmp, where the system trash may be unavailable.
      // Test recoverable Obsidian-local trash, then restore the harness setting.
      if(typeof app.vault.getConfig!=='function'||typeof app.vault.setConfig!=='function')
        throw new Error('Test vault trash configuration API unavailable');
      const originalPath=file.path;
      const previousTrash=app.vault.getConfig('trashOption');
      let trashed=false;
      try{
        await app.vault.setConfig('trashOption','local');
        if(app.vault.getConfig('trashOption')!=='local')throw new Error('Could not select vault-local trash');
        document.querySelector('.fitness-exercise-confirm-delete').click();
        await waitUntil({message:'Deleted card still visible',predicate:()=>!app.vault.getAbstractFileByPath(originalPath)&&Boolean(q('.fitness-library-add'))&&!q('.fitness-library-card')});
        const pending=['.trash'];
        while(pending.length&&!trashed){
          const trash=await app.vault.adapter.list(pending.pop());
          pending.push(...trash.folders);
          for(const path of trash.files){
            if(await app.vault.adapter.read(path)===updated){trashed=true;break;}
          }
        }
      }finally{
        await app.vault.setConfig('trashOption',previousTrash);
      }
      return {created,edited,deleted:!app.vault.getAbstractFileByPath(originalPath),attachmentRetained:Boolean(app.vault.getAbstractFileByPath(attachment.path)),trashed};
    });
    expect(result).toEqual({created:true,edited:true,deleted:true,attachmentRetained:true,trashed:true});
  });

  it('inserts existing and staged images into exercise descriptions and writes only on save',async()=>{
    const result=await run(async ({app,lib:{waitUntil},fixtureRoot})=>{
      const plugin=app.plugins.plugins['fitness-tracker'];
      const dirs={programsFolder:fixtureRoot+'E2E-inline/programs',resultsFolder:fixtureRoot+'E2E-inline/results',exercisesFolder:fixtureRoot+'E2E-inline/exercises'};
      for(const path of [fixtureRoot+'E2E-inline',dirs.programsFolder,dirs.resultsFolder,dirs.exercisesFolder,fixtureRoot+'E2E-inline/shared'])await app.vault.createFolder(path);
      const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
      const png=bytes('iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEElEQVR4nGP8zwAFTDAGAwATKQED8NgHhAAAAABJRU5ErkJggg==');
      const gif=bytes('R0lGODlhAwACAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAAAwACAAAIBgABCBwYEAAh+QQBCgABACwAAAAAAwACAIEAAP8AAAAAAAAAAAAIBgABCBwYEAA7');
      const shared=await app.vault.createBinary(fixtureRoot+'E2E-inline/shared/local.png',png.buffer);
      Object.assign(plugin.settings,dirs,{language:'en',activeProgramId:'',libraryPageSize:25});
      await plugin.saveSettings();await plugin.openFitnessView();
      const view=app.workspace.getLeavesOfType('fitness-tracker-view')[0].view;
      await view.refresh();
      const pane=view.containerEl.querySelector('.fitness-root');
      const tab=[...pane.querySelectorAll('.fitness-tabs button')].find(b=>b.textContent.trim()==='Exercises');
      if(!tab.getClientRects().length)pane.querySelector('.fitness-tab-more').click();
      tab.click();
      const q=selector=>pane.querySelector(selector);
      const modal=()=>document.querySelector('.fitness-exercise-editor');
      const body=()=>modal().querySelector('.fitness-exercise-editor-description');
      const fill=(el,value)=>{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));};
      const attachments=()=>app.vault.getFiles().filter(f=>f.path.startsWith(dirs.exercisesFolder+'/attachments/'));
      const open=async()=>{
        await waitUntil({message:'Add exercise missing',predicate:()=>!!q('.fitness-library-add')});
        q('.fitness-library-add').click();
        await waitUntil({message:'Exercise editor missing',predicate:()=>!!bodySafe()});
      };
      const bodySafe=()=>modal()?.querySelector('.fitness-exercise-editor-description');
      const stage=async(filename)=>{
        const upload=modal().querySelector('.fitness-exercise-inline-upload'),data=new DataTransfer();
        const previous=body().value;
        data.items.add(new File([gif],filename,{type:'image/gif'}));
        upload.files=data.files;upload.dispatchEvent(new Event('change',{bubbles:true}));
        await waitUntil({message:'Inline upload did not finish',predicate:()=>body().value!==previous&&body().value.includes('fitness-pending-image:')&&!modal().querySelector('.fitness-exercise-save').disabled});
      };
      try{
        await open();
        fill(modal().querySelector('.fitness-exercise-editor-name'),'Cancelled draft');
        const description=modal().querySelector('.fitness-exercise-description-panel');
        const heading=description.querySelector('.fitness-exercise-description-heading');
        const toolbar=description.querySelector('.fitness-exercise-inline-actions');
        const status=description.querySelector('.fitness-exercise-inline-status');
        const hint=status.querySelector('.fitness-exercise-inline-hint');
        const count=status.querySelector('.fitness-exercise-inline-count');
        // Flex items are blockified by CSS: inline-flex computes to flex when
        // the button is a direct child of the flex toolbar. Test the actual
        // layout and alignment, not an authored display keyword.
        const buttons=[...toolbar.querySelectorAll('button')];
        const writingStyle=getComputedStyle(body());
        const layoutChecks={
          label:!!heading&&heading.htmlFor===body().id&&!!body().getAttribute('aria-label'),
          headingBeforeToolbar:!!(heading?.compareDocumentPosition(toolbar)&Node.DOCUMENT_POSITION_FOLLOWING),
          toolbarBeforeBody:!!(toolbar.compareDocumentPosition(body())&Node.DOCUMENT_POSITION_FOLLOWING),
          bodyBeforeStatus:!!(body().compareDocumentPosition(status)&Node.DOCUMENT_POSITION_FOLLOWING),
          countBeforeHint:!!(count.compareDocumentPosition(hint)&Node.DOCUMENT_POSITION_FOLLOWING),
          emptyStatus:count.hidden&&!!hint.textContent.trim(),
          integratedEditor:toolbar.parentElement===body().parentElement&&body().parentElement===status.parentElement,
          formatLabels:[...toolbar.querySelectorAll('.fitness-exercise-format-tools button')].length===5&&
            [...toolbar.querySelectorAll('.fitness-exercise-format-tools button')].every(b=>!!b.getAttribute('aria-label')&&!!b.title),
          writingHeight:body().getBoundingClientRect().height>=180,
          resize:writingStyle.resize==='vertical',
          tools:buttons.length===7&&buttons.every(b=>{
            const style=getComputedStyle(b);
            return ['flex','inline-flex'].includes(style.display)&&style.alignItems==='center'&&!!b.querySelector('svg');
          })
        };
        if(Object.values(layoutChecks).some(ok=>!ok))
          throw Error('Description editor layout: '+JSON.stringify({checks:layoutChecks,height:body().getBoundingClientRect().height,resize:writingStyle.resize,buttons:buttons.map(b=>getComputedStyle(b).display)}));
        const dialog=modal(),oldWidth=dialog.style.width,oldMax=dialog.style.maxWidth;
        try{
          const scroll=dialog.querySelector('.fitness-exercise-editor-body');
          const footer=dialog.querySelector('.fitness-exercise-editor-footer');
          const general=dialog.querySelector('.fitness-exercise-general-fields');
          const classification=dialog.querySelector('.fitness-exercise-classification-fields');
          for(const width of [640,360]){
            dialog.style.width=width+'px';dialog.style.maxWidth=width+'px';
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
            const columns=width===640?2:1;
            const layout={
              general:getComputedStyle(general).gridTemplateColumns.split(' ').length===columns,
              classification:getComputedStyle(classification).gridTemplateColumns.split(' ').length===columns,
              generalOrder:general.children[0].querySelector('.fitness-exercise-editor-name')!==null&&
                general.children[1].querySelector('input')!==null&&general.children[2].classList.contains('fitness-exercise-full-field'),
              generalRatio:width!==640||general.children[0].getBoundingClientRect().width>general.children[1].getBoundingClientRect().width*1.5,
              inlineTags:[...dialog.querySelectorAll('.fitness-exercise-tag-field')].every(field=>field.contains(field.querySelector('.fitness-exercise-chips'))&&
                field.contains(field.querySelector('.fitness-exercise-tag-add'))&&field.scrollWidth<=field.clientWidth+1),
              noOverflow:description.scrollWidth<=description.clientWidth+1&&toolbar.scrollWidth<=toolbar.clientWidth+1&&
                body().getBoundingClientRect().width<=description.clientWidth+1,
              order:toolbar.getBoundingClientRect().bottom<=body().getBoundingClientRect().top+1&&
                body().getBoundingClientRect().bottom<=status.getBoundingClientRect().top+1,
              footerSeparate:footer.parentElement===scroll.parentElement&&footer.lastElementChild.textContent.trim()==='Cancel'
            };
            scroll.scrollTop=0;const top=footer.getBoundingClientRect().top;
            scroll.scrollTop=scroll.scrollHeight;
            layout.footerFixed=Math.abs(footer.getBoundingClientRect().top-top)<=1&&
              footer.getBoundingClientRect().bottom<=dialog.getBoundingClientRect().bottom+1;
            scroll.scrollTop=0;
            if(Object.values(layout).some(ok=>!ok))throw Error('Exercise editor layout at '+width+': '+JSON.stringify(layout));
          }
        }finally{dialog.style.width=oldWidth;dialog.style.maxWidth=oldMax;}
        fill(body(),'Sample text');
        body().setSelectionRange(0,6);
        toolbar.querySelector('.fitness-exercise-format-bold').click();
        if(body().value!=='**Sample** text')throw Error('Bold formatting did not preserve source');
        toolbar.querySelector('.fitness-exercise-format-bold').click();
        if(body().value!=='Sample text')throw Error('Bold formatting did not toggle');
        body().setSelectionRange(0,0);
        toolbar.querySelector('.fitness-exercise-format-heading').click();
        if(body().value!=='## Sample text')throw Error('Heading formatting did not preserve source');
        fill(body(),'');body().setSelectionRange(0,0);
        await stage('cancel.gif');
        if(count.hidden||count.querySelector('.fitness-ai-summary-value')?.textContent!=='1'||!count.querySelector('svg'))
          throw Error('Pending attachment status should use the shared icon and emphasized count');
        const noWriteBeforeCancel=attachments().length===0;
        [...modal().querySelectorAll('button')].find(b=>b.textContent.trim()==='Cancel').click();
        await waitUntil({message:'Cancelled editor still open',predicate:()=>!modal()});
        const cancelled=attachments().length===0&&!app.vault.getMarkdownFiles().some(f=>f.path.startsWith(dirs.exercisesFolder+'/'));
        await open();
        fill(modal().querySelector('.fitness-exercise-editor-name'),'Inline image fixture');
        fill(body(),'BeforeAfter');body().setSelectionRange(6,6);
        modal().querySelector('.fitness-exercise-inline-choose').click();
        await waitUntil({message:'Vault image picker missing',predicate:()=>!!document.querySelector('.prompt input')});
        const search=document.querySelector('.prompt input');fill(search,shared.path);
        await waitUntil({message:'Local image not found',predicate:()=>[...document.querySelectorAll('.prompt .suggestion-item')].some(item=>item.textContent.includes(shared.path))});
        [...document.querySelectorAll('.prompt .suggestion-item')].find(item=>item.textContent.includes(shared.path)).click();
        const localInserted=body().value==='Before\n\n![['+shared.path+']]\n\nAfter';
        const original=body().value;
        body().setSelectionRange(body().value.length,body().value.length);
        await stage('removed.gif');
        fill(body(),original);
        const removed=attachments().length===0&&modal().querySelector('.fitness-exercise-inline-count').hidden;
        body().setSelectionRange(body().value.length,body().value.length);
        await stage('motion.gif');await stage('copy.gif');
        const staged=attachments().length===0&&modal().querySelector('.fitness-exercise-inline-count').textContent.includes('2');
        modal().querySelector('.fitness-exercise-save').click();
        await waitUntil({message:'Inline exercise not saved',predicate:()=>!modal()&&!!q('.fitness-library-edit')});
        const card=app.vault.getMarkdownFiles().find(f=>f.path.startsWith(dirs.exercisesFolder+'/'));
        const saved=await app.vault.read(card),files=attachments();
        const binary=files.length===1&&new Uint8Array(await app.vault.readBinary(files[0])).every((v,i)=>v===gif[i])&&files[0].stat.size===gif.length;
        const correctLinks=files.length===1&&saved.includes('![['+files[0].path+'|motion.gif]]')&&saved.includes('![['+files[0].path+'|copy.gif]]')&&saved.includes(original)&&!saved.includes('fitness-pending-image:')&&!saved.includes('removed.gif');
        const localUnchanged=new Uint8Array(await app.vault.readBinary(shared)).every((v,i)=>v===png[i])&&shared.stat.size===png.length;
        return {noWriteBeforeCancel,cancelled,localInserted,removed,staged,binary,correctLinks,localUnchanged};
      }finally{
        // A failed assertion must not leave the editor open for the next
        // scenario in this shared, harness-owned Obsidian instance.
        const remaining=modal();
        if(remaining){
          const cancel=[...remaining.querySelectorAll('button')].find(b=>b.textContent.trim()==='Cancel');
          if(cancel&&!cancel.disabled)cancel.click();
        }
      }
    });
    expect(result).toEqual({noWriteBeforeCancel:true,cancelled:true,localInserted:true,removed:true,staged:true,binary:true,correctLinks:true,localUnchanged:true});
  },60000);

  it('links shared library exercises to programs and snapshots current titles without rewriting history',async()=>{
    const result=await run(async ({app,lib:{waitUntil},fixtureRoot})=>{
      const plugin=app.plugins.plugins['fitness-tracker'];
      const dirs={programsFolder:fixtureRoot+'E2E-linked/programs',resultsFolder:fixtureRoot+'E2E-linked/results',exercisesFolder:fixtureRoot+'E2E-linked/exercises'};
      for(const path of [fixtureRoot+'E2E-linked',dirs.programsFolder,dirs.resultsFolder,dirs.exercisesFolder])await app.vault.createFolder(path);
      const card=await app.vault.create(dirs.exercisesFolder+'/renamed.md','---\ntype: fitness-exercise\nexercise_id: shared-link\ntitle: Shared exercise\naliases: [Rare shared]\n---\n\nTechnique.\n');
      const workout={id:'day-1',title:'Day',blocks:[{id:'main',title:'Main',required:true,exercises:[{id:'legacy',name:'Legacy exercise',sets:2,reps:'5'}]}]};
      const p={format:'fitness-plan',schemaVersion:1,id:'linked-program',version:1,title:'Linked program',days:[workout,{id:'day-2',title:'Rest',kind:'recovery',blocks:[]}]};
      const fence=String.fromCharCode(96).repeat(3);
      const serialize=(kind,value)=>fence+kind+'\n'+JSON.stringify(value)+'\n'+fence+'\n';
      const programFile=await app.vault.create(dirs.programsFolder+'/program.md',serialize('fitness-plan',p));
      const historic={format:'fitness-result',schemaVersion:1,id:'linked-history',programId:p.id,programVersion:1,workoutId:workout.id,workoutTitle:workout.title,occurredAt:'2025-01-01T10:00:00Z',status:'done',planSnapshot:workout};
      const historicalText=serialize('fitness-result',historic);
      const historicalFile=await app.vault.create(dirs.resultsFolder+'/history.md',historicalText);
      Object.assign(plugin.settings,dirs,{language:'en',activeProgramId:p.id,programCycleStartDates:{},sameDayPolicy:'update'});
      await plugin.saveSettings();await plugin.openFitnessView();
      const view=app.workspace.getLeavesOfType('fitness-tracker-view')[0].view;
      await view.refresh();
      const pane=view.containerEl.querySelector('.fitness-root');
      const button=(root,text)=>[...root.querySelectorAll('button')].find(b=>b.textContent.trim()===text);
      const editor=()=>document.querySelector('.fitness-program-editor');
      const fill=(el,value)=>{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));};
      button(pane,'Programs').click();
      await waitUntil({message:'Program missing',predicate:()=>Boolean(pane.querySelector('.fitness-program-entry'))});
      button(pane.querySelector('.fitness-program-entry'),'Edit program').click();
      await waitUntil({message:'Editor missing',predicate:()=>Boolean(editor()?.querySelector('.fitness-program-add-existing'))});
      const legacy=editor().querySelector('.fitness-editor-exercise');
      const days=[...editor().querySelectorAll('details.fitness-program-day')];
      const initiallyCompact=days.length===2&&days[0].open&&!days[1].open&&editor().querySelector('details.fitness-editor-block').open&&!legacy.open;
      const daySummary=days[0].querySelector(':scope > summary');
      const block=editor().querySelector('details.fitness-editor-block');
      const blockSummary=block.querySelector(':scope > summary');
      const noDuplicateNames=!days[0].querySelector(':scope > .fitness-editor-disclosure-content > .fitness-field')&&!block.querySelector(':scope > .fitness-editor-disclosure-content > .fitness-field');
      daySummary.querySelector('.fitness-editor-rename').click();
      const dayInput=daySummary.querySelector('.fitness-editor-heading-input');
      const renameOpened=Boolean(dayInput)&&days[0].open;
      fill(dayInput,'Renamed day');
      const confirmRename=daySummary.querySelector('.fitness-editor-rename');
      const checkShown=confirmRename.classList.contains('is-confirming')&&confirmRename.getAttribute('aria-label')==='Confirm name';
      confirmRename.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true}));
      confirmRename.click();
      const checkCommitted=checkShown&&!daySummary.querySelector('.fitness-editor-heading-input')&&daySummary.querySelector('.fitness-editor-heading-title').textContent==='Renamed day'&&!confirmRename.classList.contains('is-confirming')&&confirmRename.getAttribute('aria-label')==='Rename day'&&days[0].open;
      blockSummary.querySelector('.fitness-editor-rename').click();
      const cancelledInput=blockSummary.querySelector('.fitness-editor-heading-input');
      fill(cancelledInput,'Discard this');
      cancelledInput.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true,cancelable:true}));
      if(!editor()?.isConnected)throw new Error('Escape during inline rename closed the program editor');
      if(blockSummary.querySelector('.fitness-editor-heading-input'))throw new Error('Escape did not exit inline rename');
      const renameCancelled=blockSummary.querySelector('.fitness-editor-heading-title').textContent==='Main'&&block.open;
      blockSummary.querySelector('.fitness-editor-rename').click();
      const blockInput=blockSummary.querySelector('.fitness-editor-heading-input');
      fill(blockInput,'Renamed block');
      blockInput.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
      const toggle=blockSummary.querySelector('.fitness-program-block-type');
      const blockMeta=blockSummary.querySelector('.fitness-program-block-meta');
      toggle.click();
      const toggleIndependent=toggle.getAttribute('aria-pressed')==='false'&&blockMeta.textContent.includes('Additional workout')&&block.open;
      toggle.click();
      const headingBehavior=noDuplicateNames&&renameOpened&&checkCommitted&&renameCancelled&&toggleIndependent&&toggle.getAttribute('aria-pressed')==='true'&&blockMeta.textContent.includes('Main workout')&&block.open&&days[0].open;
      legacy.querySelector('summary').click();
      const legacyRetained=legacy.open&&legacy.querySelector('input').value==='Legacy exercise';
      legacy.querySelector('summary').click();
      if(!editor()?.isConnected)throw new Error('Program editor closed during heading controls');
      editor().querySelector('.fitness-program-add-existing').click();
      await waitUntil({message:'Library picker missing',predicate:()=>Boolean(document.querySelector('.prompt input'))});
      fill(document.querySelector('.prompt input'),'Rare shared');
      await waitUntil({message:'Alias did not find card',predicate:()=>[...document.querySelectorAll('.prompt .suggestion-item')].some(item=>item.textContent.includes('Shared exercise'))});
      [...document.querySelectorAll('.prompt .suggestion-item')].find(item=>item.textContent.includes('Shared exercise')).click();
      await waitUntil({message:'Linked row missing',predicate:()=>editor()?.querySelectorAll('.fitness-editor-exercise').length===2});
      const linked=editor().querySelectorAll('.fitness-editor-exercise')[1];
      const addedExpanded=linked.open&&!editor().querySelector('.fitness-editor-exercise').open;
      // Inspect actual modal geometry, not only CSS declarations. A previous
      // flex/grid alignment conflict shrank the entire load group to the right.
      const modal=editor(),body=modal.querySelector('.fitness-program-editor-body');
      const oldWidth=modal.style.width,oldMaxWidth=modal.style.maxWidth;
      const layoutChecks=[],extremeChecks=[];
      try{
        for(const width of [900,600,390,320]){
          modal.style.width=width+'px';modal.style.maxWidth=width+'px';
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          const headingAlignment=[...modal.querySelectorAll('details.fitness-program-day[open] > summary,details.fitness-editor-block[open] > summary')].every(summary=>{
            const action=summary.querySelector('.fitness-editor-rename');
            action.click();
            const input=summary.querySelector('.fitness-editor-heading-input');
            const a=action.getBoundingClientRect(),i=input.getBoundingClientRect();
            const aligned=Math.abs((a.top+a.bottom)/2-(i.top+i.bottom)/2)<=2;
            action.click();
            return aligned&&!summary.querySelector('.fitness-editor-heading-input');
          });
          const cardRect=linked.getBoundingClientRect();
          const style=getComputedStyle(linked);
          const left=cardRect.left+parseFloat(style.borderLeftWidth)+parseFloat(style.paddingLeft);
          const right=cardRect.right-parseFloat(style.borderRightWidth)-parseFloat(style.paddingRight);
          const fullWidth=selector=>{
            const rect=linked.querySelector(selector).getBoundingClientRect();
            return Math.abs(rect.left-left)<=2&&Math.abs(rect.right-right)<=2;
          };
          const bodyRect=body.getBoundingClientRect();
          const usableLeft=bodyRect.left+body.clientLeft;
          const usableRight=usableLeft+body.clientWidth;
          const focusClearance=[...body.querySelectorAll(':scope > .fitness-field input,:scope > .fitness-field textarea')].every(input=>{
            input.focus({preventScroll:true});
            const rect=input.getBoundingClientRect();
            return rect.left-usableLeft>=3&&usableRight-rect.right>=3;
          });
          const grid=linked.querySelector('.fitness-program-load-fields');
          const columns=getComputedStyle(grid).gridTemplateColumns.split(/\s+/).length;
          const expectedColumns=right-left<=380?1:right-left>=620?4:2;
          const footer=modal.querySelector('.fitness-program-editor-footer');
          const footerRect=footer.getBoundingClientRect();
          body.scrollTop=body.scrollHeight;
          const footerStable=Math.abs(footer.getBoundingClientRect().top-footerRect.top)<=1&&footerRect.bottom<=modal.getBoundingClientRect().bottom+1&&footerRect.top>=bodyRect.bottom-1;
          const dayCards=[...modal.querySelectorAll('details.fitness-program-day')];
          const dayGap=dayCards[1].getBoundingClientRect().top-dayCards[0].getBoundingClientRect().bottom;
          const daySeparation=dayGap>=15&&parseFloat(getComputedStyle(dayCards[0]).borderTopWidth)>=1;
          const headerControlsFit=[...modal.querySelectorAll('summary.fitness-editor-summary')].filter(s=>s.getClientRects().length).every(s=>{
            const bounds=s.getBoundingClientRect();
            const buttons=[...s.querySelectorAll(':scope > button.fitness-program-header-action,:scope > button.fitness-editor-rename')];
            const rects=buttons.map(button=>button.getBoundingClientRect());
            return rects.every(r=>r.left>=bounds.left-1&&r.right<=bounds.right+1&&Math.abs(r.width-r.height)<=1&&Math.abs(r.width-rects[0].width)<=1);
          });
          const noOverflow=headerControlsFit&&daySeparation&&body.scrollWidth<=body.clientWidth+1&&linked.scrollWidth<=linked.clientWidth+1&&grid.scrollWidth<=grid.clientWidth+1&&footerStable;
          const wideHeadersUnchanged=width!==900||[...modal.querySelectorAll('details.fitness-program-day[open] > summary,details.fitness-editor-block[open] > summary')].every(summary=>{
            const label=summary.querySelector('.fitness-editor-summary-label').getBoundingClientRect();
            const buttons=[...summary.querySelectorAll(':scope > button')];
            return buttons.every(button=>{
              const rect=button.getBoundingClientRect();
              return Math.abs((rect.top+rect.bottom)/2-(label.top+label.bottom)/2)<=2;
            });
          });
          layoutChecks.push(wideHeadersUnchanged&&headingAlignment&&fullWidth('.fitness-program-exercise-header')&&fullWidth('.fitness-program-load-fields')&&focusClearance&&columns===expectedColumns&&noOverflow);
        }
        // Below 320px this is a graceful fallback, not a fully supported layout.
        // Verify that header text remains readable and actions remain in bounds.
        for(const width of [260,240]){
          modal.style.width=width+'px';modal.style.maxWidth=width+'px';
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          const summaries=[...modal.querySelectorAll('summary.fitness-editor-summary')].filter(s=>s.getClientRects().length);
          extremeChecks.push(summaries.length>0&&summaries.every(summary=>{
            const label=summary.querySelector('.fitness-editor-summary-label,.fitness-program-exercise-label');
            const bounds=summary.getBoundingClientRect(),text=label.getBoundingClientRect();
            const actions=[...summary.querySelectorAll(':scope > button')];
            return text.width>=48&&actions.length>0&&actions.every(action=>{
              const rect=action.getBoundingClientRect();
              return rect.width>=43&&rect.left>=bounds.left-1&&rect.right<=bounds.right+1&&rect.top>=text.bottom-1;
            });
          }));
        }
      }finally{modal.style.width=oldWidth;modal.style.maxWidth=oldMaxWidth;}
      const editorLayout=layoutChecks.length===4&&layoutChecks.every(Boolean)&&extremeChecks.length===2&&extremeChecks.every(Boolean);
      fill(linked.querySelector('.fitness-program-sets'),'3');
      fill(linked.querySelector('.fitness-program-reps'),'8');
      fill(linked.querySelector('.fitness-program-weight'),'12.5');
      const liveSummary=linked.querySelector('.fitness-program-load-summary').textContent.includes('3 × 8')&&linked.querySelector('.fitness-program-load-summary').textContent.includes('12.5 kg');
      linked.querySelector('summary').click();
      const collapsedFields=linked.querySelector('.fitness-program-load-fields').getClientRects().length===0;
      linked.querySelector('summary').click();
      const retainedValues=linked.querySelector('.fitness-program-weight').value==='12.5';
      editor().querySelector('.fitness-program-add-new').click();
      await waitUntil({message:'New card editor missing',predicate:()=>Boolean(document.querySelector('.fitness-exercise-editor'))});
      fill(document.querySelector('.fitness-exercise-editor-name'),'New linked exercise');
      document.querySelector('.fitness-exercise-save').click();
      await waitUntil({message:'New exercise not attached',predicate:()=>editor()?.querySelectorAll('.fitness-editor-exercise').length===3});
      const updatedRows=editor().querySelectorAll('.fitness-editor-exercise');
      const expansionRetained=!updatedRows[0].open&&updatedRows[1].open&&updatedRows[2].open&&!editor().querySelectorAll('details.fitness-program-day')[1].open;
      const compactEditor=initiallyCompact&&addedExpanded&&liveSummary&&collapsedFields&&retainedValues&&expansionRetained;
      button(editor(),'Save program').click();
      await waitUntil({message:'Program not saved',predicate:()=>!editor()&&pane.querySelector('.fitness-program-entry')?.textContent.includes('v2')});
      const saved=JSON.parse((await app.vault.read(programFile)).match(/\x60{3}fitness-plan\s*\n([\s\S]*?)\n\x60{3}/)[1]);
      const rows=saved.days[0].blocks[0].exercises;
      const headingsSaved=saved.days[0].title==='Renamed day'&&saved.days[0].blocks[0].title==='Renamed block'&&saved.days[0].blocks[0].required;
      const linkedCorrect=rows[1].exerciseId==='shared-link'&&rows[1].id!=='shared-link'&&rows[1].sets===3&&rows[1].reps==='8'&&rows[1].weightKg===12.5;
      const newCorrect=rows[2].name==='New linked exercise'&&rows[2].exerciseId!==rows[2].id&&app.vault.getMarkdownFiles().some(f=>f.path===dirs.exercisesFolder+'/'+rows[2].exerciseId+'.md');
      const oldProgram=await app.vault.read(programFile);
      await app.vault.process(card,text=>text.replace('title: Shared exercise','title: Updated shared exercise'));
      button(pane,'Training').click();
      await waitUntil({message:'Renamed exercise not shown',predicate:()=>[...pane.querySelectorAll('.fitness-exercise-name')].some(el=>el.textContent==='Updated shared exercise')&&Boolean(pane.querySelector('.fitness-result-buttons button'))});
      const nameChanged=await app.vault.read(programFile)===oldProgram;
      pane.querySelector('.fitness-result-buttons button').click();
      await waitUntil({message:'New session not recorded',predicate:()=>app.vault.getMarkdownFiles().filter(f=>f.path.startsWith(dirs.resultsFolder+'/')).length===2});
      const newResult=app.vault.getMarkdownFiles().find(f=>f.path.startsWith(dirs.resultsFolder+'/')&&f!==historicalFile);
      const session=JSON.parse((await app.vault.read(newResult)).match(/\x60{3}fitness-result\s*\n([\s\S]*?)\n\x60{3}/)[1]);
      const snapshot=session.planSnapshot.blocks[0].exercises[1];
      const snapshotCorrect=snapshot.name==='Updated shared exercise'&&snapshot.exerciseId==='shared-link'&&snapshot.weightKg===12.5;
      return {legacyRetained,linkedCorrect,newCorrect,nameChanged,snapshotCorrect,editorLayout,compactEditor,headingBehavior,headingsSaved,historyIntact:await app.vault.read(historicalFile)===historicalText};
    });
    expect(result).toEqual({legacyRetained:true,linkedCorrect:true,newCorrect:true,nameChanged:true,snapshotCorrect:true,editorLayout:true,compactEditor:true,headingBehavior:true,headingsSaved:true,historyIntact:true});
  });

  it('reorders days, blocks and exercises through native menus without changing identities or history',async()=>{
    const result=await run(async ({app,lib:{waitUntil},fixtureRoot})=>{
      const plugin=app.plugins.plugins['fitness-tracker'];
      const dirs={programsFolder:fixtureRoot+'E2E-order/programs',resultsFolder:fixtureRoot+'E2E-order/results',exercisesFolder:fixtureRoot+'E2E-order/exercises'};
      for(const path of [fixtureRoot+'E2E-order',dirs.programsFolder,dirs.resultsFolder,dirs.exercisesFolder])await app.vault.createFolder(path);
      const main={id:'main',title:'Strength',required:true,exercises:[{id:'one',name:'First',sets:2,reps:'8'},{id:'two',name:'Second',durationMinutes:5}]};
      const optional={id:'optional',title:'Mobility',required:false,exercises:[{id:'three',name:'Third'}]};
      const day={id:'day-a',title:'Alpha',blocks:[main,optional]};
      const p={format:'fitness-plan',schemaVersion:1,id:'order-program',version:1,title:'Order program',days:[day,{id:'day-b',title:'Beta',kind:'recovery',blocks:[]}]};
      const fence=String.fromCharCode(96).repeat(3);
      const serialize=(kind,value)=>fence+kind+'\n'+JSON.stringify(value)+'\n'+fence+'\n';
      const original=serialize('fitness-plan',p);
      const file=await app.vault.create(dirs.programsFolder+'/program.md',original);
      const history=serialize('fitness-result',{format:'fitness-result',schemaVersion:1,id:'order-history',programId:p.id,programVersion:1,workoutId:day.id,workoutTitle:day.title,occurredAt:'2025-01-01T10:00:00Z',status:'done',planSnapshot:day});
      const historic=await app.vault.create(dirs.resultsFolder+'/history.md',history);
      Object.assign(plugin.settings,dirs,{language:'en',activeProgramId:p.id,programCycleStartDates:{}});
      await plugin.saveSettings();await plugin.openFitnessView();
      const view=app.workspace.getLeavesOfType('fitness-tracker-view')[0].view;
      await view.refresh();
      const pane=view.containerEl.querySelector('.fitness-root');
      const button=(root,text)=>[...root.querySelectorAll('button')].find(b=>b.textContent.trim()===text);
      const editor=()=>document.querySelector('.fitness-program-editor');
      const days=()=>[...editor().querySelectorAll('details.fitness-program-day')];
      const blocks=()=>[...editor().querySelectorAll('details.fitness-editor-block')];
      const rows=()=>[...editor().querySelectorAll('details.fitness-editor-exercise')];
      const name=node=>node.querySelector(':scope > summary strong').textContent;
      const move=async(node,direction)=>{
        const trigger=node.querySelector(':scope > summary > .fitness-program-order-menu');
        trigger.click();
        const item=()=>[...document.querySelectorAll('.menu .menu-item')].find(el=>el.getClientRects().length&&el.textContent.trim()===direction);
        await waitUntil({message:'Native order menu missing: '+direction,predicate:()=>Boolean(item())});
        item().click();
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      };
      button(pane,'Programs').click();
      await waitUntil({message:'Program missing',predicate:()=>Boolean(pane.querySelector('.fitness-program-entry'))});
      button(pane.querySelector('.fitness-program-entry'),'Edit program').click();
      await waitUntil({message:'Order editor missing',predicate:()=>Boolean(editor()?.querySelector('.fitness-program-order-menu'))});
      rows()[0].querySelector('summary').click();
      await move(rows()[0],'Move down');
      const exercisesMoved=name(rows()[0])==='Second'&&name(rows()[1])==='First'&&rows()[1].open&&!rows()[0].open&&rows()[1].querySelector('.fitness-program-sets').value==='2';
      await move(blocks()[1],'Move up');
      const blocksMoved=name(blocks()[0])==='Mobility'&&!blocks()[0].open&&name(blocks()[1])==='Strength'&&blocks()[1].open&&blocks()[0].querySelector('.fitness-program-block-type').getAttribute('aria-pressed')==='false';
      await move(days()[1],'Move up');
      const daysMoved=name(days()[0])==='Beta'&&!days()[0].open&&name(days()[1])==='Alpha'&&days()[1].open&&days()[0].querySelector('.fitness-program-day-number').textContent==='1'&&days()[1].querySelector('.fitness-program-day-number').textContent==='2';
      const beforeSave=await app.vault.read(file)===original;
      const deleteRetained=editor().querySelectorAll('.fitness-program-remove-day').length===2&&editor().querySelectorAll('.fitness-program-remove-block').length===2&&editor().querySelectorAll('.fitness-program-remove-prescription').length===3;
      button(editor(),'Save program').click();
      await waitUntil({message:'Reordered program not saved',predicate:()=>!editor()&&pane.querySelector('.fitness-program-entry')?.textContent.includes('v2')});
      const saved=JSON.parse((await app.vault.read(file)).match(/\x60{3}fitness-plan\s*\n([\s\S]*?)\n\x60{3}/)[1]);
      const persisted=saved.days.map(d=>d.id).join(',')==='day-b,day-a'&&saved.days[1].blocks.map(b=>b.id).join(',')==='optional,main'&&saved.days[1].blocks[1].exercises.map(e=>e.id).join(',')==='two,one'&&saved.days[1].blocks[1].exercises[1].sets===2&&saved.days[1].blocks[1].exercises[1].reps==='8'&&saved.days[1].blocks[0].required===false;
      return {exercisesMoved,blocksMoved,daysMoved,beforeSave,deleteRetained,persisted,historyIntact:await app.vault.read(historic)===history};
    });
    expect(result).toEqual({exercisesMoved:true,blocksMoved:true,daysMoved:true,beforeSave:true,deleteRetained:true,persisted:true,historyIntact:true});
  });

  it('navigates through More in a narrow pane and restores the desktop destinations', async () => {
    const result=await run(async ({app,lib:{waitUntil}})=>{
      const plugin=app.plugins.plugins['fitness-tracker'];
      await plugin.openFitnessView();
      const view=app.workspace.getLeavesOfType('fitness-tracker-view')[0]?.view;
      await view.refresh();
      const pane=view.containerEl.querySelector('.fitness-root');
      const originalWidth=pane.style.width,originalMax=pane.style.maxWidth;
      const nav=()=>pane.querySelector('.fitness-tabs');
      const more=()=>nav().querySelector('.fitness-tab-more');
      const destination=text=>[...nav().querySelectorAll('button')].find(b=>b.textContent.trim()===text);
      const visible=()=>[...nav().querySelectorAll('button')].filter(b=>b.getClientRects().length>0);
      try {
        pane.style.width='390px';pane.style.maxWidth='390px';
        await waitUntil({message:'More is not visible',predicate:()=>more().getClientRects().length>0});
        more().click();destination('Profile').click();
        await waitUntil({message:'Profile not rendered',predicate:()=>destination('Profile').getAttribute('aria-pressed')==='true'&&Boolean(pane.querySelector('.fitness-content textarea'))});
        const profileSelected=more().classList.contains('contains-selected')&&more().getAttribute('aria-expanded')==='false';
        more().click();destination('Work with AI').click();
        await waitUntil({message:'AI not rendered',predicate:()=>destination('Work with AI').getAttribute('aria-pressed')==='true'&&[...pane.querySelectorAll('.fitness-content button')].some(b=>b.textContent.trim()==='Prepare AI package')});
        const aiSelected=more().classList.contains('contains-selected');
        pane.style.width='700px';pane.style.maxWidth='700px';
        await waitUntil({message:'Desktop destinations not restored',predicate:()=>more().getClientRects().length===0&&visible().length===6});
        return {profileSelected,aiSelected,desktop:visible().map(b=>b.textContent.trim()),active:destination('Work with AI').getAttribute('aria-pressed')};
      } finally {
        pane.style.width=originalWidth;pane.style.maxWidth=originalMax;
        destination('Training').click();
        await waitUntil({message:'Training not restored',predicate:()=>destination('Training').getAttribute('aria-pressed')==='true'&&Boolean(pane.querySelector('.fitness-content'))});
      }
    });
    expect(result).toEqual({profileSelected:true,aiSelected:true,desktop:['Training','Programs','Progress','Exercises','Work with AI','Profile'],active:'true'});
  });

  it('persists settings and re-registers the command after re-enabling', async () => {
    const result=await run(async ({app}) => {
      const id='fitness-tracker';
      const original=app.plugins.plugins[id];
      if(!original) throw new Error('Plugin not enabled');
      original.settings.sameDayPolicy='create';
      original.settings.journalPageSize=50;
      await original.saveSettings();
      try {
        await app.plugins.disablePlugin(id);
        const absent=!app.plugins.plugins[id];
        await app.plugins.enablePlugin(id);
        const restored=app.plugins.plugins[id];
        if(!restored) throw new Error('Plugin failed to re-enable');
        return {absent,newInstance:restored!==original,policy:restored.settings.sameDayPolicy,journalPageSize:restored.settings.journalPageSize,
          command:Boolean(app.commands.commands[id+':open-fitness-tracker'])};
      } finally {
        if(!app.plugins.plugins[id]) await app.plugins.enablePlugin(id);
      }
    });
    expect(result).toEqual({absent:true,newInstance:true,policy:'create',journalPageSize:50,command:true});
  });
});
