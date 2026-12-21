// Adapted from Linker4Obsidian (MIT): an owned CDP instance using the
// validated permanent workspace with its own configuration and fixtures.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createTransportFromOptions, evalInObsidian} from 'obsidian-integration-testing';

let transport;
export async function setup(project){
  const {FITNESS_E2E_VAULT:vaultPath,FITNESS_E2E_CONFIG:configDirectory,FITNESS_E2E_FIXTURES:fixturePrefix,
    OBSIDIAN_E2E_COMPAT_VERSION:version}=process.env;
  const root=path.join(fs.realpathSync(os.homedir()),'FitnessTracker-Test');
  assert.equal(vaultPath,path.join(root,'FitnessTracker-Test'));
  assert.equal(fs.realpathSync(vaultPath),vaultPath);
  assert.equal(fs.readFileSync(path.join(root,'.fitness-test-workspace'),'utf8'),'fitness-test-workspace-v1\n');
  assert.ok(fs.lstatSync(path.join(root,'.fitness-workspace-lock')).isDirectory(),'Workspace runner lock required');
  assert.match(configDirectory,/^\.obsidian-fitness-e2e-[a-zA-Z0-9]+$/);
  assert.match(fixturePrefix,/^Fitness-E2E-[a-zA-Z0-9]+\/$/);
  assert.ok(['1.13.4','1.13.7','1.15.1'].includes(version),'Explicit compatibility version required');
  const config=path.join(vaultPath,configDirectory);
  const fixtures=path.join(vaultPath,fixturePrefix.slice(0,-1));
  assert.equal(fs.realpathSync(config),config);
  assert.equal(fs.realpathSync(fixtures),fixtures);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(config,'community-plugins.json'),'utf8')),['fitness-tracker']);
  assert.ok(!fs.existsSync(path.join(config,'plugins/fitness-tracker/data.json')),'Test settings must start fresh');
  assert.ok(!fs.existsSync(path.join(vaultPath,'Fitness'))&&!fs.existsSync(path.join(vaultPath,'.trash')),
    'Reserved profile and trash paths must be isolated before startup');

  transport=await createTransportFromOptions({
    type:'obsidian-cdp',configDirectory,
    obsidianVersion:version,obsidianInstallerVersion:version,
    isObsidianAppVisible:process.env.OBSIDIAN_E2E_VISIBLE==='1',shouldSweepLeftovers:false
  });
  try{
    await transport.registerVault(vaultPath);
    const result=await evalInObsidian({transport,vaultPath,
      input:{expected:{vaultPath,configDirectory,fixturePrefix,version}},
      callback:async({app,obsidianModule,expected})=>{
        if(app.vault.adapter.getBasePath()!==expected.vaultPath||app.vault.configDir!==expected.configDirectory||
           obsidianModule.apiVersion!==expected.version||
           !(app.vault.getAbstractFileByPath(expected.fixturePrefix.slice(0,-1)) instanceof obsidianModule.TFolder))
          throw Error('Wrong permanent E2E vault/configuration/version/fixtures');
        if(!app.plugins.plugins['fitness-tracker'])await app.plugins.enablePlugin('fitness-tracker');
        if(!app.plugins.plugins['fitness-tracker'])throw Error('Fitness Tracker did not load');
        return {vault:app.vault.adapter.getBasePath(),config:app.vault.configDir,version:obsidianModule.apiVersion};
      }
    });
    assert.deepEqual(result,{vault:vaultPath,config:configDirectory,version});
    const endpoint=transport.getOwnedInstanceEndpoint();
    assert.ok(endpoint?.port,'Owned CDP endpoint unavailable');
    // Match the upstream Vitest adapter contract used by the existing suite.
    project.provide('obsidianTransport',{type:'obsidian-cdp',host:endpoint.host,port:endpoint.port,isHarnessOwnedInstance:true});
    project.provide('temporaryVaultPath',vaultPath);
    project.provide('fitnessPermanentConfig',configDirectory);
    project.provide('fitnessFixturePrefix',fixturePrefix);
    fs.writeFileSync(path.join(fixtures,'.verified-target.json'),JSON.stringify(result),{flag:'wx',mode:0o600});
    console.log('ALL desktop E2E suites will use:',result.vault,'(Obsidian '+result.version+')');
  }catch(error){await teardown();throw error;}
}
export async function teardown(){
  const instance=transport;
  transport=undefined;
  if(instance)await instance.dispose();
}
