// Only this host adapter can contact the configured service. The workbox never
// supplies an address, file name, command or credential.
import {execFile} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {Matrix4,Quaternion,Vector3} from 'three';
import {createRig} from '../src/act/rig.js';
import {loadLibrary} from '../src/act/clips.js';

export const motionTool={type:'function',name:'workbox_motion',
  description:'按英文描述生成任意全身动作，返回工作区内可直接 import 的骨骼片段 JSON、轨迹和时间采样。可选，时长 2–10 秒，seed 可填 null。只提交动作描述，勿含隐私或源码。',
  inputSchema:{type:'object',properties:{prompt:{type:'string'},duration:{type:'number'},seed:{type:['integer','null']}},
    required:['prompt','duration','seed'],additionalProperties:false}};

export function requestFields(args){
  const {prompt,duration,seed=null}=args??{};
  if(typeof prompt!=='string'||!prompt.trim()||prompt.length>600||/[\x00-\x1f]/.test(prompt)||
    !Number.isFinite(duration)||duration<2||duration>10||
    (seed!==null&&(!Number.isInteger(seed)||seed<0||seed>4294967295))||
    Object.keys(args).some(k=>!['prompt','duration','seed'].includes(k)))throw Error('只接受 1–600 字的单行动作描述、2–10 秒时长和可选的无符号 32 位种子');
  return {prompt,duration,seed};
}

// Static program. JSON is carried over stdin, never included in the shell command.
// Authentication stays on the remote machine. Do not relay server error bodies.
const remote=`import json,sys,urllib.request,urllib.error,pathlib
c=json.load(sys.stdin)
key=pathlib.Path(c["keyFile"]).read_text().strip()
req=urllib.request.Request(c["endpoint"],json.dumps(c["request"]).encode(),{"Content-Type":"application/json","Authorization":"Bearer "+key})
try:
    with urllib.request.urlopen(req,timeout=145) as res:
        meta={k.lower():float(res.headers["X-Motion-"+k]) for k in ("Frames","FPS","Seed","Candidates","Steps","Selected")}
        data=res.read(5242881)
        if len(data)>5242880: sys.exit(3)
        sys.stdout.buffer.write(json.dumps(meta).encode()+b"\\n"+data)
except urllib.error.HTTPError as e:
    sys.exit(4 if e.code==429 else 5)
`;

function pipe(file,args,input,signal,failed){
  return new Promise((resolve,reject)=>{
    const p=execFile(file,args,{signal,timeout:155000,maxBuffer:6*1024*1024,encoding:'buffer'},(e,out)=>{
      if(signal?.aborted)return reject(Error('已停止'));
      if(e)return reject(Error(failed(e.code)));
      resolve(out);
    });
    p.stdin.on('error',()=>{});p.stdin.end(input);
  });
}

// Source global rotations are relative to a Y-up T pose. Select only the
// joints our rig has. Keeping wrist twist is important for held objects.
const joints={pelvis:0,spine_01:1,spine_02:2,spine_03:3,neck_01:4,Head:6,
  clavicle_l:11,upperarm_l:12,lowerarm_l:13,hand_l:14,clavicle_r:39,upperarm_r:40,lowerarm_r:41,hand_r:42,
  thigh_l:67,calf_l:68,foot_l:69,ball_l:70,thigh_r:72,calf_r:73,foot_r:74,ball_r:75};
const unpack=`import io,json,sys,zipfile,numpy as np
buf=io.BytesIO(sys.stdin.buffer.read())
with zipfile.ZipFile(buf) as z:
    if sum(i.file_size for i in z.infolist())>16*1024*1024: sys.exit(1)
buf.seek(0)
with np.load(buf,allow_pickle=False) as a:
    rot,pos,root=a['global_rot_mats'],a['posed_joints'],a['smooth_root_pos']
    n=len(pos)
    if not (2<=n<=600 and rot.shape==(n,77,3,3) and pos.shape==(n,77,3) and root.shape==(n,3)):sys.exit(1)
    print(json.dumps([rot[:,${JSON.stringify(Object.values(joints))}].reshape(n,-1,9).tolist(),pos[:,[0,67,68,69,71,74,76]].tolist(),root.tolist()],allow_nan=False))
`;
const vec=xyz=>new Vector3().fromArray(xyz);
const pack=(numbers,scale)=>Buffer.from(Int16Array.from(numbers,n=>{
  if(!Number.isFinite(n)||Math.abs(n*scale)>32767.5)throw Error('骨骼数据超出范围');
  return Math.round(n*scale);
}).buffer).toString('base64');
const xyz=p=>p.toArray().map(n=>Math.round(n*1000)/1000);

