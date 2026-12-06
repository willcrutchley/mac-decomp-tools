// Regenerates userscript/src/steam/proto.gen.json: the Steam protobuf messages the client uses, pruned from
// https://github.com/SteamDatabase/Protobufs (git clone it, then: node tools/gen-steam-proto.mjs, from a dir with protobufjs installed).
// Run with the clone at ./Protobufs.
import protobuf from 'protobufjs';
const dir='Protobufs/steam/';
const files=['steammessages_base.proto','steammessages_clientserver_login.proto','steammessages_auth.steamclient.proto','steammessages_clientserver_appinfo.proto','steammessages_clientserver_2.proto','steammessages_contentsystem.steamclient.proto','content_manifest.proto','steammessages_unified_base.steamclient.proto'];
const root=new protobuf.Root();
root.resolvePath=(o,t)=>t.startsWith(dir)?t:dir+t;
await root.load(files,{keepCase:true});
root.resolveAll();
const roots=['CMsgProtoBufHeader','CMsgMulti','CMsgClientLogon','CMsgClientLogonResponse','CAuthentication_GetPasswordRSAPublicKey_Request','CAuthentication_GetPasswordRSAPublicKey_Response','CAuthentication_BeginAuthSessionViaCredentials_Request','CAuthentication_BeginAuthSessionViaCredentials_Response','CAuthentication_PollAuthSessionStatus_Request','CAuthentication_PollAuthSessionStatus_Response','CAuthentication_UpdateAuthSessionWithSteamGuardCode_Request','CAuthentication_UpdateAuthSessionWithSteamGuardCode_Response','CMsgClientPICSAccessTokenRequest','CMsgClientPICSAccessTokenResponse','CMsgClientPICSProductInfoRequest','CMsgClientPICSProductInfoResponse','CMsgClientGetDepotDecryptionKey','CMsgClientGetDepotDecryptionKeyResponse','CContentServerDirectory_GetServersForSteamPipe_Request','CContentServerDirectory_GetServersForSteamPipe_Response','CContentServerDirectory_GetManifestRequestCode_Request','CContentServerDirectory_GetManifestRequestCode_Response','CContentServerDirectory_GetCDNAuthToken_Request','CContentServerDirectory_GetCDNAuthToken_Response','ContentManifestPayload','ContentManifestMetadata','ContentManifestSignature','CMsgClientLoggedOff','CMsgClientHeartBeat','CMsgClientHello','CAuthentication_AccessToken_GenerateForApp_Request','CAuthentication_AccessToken_GenerateForApp_Response'];
const keep=new Set();
function visit(t){ if(!t||keep.has(t.fullName))return; keep.add(t.fullName);
  if(t instanceof protobuf.Type){ for(const f of t.fieldsArray){ f.resolve(); if(f.resolvedType)visit(f.resolvedType);} for(const n of t.nestedArray)visit(n);} }
for(const r of roots){ const t=root.lookup(r); if(!t){console.error('MISSING',r);continue;} visit(t);}
// build pruned json
const out={nested:{}};
function put(t){ const parts=t.fullName.slice(1).split('.'); let cur=out; for(let i=0;i<parts.length-1;i++){cur.nested=cur.nested||{};cur=cur.nested[parts[i]]=cur.nested[parts[i]]||{};} cur.nested=cur.nested||{}; cur.nested[parts.at(-1)]=t.toJSON(); }
for(const n of keep){ const t=root.lookup(n); if(t.parent&&t.parent instanceof protobuf.Type&&keep.has(t.parent.fullName))continue; put(t);}
import fs from 'fs'; const s=JSON.stringify(out); fs.writeFileSync('steam-proto.json',s); console.log('types',keep.size,'bytes',s.length);
