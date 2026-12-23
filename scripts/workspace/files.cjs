'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {createHash, randomUUID} = require('node:crypto');

const workspaceName = 'FitnessTracker-Test';
const pluginId = 'fitness-tracker';
const markerName = '.fitness-test-workspace';
const marker = 'fitness-test-workspace-v1\n';
const artifacts = ['main.js', 'manifest.json', 'styles.css'];
const hash = data => createHash('sha256').update(data).digest('hex');
const id = () => new Date().toISOString().replace(/[:.]/g, '-') + '-' + randomUUID().slice(0,8);
const stat = target => {
  try { return fs.lstatSync(target); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
};
function directory(target) {
  const existing = stat(target);
  if (!existing) fs.mkdirSync(target, {mode:0o700});
  else if (!existing.isDirectory() || existing.isSymbolicLink())
    throw Error('Expected a real directory: ' + target);
}
function contained(root, relative, createParents = true) {
  const parts = relative.split('/');
  if (parts.some(part => !part || part === '.' || part === '..' || part.includes('\\')))
    throw Error('Invalid managed path: ' + relative);
  let current = root;
  for (const part of parts.slice(0,-1)) {
    current = path.join(current,part);
    if (createParents) directory(current);
    else if (!stat(current)) return null;
    else if (!stat(current).isDirectory() || stat(current).isSymbolicLink())
      throw Error('Unsafe managed path: ' + current);
  }
  return path.join(current,parts.at(-1));
}
function regular(target) {
  const existing = stat(target);
  if (existing && (!existing.isFile() || existing.isSymbolicLink()))
    throw Error('Expected a regular file: ' + target);
  return existing;
}
function write(root, relative, content, replace = false) {
  const target = contained(root,relative);
  if (regular(target) && !replace) return;
  if (!replace) fs.writeFileSync(target,content,{flag:'wx',mode:0o600});
  else {
    const temp = target+'.fitness-'+randomUUID();
    try {
      fs.writeFileSync(temp,content,{flag:'wx',mode:0o600});
      fs.renameSync(temp,target);
    } finally { if (stat(temp)) fs.unlinkSync(temp); }
  }
}
function snapshotVault(vault) {
  const entries = [];
  function walk(dir,prefix='') {
    for (const name of fs.readdirSync(dir).sort()) {
      const target = path.join(dir,name), relative = prefix+name, info = fs.lstatSync(target);
      if (info.isDirectory()) { entries.push([relative,'directory']); walk(target,relative+'/'); }
      else if (info.isFile()) entries.push([relative,hash(fs.readFileSync(target))]);
      else throw Error('Unsupported file in permanent test vault: '+relative);
    }
  }
  walk(vault);
  return JSON.stringify(entries);
}
function openWorkspace(root,{adopt=false,create=true}={}) {
  if (!path.isAbsolute(root) || path.basename(root)!==workspaceName ||
      fs.realpathSync(path.dirname(root))!==path.dirname(root))
    throw Error('Expected '+workspaceName+' in a real parent directory.');
  const existed=stat(root);
  if (!existed) {
    if (!create) throw Error('Initialize the test workspace first.');
    directory(root);
    write(root,markerName,marker);
  } else {
    if (!existed.isDirectory() || existed.isSymbolicLink()) throw Error('Unsafe workspace root: '+root);
    const mark=path.join(root,markerName);
    if (!regular(mark)) {
      if (!adopt) throw Error('Existing unmarked workspace. Close Obsidian, verify it is your synthetic test vault and rerun with --adopt.');
      // Only adopt the exact existing dedicated workspace, with the expected installed plugin.
      const vault=path.join(root,workspaceName);
      if (!stat(vault)?.isDirectory() || fs.realpathSync(vault)!==vault)
        throw Error('Existing test vault not found or unsafe.');
      snapshotVault(vault);
      const manifest=contained(root,workspaceName+'/.obsidian/plugins/'+pluginId+'/manifest.json',false);
      if (!manifest || !regular(manifest) || JSON.parse(fs.readFileSync(manifest,'utf8')).id!==pluginId)
        throw Error('Cannot adopt a vault without the expected installed plugin.');
      write(root,markerName,marker);
    } else if (fs.readFileSync(mark,'utf8')!==marker) throw Error('Invalid workspace marker.');
  }
  for (const name of [workspaceName,'Fixtures','Reports']) directory(path.join(root,name));
  return root;
}
function readBuild(source) {
  const build=Object.fromEntries(artifacts.map(name=>{
    const target=path.join(source,name);
    if (!regular(target)) throw Error('Missing build file: '+target);
    const data=fs.readFileSync(target);
    if (!data.length) throw Error('Empty build file: '+target);
    return [name,data];
  }));
  if (JSON.parse(build['manifest.json'].toString('utf8')).id!==pluginId) throw Error('Unexpected plugin ID.');
  return build;
}
function buildHashes(build) {
  return Object.fromEntries(artifacts.map(name=>[name,hash(build[name])]));
}
module.exports={workspaceName,pluginId,markerName,marker,artifacts,hash,id,stat,directory,contained,regular,write,snapshotVault,openWorkspace,readBuild,buildHashes};
