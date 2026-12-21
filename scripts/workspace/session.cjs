'use strict';

const fs=require('node:fs');
const path=require('node:path');
const {workspaceName,pluginId,artifacts,stat,directory,regular,write,snapshotVault,openWorkspace,readBuild,buildHashes}=require('./files.cjs');

// The current plugin has a fixed Fitness/profile/profile.md path; native
// trash tests also require .trash. Park these roots outside the live vault
// for the run, never read real profile data into the isolated test settings.
const reserved=['Fitness','.trash'];
const pendingName='.fitness-e2e-pending';
function assertNoPending(root){
  if(stat(path.join(root,pendingName)))
    throw Error('Previous E2E session requires inspection: '+path.join(root,pendingName));
}
function createSession(root,source) {
  openWorkspace(root,{create:false});
  assertNoPending(root);
  const vault=path.join(root,workspaceName);
  const names=fs.readdirSync(vault);
  if(names.some(name=>/^(?:\.obsidian-fitness-e2e-|Fitness-E2E-)/i.test(name)))
    throw Error('Previous E2E session artifacts found; inspect them before another run.');
  if(names.some(name=>reserved.some(r=>r.toLowerCase()===name.toLowerCase()&&r!==name)))
    throw Error('Case-colliding reserved storage path in permanent vault.');
  const before=snapshotVault(vault);
  const build=readBuild(source);
  const backup=fs.mkdtempSync(path.join(root,'Reports','e2e-backup-'));
  const identity=fs.lstatSync(backup);
  const original=path.join(backup,'original'), parked=path.join(backup,'parked'), generated=path.join(backup,'generated');
  fs.cpSync(vault,original,{recursive:true,preserveTimestamps:true,errorOnExist:true,force:false});
  if(snapshotVault(original)!==before)throw Error('Recovery copy mismatch: '+backup);
  directory(parked);directory(generated);
  // Persist recovery identity before any rename. A crash or failed cleanup
  // must block even manual prepare/reset, not just another automated run.
  const pending=path.join(root,pendingName);
  const pendingContents=JSON.stringify({backup,vault})+'\n';
  fs.writeFileSync(pending,pendingContents,{flag:'wx',mode:0o600});
  const owned=[], moved=[], vacant=[];
  const move=(from,to)=>{
    if(stat(to))throw Error('Refusing to overwrite recovery path: '+to);
    fs.renameSync(from,to);
  };
  function temporary(prefix){
    const target=fs.mkdtempSync(path.join(vault,prefix));
    const {dev,ino}=fs.lstatSync(target);
    owned.push({target,dev,ino});
    return target;
  }
  function cleanup({keep=false}={}){
    // Move generated contents rather than deleting them in place. Restore
    // parked originals only into empty slots; retain private recovery on failure.
    try{
      for(const {target,dev,ino} of owned.reverse()){
        const info=stat(target);
        if(!info?.isDirectory()||info.dev!==dev||info.ino!==ino)
          throw Error('E2E directory identity changed: '+target);
        move(target,path.join(generated,path.basename(target)));
      }
      owned.length=0;
      for(const name of vacant){
        const target=path.join(vault,name);
        if(stat(target))move(target,path.join(generated,name));
      }
      vacant.length=0;
      for(const name of moved)move(path.join(parked,name),path.join(vault,name));
      moved.length=0;
      if(snapshotVault(vault)!==before)
        throw Error('Permanent vault changed outside E2E fixtures.');
      const current=stat(backup);
      if(!current?.isDirectory()||current.dev!==identity.dev||current.ino!==identity.ino)
        throw Error('Recovery copy identity changed.');
      if(!regular(pending)||fs.readFileSync(pending,'utf8')!==pendingContents)
        throw Error('Session recovery marker changed.');
      if(!keep)fs.rmSync(backup,{recursive:true});
      else console.log('Private E2E recovery and generated files retained:',backup);
      fs.unlinkSync(pending);
    }catch(error){throw Error(error.message+' Recovery copy: '+backup,{cause:error});}
  }
  try{
    for(const name of reserved){
      const target=path.join(vault,name);
      if(stat(target)){move(target,path.join(parked,name));moved.push(name);}
      vacant.push(name);
    }
    const config=temporary('.obsidian-fitness-e2e-');
    const fixtures=temporary('Fitness-E2E-');
    for(const name of artifacts)write(config,'plugins/'+pluginId+'/'+name,build[name]);
    // Never clone real plugin settings: E2E starts from synthetic defaults.
    write(config,'community-plugins.json',JSON.stringify([pluginId])+'\n');
    write(config,'app.json','{"alwaysUpdateLinks":true,"settingsPopoutWindow":false}\n');
    return {vault,configDirectory:path.basename(config),fixturePrefix:path.basename(fixtures)+'/',
      backup,sha256:buildHashes(build),cleanup};
  }catch(error){cleanup({keep:true});throw error;}
}
module.exports={createSession,assertNoPending};
