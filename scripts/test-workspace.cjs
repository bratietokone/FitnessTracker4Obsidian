'use strict';

// Local operator tool, never published with the plugin.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {spawn,execFileSync}=require('node:child_process');
const {workspaceName,pluginId,artifacts,id,stat,directory,contained,regular,write,openWorkspace,readBuild,buildHashes,snapshotVault}=require('./workspace/files.cjs');
const {createSession,assertNoPending}=require('./workspace/session.cjs');

const repo=path.resolve(__dirname,'..');
const example=workspaceName+'/Examples/Fitness Tracker.md';
const exampleContent='# Fitness Tracker test workspace\n\nUse synthetic training data only. Open Fitness Tracker with its command and verify the current development build.\n';
const versions=['1.15.1','1.13.4'];
function prepare(root,source,revision){
  const build=readBuild(source);
  openWorkspace(root);
  assertNoPending(root);
  const vault=path.join(root,workspaceName);
  snapshotVault(vault);
  const plugin=workspaceName+'/.obsidian/plugins/'+pluginId+'/';
  for(const name of [...artifacts,'data.json'])regular(contained(root,plugin+name));
  for(const name of artifacts)write(root,plugin+name,build[name],true);
  write(root,workspaceName+'/.obsidian/community-plugins.json',JSON.stringify([pluginId])+'\n');
  write(root,example,exampleContent);
  const sha256=buildHashes(build);
  const installed=readBuild(path.join(vault,'.obsidian/plugins',pluginId));
  if(JSON.stringify(buildHashes(installed))!==JSON.stringify(sha256))throw Error('Installed build mismatch.');
  const record={revision,vault,version:JSON.parse(build['manifest.json']).version,sha256};
  const report='Reports/build-'+id()+'.json';
  write(root,report,JSON.stringify(record,null,2)+'\n');
  console.log('Vault:',vault,'\nBuild:',revision,sha256['main.js'],'\nBuild record:',path.join(root,report));
  return record;
}
function reset(root){
  openWorkspace(root,{create:false});
  assertNoPending(root);
  const source=contained(root,example,false);
  const backup='Reports/reset-'+id();
  const destination=contained(root,backup);
  directory(destination);
  if(source&&regular(source))fs.renameSync(source,contained(root,backup+'/'+example));
  write(root,example,exampleContent);
  console.log('Previous managed example saved to:',destination);
  return destination;
}
function revision(){
  const clean=execFileSync('git',['status','--porcelain','--untracked-files=normal'],{cwd:repo,encoding:'utf8'}).trim();
  if(clean)throw Error('Use a clean checkout so the build is attributable to a commit.');
  return execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim();
}
function assertObsidianClosed(){
  if(process.platform!=='linux')throw Error('The permanent desktop runner is supported on the dedicated Linux VM.');
  const processes=execFileSync('ps',['-u',String(process.getuid()),'-o','comm='],{encoding:'utf8'});
  if(processes.split('\n').some(name=>/^obsidian(?:$|[.-])/i.test(name.trim())))
    throw Error('Close all Obsidian windows on the test VM before running the permanent workspace command.');
}
function acquire(root){
  const lock=path.join(root,'.fitness-workspace-lock');
  fs.mkdirSync(lock,{mode:0o700});
  const identity=fs.lstatSync(lock);
  return ()=>{
    const info=stat(lock);
    if(!info?.isDirectory()||info.dev!==identity.dev||info.ino!==identity.ino)throw Error('Workspace lock identity changed.');
    fs.rmdirSync(lock);
  };
}
async function runTests(root){
  const commit=revision();
  const requested=process.env.OBSIDIAN_E2E_COMPAT_VERSION;
  if(requested&&!['1.13.4','1.13.7','1.15.1'].includes(requested))throw Error('Unsupported compatibility version.');
  const targets=requested?[requested]:versions;
  const report=contained(root,'Reports/test-'+id()+'.log');
  const fd=fs.openSync(report,'wx',0o600);
  const log=line=>{process.stdout.write(line);fs.writeSync(fd,line);};
  function run(command,args,env=process.env){
    log('\n$ '+command+' '+args.join(' ')+'\n');
    return new Promise((resolve,reject)=>{
      const child=spawn(command,args,{cwd:repo,env,stdio:['ignore','pipe','pipe']});
      for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>{
        process.stdout.write(chunk);fs.writeSync(fd,chunk);
      });
      child.on('error',reject);
      child.on('close',(code,signal)=>code===0?resolve():reject(Error(command+' failed: '+args.join(' ')+' ('+(signal||code)+')')));
    });
  }
  try{
    log('Commit: '+commit+'\nNode: '+process.version+'\n');
    for(const task of ['validate','typecheck','lint','build','test','test:e2e:check'])
      await run('npm',task==='test'?['test']:['run',task]);
    const expected=buildHashes(readBuild(repo));
    for(const version of targets){
      if(revision()!==commit)throw Error('Checkout changed during verification.');
      assertObsidianClosed();
      const session=createSession(root,repo);
      let passed=false;
      try{
        log('\nPermanent vault for ALL desktop E2E suites: '+session.vault+'\nObsidian '+version+'\nRecovery copy: '+session.backup+'\n');
        await run('npm',['run','test:e2e'],{...process.env,
          OBSIDIAN_E2E_COMPAT_VERSION:version,
          FITNESS_E2E_VAULT:session.vault,FITNESS_E2E_CONFIG:session.configDirectory,FITNESS_E2E_FIXTURES:session.fixturePrefix});
        const receipt=path.join(session.vault,session.fixturePrefix,'.verified-target.json');
        if(!regular(receipt))throw Error('Missing permanent-vault E2E receipt.');
        const actual=JSON.parse(fs.readFileSync(receipt,'utf8'));
        if(actual.vault!==session.vault||actual.config!==session.configDirectory||actual.version!==version)
          throw Error('E2E target did not match permanent vault/configuration/version.');
        if(JSON.stringify(buildHashes(readBuild(repo)))!==JSON.stringify(expected)||
           JSON.stringify(session.sha256)!==JSON.stringify(expected))
          throw Error('Build changed during desktop verification.');
        passed=true;
      }finally{
        // Never restore original roots while an application could still write
        // into them. Leave the recovery marker/backup for operator inspection.
        assertObsidianClosed();
        session.cleanup({keep:!passed});
      }
      log('Permanent vault notes and normal configuration unchanged.\n');
    }
    if(revision()!==commit)throw Error('Checkout changed during verification.');
    assertObsidianClosed();
    const installed=prepare(root,repo,commit);
    log('\nInstalled vault: '+installed.vault+'\nInstalled build SHA-256: '+installed.sha256['main.js']+'\nPASS\n');
  }catch(error){log('\nFAIL: '+error.message+'\n');throw error;}
  finally{fs.closeSync(fd);console.log('Test report:',report);}
}
async function main(){
  const [command,option,...rest]=process.argv.slice(2);
  if(!['prepare','reset','run'].includes(command)||rest.length||
     (option&&(option!=='--adopt'||command==='reset')))
    throw Error('Usage: node scripts/test-workspace.cjs prepare|reset|run [--adopt]');
  // No accidental reuse of a caller-supplied session outside the runner.
  if(Object.keys(process.env).some(key=>key.startsWith('FITNESS_E2E_')))
    throw Error('Unset FITNESS_E2E_* internal session variables before running the workspace tool.');
  assertObsidianClosed();
  const root=path.join(fs.realpathSync(os.homedir()),workspaceName);
  openWorkspace(root,{adopt:option==='--adopt',create:command!=='reset'});
  const release=acquire(root);
  try{
    assertNoPending(root);
    if(command==='reset')reset(root);
    else if(command==='prepare')prepare(root,repo,revision());
    else await runTests(root);
  }finally{release();}
}
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={prepare,reset,openWorkspace,createSession};
