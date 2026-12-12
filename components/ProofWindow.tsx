import React, { useEffect, useState } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';

const channelName='fm.studio.proof';
export function ProofWindow() {
  const [src,setSrc]=useState('');
  useEffect(()=>{
    const channel=new BroadcastChannel(channelName);
    channel.onmessage=({data})=>setSrc(typeof data==='string'?data:'');
    channel.postMessage({ready:true});
    return ()=>channel.close();
  },[]);
  return src?<img src={src} className="w-screen h-screen object-contain bg-[#191919]" alt=""/>:null;
}

export function ProofButton({src,cs,fail}:{src:string;cs:boolean;fail:()=>void}) {
  useEffect(()=>{
    if(!isTauri()) return;
    const channel=new BroadcastChannel(channelName);
    channel.onmessage=()=>channel.postMessage(src);
    channel.postMessage(src);
    return ()=>{channel.postMessage('');channel.close();};
  },[src]);
  return isTauri()?<button className="fm-icon-btn" title={cs?'Druhý monitor':'Second display'}
    onClick={()=>void invoke('proof_window').catch(fail)}>▣</button>:null;
}
