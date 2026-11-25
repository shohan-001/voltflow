import React, { createContext, useContext, useEffect, useState } from 'react';
import type { Device, MeterTelemetry } from '@smartmeter/shared';

// Fictional, local-only review data. This module is never imported by the app.
const devices: Device[] = [
  {deviceId:'aabbccddee01',customName:'Lab bench outlet',locationTag:'Electrical engineering lab',isOnline:true,relayState:'ON',memberRole:'owner',memberStatus:'approved',maxMembers:10,firmwareVersion:'1.2.0',hardwareRevision:'B',lastSeenAt:'2026-11-15T08:00:00Z'},
  {deviceId:'aabbccddee02',customName:'Library outlet',locationTag:'Study area',isOnline:false,relayState:'OFF',memberRole:'member',memberStatus:'approved',maxMembers:10},
];
let mode = 'LIVE';
let relayMode = 'success';
let resolveRelay: ((value: unknown) => void) | null = null;
const time = Date.parse('2026-11-15T08:00:00Z');
const point = (i: number) => ({timestamp:time/1000 - (59-i)*5,vRms:230.4,iRms:5.18,activePowerW:1050+Math.sin(i/6)*100+i*2,reactivePowerVar:180,apparentPowerVa:1230,powerFactor:0.98,frequencyHz:50.02});
const points = Array.from({length:60},(_,i)=>point(i));
const summary = { activeEnergyKwh:5.842, reactiveEnergyKvarh:0.482, estimatedCostLkr:292.1, peakPowerW:1984, peakPowerTime:'2026-11-15T07:30:00Z', avgPowerFactor:0.98 };
let members = [
  {userId:'preview-owner',fullName:'Preview owner',email:'owner@example.com',role:'owner',status:'approved',joinedAt:'2026-10-01T08:00:00Z'},
  {userId:'preview-member',fullName:'Lab member',email:'member@example.com',role:'member',status:'approved',joinedAt:'2026-11-01T08:00:00Z'},
  {userId:'preview-pending',fullName:'Pending member',email:'pending@example.com',role:'member',status:'pending',joinedAt:'2026-11-14T08:00:00Z'},
];
let rules:any[] = [{ruleId:'preview-rule',metric:'VOLTAGE_RMS',condition:'LESS_THAN',threshold:216,durationSeconds:2,severity:'WARNING',isEnabled:true,actionAutoTripRelay:false,notificationChannels:['IN_APP']}];
let events:any[] = [{eventId:'preview-event',deviceId:devices[0].deviceId,ruleId:'preview-rule',metric:'VOLTAGE_RMS',triggerValue:211.2,threshold:216,message:'Voltage was below the configured threshold.',status:'ACTIVE',severity:'WARNING',triggeredAt:'2026-11-15T07:45:00Z'}];
const Context = createContext<any>(null);
export function PagesPreviewProvider({children}:{children:React.ReactNode}) {
  const [activeDeviceId,setActiveDeviceId]=useState(devices[0].deviceId);
  const [status,setStatus]=useState('LIVE');
  const [relayState,setRelayState]=useState('ON');
  const [readingVersion,setReadingVersion]=useState(0);
  const [isAdmin,setIsAdmin]=useState(true);
  const activeDevice=devices.find(device=>device.deviceId===activeDeviceId)!;
  const reading:MeterTelemetry={deviceId:activeDeviceId,timestamp:'2026-11-15T08:00:00Z',seq:readingVersion,vRms:230.4+readingVersion/10,iRms:5.18,frequencyHz:50.02,activePowerW:1191.8+readingVersion,apparentPowerVa:1230,reactivePowerVar:180,powerFactor:0.98,activeEnergyKwh:143.7842,reactiveEnergyKvarh:12.0354,relayState:relayState as 'ON'|'OFF',gridStatus:'NORMAL'};
  useEffect(()=>{
    const handler=(event:Event)=>{const detail=(event as CustomEvent).detail || {};
      if(detail.status){mode=detail.status;setStatus(detail.status);}
      if(detail.relay){setRelayState(detail.relay);activeDevice.relayState=detail.relay;}
      if(detail.reading)setReadingVersion(value=>value+1);
      if(detail.relayMode)relayMode=detail.relayMode;
      if(detail.finishRelay&&resolveRelay){resolveRelay({status:'confirmed',latencyMs:384,relayState:'OFF'});resolveRelay=null;}
      if(detail.admin!==undefined)setIsAdmin(detail.admin);
    };
    window.addEventListener('vf-preview',handler);return()=>window.removeEventListener('vf-preview',handler);
  },[activeDevice]);
  const ws={reading:status==='NO_DATA'?null:reading,serverTime:reading.timestamp,relayState,isDeviceOnline:activeDevice.isOnline,connectionStatus:status,rollingBuffer:points,accessRevokedDeviceId:null,clearAccessRevoked:()=>{},setScenario:()=>{},lastUpdatedSecondsAgo:1,isStale:status==='NO_DATA',trends:Object.fromEntries(['vRms','iRms','frequencyHz','activePowerW','reactivePowerVar','apparentPowerVa'].map(key=>[key,{direction:'stable',delta:0}]))};
  return <Context.Provider value={{auth:{user:{id:'preview-owner',email:'owner@example.com',user_metadata:{full_name:'Preview owner'}},isAdmin,isAuthenticated:true,logout:()=>{},signInWithPassword:async()=>({error:{message:'Invalid credentials'}})},device:{devices,approvedDevices:devices,pendingDevices:[{deviceId:'aabbccddee03'}],activeDevice,activeDeviceId,setActiveDeviceId,hasApprovedDevice:true,isLoading:false,error:null,refetchDevices:async()=>{},pendingNotice:null,clearPendingNotice:()=>{}},ws}}>{children}</Context.Provider>;
}
export const useAuth=()=>useContext(Context).auth;
export const useDevice=()=>useContext(Context).device;
export const useWebSocket=()=>useContext(Context).ws;
export const useWebSocketStream=(_id?:string)=>useContext(Context).ws;
export const usePendingOwnerRequests=()=>1;
export class ApiError extends Error {constructor(public statusCode:number,public error:any,message:string){super(message);}}
export const getApiErrorCode=(error:any)=>error?.error;
export const api={
  auth:{register:async()=>({status:'pending'})},
  energy:{getSummary:async()=>summary},
  telemetry:{getLatest:async(id:string)=>{if(id===devices[1].deviceId)throw new Error('Offline');return points.at(-1);},getHistory:async()=>({dataPoints:points.map(point=>({bucketTime:new Date(point.timestamp*1000).toISOString(),vRmsAvg:point.vRms,iRmsAvg:point.iRms,iRmsMax:point.iRms,activePowerWAvg:point.activePowerW,reactivePowerVarAvg:point.reactivePowerVar,apparentPowerVaAvg:point.apparentPowerVa,powerFactorAvg:point.powerFactor,frequencyHzAvg:point.frequencyHz,energyConsumedKwh:0.014,reactiveEnergyKvarh:0.002}))})},
  devices:{listMembers:async()=>members,getRelayCommands:async()=>({commands:[{id:'preview-command',requestedBy:'preview-owner',target:'ON',status:'confirmed',createdAt:'2026-11-15T07:00:00Z'}]}),setRelay:async()=>{if(relayMode==='error')throw new TypeError('Failed to fetch');if(relayMode==='pending')return new Promise(resolve=>{resolveRelay=resolve;});return {status:'confirmed',latencyMs:384};},update:async()=>({}),delete:async()=>({}),join:async()=>({status:'pending'}),approveMember:async(_id:string,userId:string)=>{members=members.map(member=>member.userId===userId?{...member,status:'approved'}:member);},rejectMember:async()=>({}),removeMember:async()=>({}),rotateClaimCode:async()=>{throw new Error('Code rotation is not part of preview verification.');}},
  alerts:{listRules:async()=>rules,listEvents:async()=>events,acknowledgeEvent:async(id:string)=>{events=events.map(event=>event.eventId===id?{...event,status:'ACKNOWLEDGED'}:event);},createRule:async(_id:string,rule:any)=>{rules=[...rules,{...rule,ruleId:'preview-new-rule',isEnabled:true}];},updateRule:async(_id:string,id:string,body:any)=>{rules=rules.map(rule=>rule.ruleId===id?{...rule,...body}:rule);},deleteRule:async()=>({})},
  admin:{listUsers:async()=>[{id:'preview-owner',fullName:'Preview owner',email:'owner@example.com',role:'admin',deviceCount:2,createdAt:'2026-10-01T08:00:00Z'}],listDevices:async()=>devices.map(device=>({...device,online:device.isOnline,ownerName:'Preview owner',ownerEmail:'owner@example.com',memberCount:2,maxMembers:10}))},
  reports:{list:async()=>[{reportId:'preview-report',title:'Monthly energy report',format:'PDF',status:'COMPLETED',period:'November 2026',fileSizeBytes:245760,createdAt:'2026-11-15T08:00:00Z'}],generate:async()=>({reportId:'preview-new-report',status:'COMPLETED',format:'PDF',createdAt:'2026-11-15T08:00:00Z'}),getCsvExportUrl:()=>'/preview-download.csv',getDownloadUrl:()=>'/preview-download.pdf'},
};