export async function retarget(bytes,meta,signal){
  const {fps,frames}=meta;
  const [rotation,pos,root]=JSON.parse(await pipe('python3',['-c',unpack],bytes,signal,()=> '无法读取动作，请检查数据和工坊主机的 Python 3、NumPy'));
  if(rotation.length!==frames||!(fps>0&&fps<=60))throw Error('动作帧数或采样率不一致');
  const data=JSON.parse(await readFile(new URL('../src/act/anim/ual.json',import.meta.url)));
  const rig=createRig(loadLibrary({...data,clips:{}}),{weapon:'blade'});
  const world=b=>b.getWorldQuaternion(new Quaternion()),at=b=>b.getWorldPosition(new Vector3());
  const rest=rig.bones.map(world), invRoot=rest[0].clone().invert();
  const len=(a,b)=>rig.rest[a].distanceTo(rig.rest[b]);
  const [,hip,knee,ankle]=pos[0].map(vec);
  const scale=(len('thigh_l','calf_l')+len('calf_l','foot_l'))/(hip.distanceTo(knee)+knee.distanceTo(ankle));
  const points={},path=[],clearance=[],q=[],p=[],names=Object.keys(joints);
  for(let i=0;i<frames;i++){
    for(const [j,name] of names.entries()){
      const bone=rig.B(name),m=rotation[i][j];
      const global=new Quaternion().setFromRotationMatrix(new Matrix4().set(...m.slice(0,3),0,...m.slice(3,6),0,...m.slice(6),0,0,0,0,1));
      bone.quaternion.copy(world(bone.parent).invert().multiply(global).multiply(rest[data.bones.findIndex(b=>b.name===name)])).normalize();
    }
    // Keep balance relative to the root. Horizontal travel is consumed only by
    // the character controller, so a wall can stop the actor without pose drift.
    const offset=vec(pos[i][0]).sub(vec(root[i])).multiplyScalar(scale);
    const pelvis=rig.B('pelvis');
    pelvis.position.copy(rig.rest.pelvis).add(new Vector3(offset.x,0,offset.z)).applyQuaternion(invRoot);
    const floor=Math.max(...['l','r'].flatMap(s=>[.09-at(rig.B('foot_'+s)).y,.023-at(rig.B('ball_'+s)).y]));
    const air=Math.max(0,Math.min(...pos[i].slice(3).map(v=>v[1]))-.02)*scale;
    // The author can measure the intended take-off and landing. Only the
    // controller lifts the body, even if the source jumped much higher.
    clearance.push(Math.round(air*1000)/1000);
    pelvis.position.add(new Vector3(0,floor,0).applyQuaternion(invRoot));
    p.push(...pelvis.position.toArray());
    for(const bone of rig.bones){
      q.push(...bone.quaternion.toArray());
      (points[bone.name]??=[]).push(xyz(at(bone)));
    }
    // Optional attachment landmarks on the current reference rig.
    for(const [j,point] of rig.edge.entries())(points[['grip','tip'][j]]??=[]).push(xyz(rig.inHand.localToWorld(vec(point))));
    const delta=vec(root[i]).sub(vec(root[0])).multiplyScalar(scale);
    path.push(xyz(delta).filter((_,j)=>j!==1));
  }
  return {format:'act-motion-1',frames,fps,dur:(frames-1)/fps,bones:data.bones.map(b=>b.name),
    bind:data.bones.map(b=>[b.parent,...b.t]),clearance,
    rot:pack(q,32767),pel:pack(p,10000),path,points};
}

export async function generateMotion(args,signal){
  const request=requestFields(args);
  let cfg;
  try{cfg=JSON.parse(await readFile(join(homedir(),'.config/game-loop-factory/motion.json'),'utf8'));}catch{}
  if(!/^[a-zA-Z0-9][\w.-]*$/.test(cfg?.ssh??'')||!cfg?.keyFile?.startsWith('/')||
    !/^http:\/\/127\.0\.0\.1:\d+\/v1\/motions$/.test(cfg.endpoint))throw Error('工坊主机尚未配置动作服务');
  const bytes=await pipe('ssh',['-T','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','ClearAllForwardings=yes',
    '-o','ConnectTimeout=8',cfg.ssh,"python3 -c '"+remote+"'"],JSON.stringify({endpoint:cfg.endpoint,keyFile:cfg.keyFile,request}),
    signal,code=>code===4?'动作服务繁忙，请稍后重试':'动作服务请求失败，请检查连接、权限或服务状态');
  const i=bytes.indexOf(10);
  if(i<0||i>512)throw Error('动作服务响应无效');
  const meta=JSON.parse(bytes.subarray(0,i));
  return {meta,take:await retarget(bytes.subarray(i+1),meta,signal)};
}
