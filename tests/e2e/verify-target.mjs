import {beforeAll,inject} from 'vitest';
import {evalInObsidian} from 'obsidian-integration-testing';

// Verify actual renderer target before any suite can write fixtures.
beforeAll(async()=>{
  const vaultPath=inject('temporaryVaultPath');
  const configDirectory=inject('fitnessPermanentConfig');
  const fixturePrefix=inject('fitnessFixturePrefix');
  if(!vaultPath||!configDirectory||!fixturePrefix)throw Error('Permanent E2E context missing');
  await evalInObsidian({
    vaultPath,input:{expected:{vaultPath,configDirectory,fixturePrefix,version:process.env.OBSIDIAN_E2E_COMPAT_VERSION}},
    callback:({app,obsidianModule,expected})=>{
      if(app.vault.adapter.getBasePath()!==expected.vaultPath||app.vault.configDir!==expected.configDirectory||
         obsidianModule.apiVersion!==expected.version||
         !(app.vault.getAbstractFileByPath(expected.fixturePrefix.slice(0,-1)) instanceof obsidianModule.TFolder)||
         !app.plugins.plugins['fitness-tracker'])
        throw Error('Unexpected permanent E2E renderer target.');
    }
  });
});
