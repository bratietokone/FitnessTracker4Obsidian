import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { crc32, inflateRawSync } from 'node:zlib';
import { inject } from 'vitest';

const loopback=new Set(['localhost','127.0.0.1','[::1]']);

async function waitFor(probe,message,timeout=6000){
  const deadline=Date.now()+timeout;
  do{
    const value=probe();
    if(value)return value;
    await delay(25);
  }while(Date.now()<deadline);
  throw Error(message);
}

/** Browser-level download control only for the endpoint provided by global setup.
 * Never scan ports, attach to another Obsidian, or use the ordinary Downloads directory.
 */
export async function withOwnedDownloads(callback){
  const options=inject('obsidianTransport');
  if(options?.type!=='obsidian-cdp'||options.isHarnessOwnedInstance!==true||
     !Number.isInteger(options.port)||options.port<1||options.port>65535||
     !loopback.has(options.host??'localhost'))
    throw Error('Download test requires the harness-owned local CDP instance');

  const response=await fetch('http://'+(options.host??'localhost')+':'+options.port+'/json/version',
    {signal:AbortSignal.timeout(5000),redirect:'error'});
  if(!response.ok)throw Error('Owned CDP endpoint unavailable');
  const endpoint=new URL((await response.json()).webSocketDebuggerUrl);
  if(endpoint.protocol!=='ws:'||!loopback.has(endpoint.hostname)||
     Number(endpoint.port)!==options.port||!endpoint.pathname.startsWith('/devtools/browser/')||
     endpoint.username||endpoint.password)
    throw Error('Unexpected browser CDP endpoint');

  const directory=await mkdtemp(join(tmpdir(),'fitness-tracker-e2e-download-'));
  let socket,configured=false,id=0;
  const replies=new Map(),events=[];
  try{
    socket=new WebSocket(endpoint);
    socket.addEventListener('message',event=>{
      const message=JSON.parse(String(event.data));
      if(message.id!==undefined)replies.set(message.id,message);
      else if(message.method==='Browser.downloadWillBegin'||message.method==='Browser.downloadProgress')
        events.push(message);
    });
    await waitFor(()=>socket.readyState===WebSocket.OPEN,'Cannot connect to owned browser CDP');
    const command=async(method,params)=>{
      const requestId=++id;
      socket.send(JSON.stringify({id:requestId,method,params}));
      const reply=await waitFor(()=>replies.get(requestId),'CDP command timed out: '+method);
      replies.delete(requestId);
      if(reply.error)throw Error(method+': '+reply.error.message);
      return reply.result;
    };
    await command('Browser.setDownloadBehavior',{behavior:'allowAndName',downloadPath:directory,eventsEnabled:true});
    configured=true;
    const download=async(trigger,expectedName)=>{
      const start=events.length;
      await trigger();
      const begin=await waitFor(()=>events.slice(start).find(event=>event.method==='Browser.downloadWillBegin'),
        'No real Chromium download began',10000);
      const {guid,suggestedFilename,url}=begin.params;
      if(suggestedFilename!==expectedName||!url.startsWith('blob:')||!/^[a-zA-Z0-9-]+$/.test(guid))
        throw Error('Unexpected download identity');
      const terminal=await waitFor(()=>events.slice(start).find(event=>event.method==='Browser.downloadProgress'&&
        event.params.guid===guid&&['completed','canceled'].includes(event.params.state)),
        'Real Chromium download did not finish',10000);
      if(terminal.params.state!=='completed')throw Error('Chromium download canceled');
      // allowAndName saves under the validated GUID, not an arbitrary supplied path.
      const bytes=await readFile(join(directory,guid));
      if(events.slice(start).filter(event=>event.method==='Browser.downloadWillBegin').length!==1)
        throw Error('Unexpected duplicate download');
      return bytes;
    };
    try{return await callback(download);}
    finally{
      if(configured&&socket.readyState===WebSocket.OPEN)
        await command('Browser.setDownloadBehavior',{behavior:'deny',eventsEnabled:false});
    }
  }finally{
    socket?.close();
    await rm(directory,{recursive:true,force:true});
  }
}

/** Check the actual downloaded ZIP independently of the plugin's writer. */
export function readExportedZip(bytes,{allowMedia=false}={}){
  const end=bytes.length-22;
  if(end<0||bytes.readUInt32LE(end)!==0x06054b50)throw Error('Missing ZIP directory');
  const count=bytes.readUInt16LE(end+10),directory=bytes.readUInt32LE(end+16);
  if(directory+bytes.readUInt32LE(end+12)!==end)throw Error('Invalid ZIP directory extent');
  const files=new Map();
  let pos=directory;
  for(let i=0;i<count;i++){
    const method=bytes.readUInt16LE(pos+10);
    if(bytes.readUInt32LE(pos)!==0x02014b50||![0,8].includes(method))
      throw Error('Invalid ZIP entry');
    const crc=bytes.readUInt32LE(pos+16),size=bytes.readUInt32LE(pos+24),compressed=bytes.readUInt32LE(pos+20);
    const nameLen=bytes.readUInt16LE(pos+28),extra=bytes.readUInt16LE(pos+30),comment=bytes.readUInt16LE(pos+32);
    const local=bytes.readUInt32LE(pos+42);
    const name=bytes.subarray(pos+46,pos+46+nameLen).toString('utf8');
    const isDocument=/^[a-z-]+\.md$/.test(name);
    const isMedia=allowMedia&&/^attachments\/image-[0-9]{4}\.(?:png|jpg|gif|webp)$/.test(name);
    if(!(isDocument||isMedia)||files.has(name)||bytes.readUInt32LE(local)!==0x04034b50||
       bytes.readUInt16LE(local+8)!==method||bytes.readUInt32LE(local+14)!==crc||
       bytes.readUInt32LE(local+18)!==compressed||bytes.readUInt32LE(local+22)!==size)
      throw Error('Invalid local ZIP header');
    const localNameLen=bytes.readUInt16LE(local+26),localExtra=bytes.readUInt16LE(local+28);
    if(bytes.subarray(local+30,local+30+localNameLen).toString('utf8')!==name)
      throw Error('Mismatched ZIP filenames');
    const start=local+30+localNameLen+localExtra;
    if(start+compressed>directory)throw Error('Invalid ZIP payload extent');
    const packed=bytes.subarray(start,start+compressed);
    const payload=method===8?inflateRawSync(packed):packed;
    if(payload.length!==size||crc32(payload)!==crc)throw Error('Invalid downloaded ZIP size or CRC');
    files.set(name,isDocument?payload.toString('utf8'):Buffer.from(payload));
    pos+=46+nameLen+extra+comment;
  }
  if(pos!==end)throw Error('Invalid ZIP directory length');
  return files;
}
