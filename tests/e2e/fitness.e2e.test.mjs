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
