'use strict';
// A versioned declaration audit, not a dependency install or runtime compatibility test.
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const declaration=process.argv[2] && path.resolve(process.argv[2]);
if(!declaration || !fs.existsSync(declaration) || path.basename(declaration)!=='obsidian.d.ts'){
  console.error('Usage: node scripts/check-obsidian-api.cjs /path/to/obsidian.d.ts');
  process.exit(2);
}
const root=process.cwd();
const configPath=path.join(root,'tsconfig.json');
const config=ts.readConfigFile(configPath,ts.sys.readFile);
if(config.error){console.error(ts.flattenDiagnosticMessageText(config.error.messageText,'\n'));process.exit(2);}
const parsed=ts.parseJsonConfigFileContent(config.config,ts.sys,root,{
  baseUrl:root,paths:{obsidian:[declaration]},noEmit:true,skipLibCheck:true
});
const resolved=ts.resolveModuleName('obsidian',path.join(root,'src/main.ts'),parsed.options,ts.sys).resolvedModule;
if(!resolved || fs.realpathSync(resolved.resolvedFileName)!==fs.realpathSync(declaration)){
  console.error('Historical declaration was not selected');process.exit(2);
}
const program=ts.createProgram(parsed.fileNames,parsed.options);
const diagnostics=[...parsed.errors,...ts.getPreEmitDiagnostics(program)];
const host={getCanonicalFileName:f=>f,getCurrentDirectory:()=>root,getNewLine:()=> '\n'};
if(diagnostics.length){
  console.error(ts.formatDiagnosticsWithColorAndContext(diagnostics,host));
  process.exitCode=1;
}else console.log('Production TypeScript compiled against selected historical Obsidian API.');
