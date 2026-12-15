'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const Module=require('node:module');
const path='src/domain/schedule.ts';
const built=esbuild.buildSync({entryPoints:[path],bundle:true,write:false,format:'cjs',platform:'node',target:'node22'});
const loaded=new Module(path,module);
loaded.filename=path;loaded.paths=Module._nodeModulePaths(process.cwd());
loaded._compile(built.outputFiles[0].text,path);
const {cycleDayIndex,calendarOrdinal}=loaded.exports;
test('cycle automatically uses the program day count, never a hardcoded eight',()=>{
  assert.equal(cycleDayIndex('2026-11-01','2026-11-08',8),7);
  assert.equal(cycleDayIndex('2026-11-01','2026-11-08',3),1);
  assert.equal(cycleDayIndex('2026-11-01','2026-11-08',6),1);
  assert.equal(cycleDayIndex('2026-11-01','2026-11-08',1),0);
  assert.equal(cycleDayIndex('2026-11-01','2026-11-09',8),0);
});
test('calendar calculation follows days across DST and leap years',()=>{
  assert.equal(cycleDayIndex('2026-03-28','2026-03-30',4),2);
  assert.equal(cycleDayIndex('2026-10-24','2026-10-26',4),2);
  assert.equal(cycleDayIndex('2028-02-28','2028-03-01',3),2);
});
test('invalid, unset and future dates do not generate a wrong day',()=>{
  assert.equal(calendarOrdinal('2026-02-30'),null);
  assert.equal(calendarOrdinal('2026-2-1'),null);
  assert.equal(cycleDayIndex('2026-11-09','2026-11-08',3),null);
  assert.equal(cycleDayIndex('','2026-11-08',3),null);
  assert.equal(cycleDayIndex('2026-11-01','2026-11-08',0),null);
});
