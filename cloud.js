/* 森：雲端存檔（Firestore）＋ 遠端連線房間（Realtime Database）
   - 登入後存檔放在 mori_saves/{uid}，每個帳號各自一份；本機也留一份（mori_save_v1_{uid}）
   - 遠端連線：mori_rooms/{房間}/{uid_分頁id}，介面同遊戲原本的 room（join/presence/onPeers/peers/connected/leave） */
(function(){
'use strict';
const CFG={apiKey:"AIzaSyC_vjxeOio6MPEjk3WRtyK_q2s8LG0BlzQ",authDomain:"math-dcef8.firebaseapp.com",projectId:"math-dcef8",appId:"1:383684796882:web:2e1fe05c2ae66acc9ca80b",databaseURL:"https://math-dcef8-default-rtdb.asia-southeast1.firebasedatabase.app"};
const B='https://www.gstatic.com/firebasejs/10.12.2/';
const MAIL='@mori.game';
const LS={get(k){try{return localStorage.getItem(k)}catch(e){return null}},set(k,v){try{localStorage.setItem(k,v)}catch(e){}},del(k){try{localStorage.removeItem(k)}catch(e){}}};
let FB=null;
const fbP=(async()=>{
  const [{initializeApp},A,F,D]=await Promise.all(['firebase-app.js','firebase-auth.js','firebase-firestore.js','firebase-database.js'].map(f=>import(B+f)));
  const app=initializeApp(CFG);
  FB={A,F,D,auth:A.getAuth(app),db:F.getFirestore(app),rt:D.getDatabase(app)};
  return FB;
})();
const userP=fbP.then(fb=>new Promise(res=>{const off=fb.A.onAuthStateChanged(fb.auth,u=>{off();res(u);});}));

// ---------- 雲端存檔 ----------
const C={uid:null,name:'',pushT:0,timer:null,pending:null};
const lk=()=>'mori_save_v1_'+C.uid;
async function push(){
  if(!C.uid||C.pending==null)return;const v=C.pending;C.pending=null;C.pushT=Date.now();
  try{const t=+(LS.get(lk()+'_t')||Date.now());await FB.F.setDoc(FB.F.doc(FB.db,'mori_saves',C.uid),{save:v,t});setStat('☁️ 已存到雲端');}
  catch(e){console.warn('cloud save',e);C.pending=C.pending??v;setStat('⚠️ 雲端存檔失敗，已存在本機');}
}
window.MORI_CLOUD={
  key(k){return C.uid&&k==='mori_save_v1'?lk():k;},
  saved(k,v){ // 遊戲每次存檔後呼叫
    if(!C.uid||k!=='mori_save_v1')return;LS.set(lk()+'_t',String(Date.now()));C.pending=v;
    const wait=Math.max(0,15000-(Date.now()-C.pushT));clearTimeout(C.timer);C.timer=setTimeout(push,wait);
  },
  async removed(k){if(!C.uid||k!=='mori_save_v1')return;LS.del(lk()+'_t');C.pending=null;clearTimeout(C.timer);
    try{await FB.F.deleteDoc(FB.F.doc(FB.db,'mori_saves',C.uid));}catch(e){}},
  flush(){if(C.pending!=null){clearTimeout(C.timer);push();}}
};
addEventListener('pagehide',()=>MORI_CLOUD.flush());
document.addEventListener('visibilitychange',()=>{if(document.hidden)setTimeout(()=>MORI_CLOUD.flush(),50);});

async function syncDown(){ // 登入時：雲端較新就下載，本機較新就上傳
  setStat('☁️ 讀取雲端存檔…');
  let doc=null;try{const x=await FB.F.getDoc(FB.F.doc(FB.db,'mori_saves',C.uid));doc=x.exists()?x.data():null;}catch(e){console.warn(e);setStat('⚠️ 讀不到雲端存檔，先用本機存檔');return;}
  const lt=+(LS.get(lk()+'_t')||0),local=LS.get(lk());
  if(doc&&doc.save&&(!local||doc.t>lt)){LS.set(lk(),doc.save);LS.set(lk()+'_t',String(doc.t));setStat('☁️ 已載入雲端存檔');}
  else if(local&&(!doc||lt>doc.t)){C.pending=local;await push();}
  else setStat(doc?'☁️ 雲端存檔已同步':'☁️ 還沒有存檔，按「新遊戲」開始');
}

// ---------- 登入畫面 ----------
const $=s=>document.querySelector(s);
function setStat(t){const e=$('#mAuthStat');if(e)e.textContent=t;}
function showMenu(on){
  $('#tMenu').style.display=on?'':'none';$('#mAuth').style.display=on?'none':'';
  $('#mUser').style.display=on?'':'none';
  $('#mUserName').textContent=C.uid?'👤 '+C.name:'👤 訪客（只存在這台裝置）';
  $('#mLogout').textContent=C.uid?'登出':'登入帳號';
  if(on){const s=LS.get(MORI_CLOUD.key('mori_save_v1'));$('#tCont').style.display=s?'block':'none';}
}
async function afterLogin(u){C.uid=u.uid;C.name=(u.email||'').replace(MAIL,'');showMenu(true);await syncDown();showMenu(true);}
const errMsg=e=>{const c=(e&&e.code)||'';return c.includes('invalid-credential')||c.includes('wrong-password')||c.includes('user-not-found')?'帳號或密碼不對':c.includes('email-already-in-use')?'這個帳號已經有人用了':c.includes('weak-password')?'密碼至少 6 個字':c.includes('invalid-email')?'帳號只能用英文、數字':c.includes('network')?'網路連不上':'發生錯誤：'+c;};
async function doAuth(isNew){
  const id=$('#mId').value.trim().toLowerCase(),pw=$('#mPw').value;
  if(!/^[a-z0-9_]{3,20}$/.test(id)){setStat('帳號要 3～20 個英文、數字或底線');return;}
  if(pw.length<6){setStat('密碼至少 6 個字');return;}
  if(isNew&&!$('#mAgree').checked){setStat('請先勾選同意隱私權政策');return;}
  setStat(isNew?'建立帳號中…':'登入中…');
  try{const fb=await fbP;await fb.A.setPersistence(fb.auth,fb.A.browserLocalPersistence);
    const r=isNew?await fb.A.createUserWithEmailAndPassword(fb.auth,id+MAIL,pw):await fb.A.signInWithEmailAndPassword(fb.auth,id+MAIL,pw);
    $('#mPw').value='';await afterLogin(r.user);}
  catch(e){console.warn(e);setStat(errMsg(e));}
}
function buildUI(){
  const st=document.createElement('style');
  st.textContent='#mAuth,#mUser{display:flex;flex-direction:column;gap:8px;align-items:center;width:min(300px,90vw)}#mAuth input{width:100%;font:inherit;font-size:16px;padding:8px;border:2px solid #a07a4a;border-radius:7px;background:#fff8e8;color:#3b2a1a}#mAuth .mRow{display:flex;gap:8px;width:100%}#mAuth .mRow button{flex:1}#mAuthStat{min-height:1.2em;font-size:13px;color:#ffe9b8;text-shadow:0 1px 2px #000}#mUser{flex-direction:row;justify-content:center;font-size:13px;color:#ffe9b8;text-shadow:0 1px 2px #000}#mAgreeL{font-size:12px;color:#ffe9b8;text-shadow:0 1px 2px #000}#mAgreeL input{width:auto;vertical-align:middle}#mAgreeL a,#mPriv{color:#ffe9b8}#mPriv{font-size:12px;text-shadow:0 1px 2px #000}#mDel{color:#a02a2a}#mUser button{min-height:30px;font-size:12px;padding:2px 8px}';
  document.head.appendChild(st);
  const box=document.createElement('div');
  box.innerHTML='<div id="mAuth"><input id="mId" placeholder="帳號（英文或數字）" autocomplete="username" maxlength="20"><input id="mPw" type="password" placeholder="密碼（至少 6 個字）" autocomplete="current-password"><div class="mRow"><button class="wb" id="mIn">登入</button><button class="wb alt" id="mUp">註冊新帳號</button></div><label id="mAgreeL"><input type="checkbox" id="mAgree"> 註冊前我已閱讀並同意<a href="privacy.html" target="_blank">隱私權政策</a></label><button class="wb alt" id="mGuest" style="font-size:12px;min-height:32px">先不登入（存檔只留在這台裝置）</button></div><div id="mUser" style="display:none"><span id="mUserName"></span><button class="wb alt" id="mLogout">登出</button><button class="wb alt" id="mDel">刪除帳號</button></div><a id="mPriv" href="privacy.html" target="_blank">隱私權政策</a><div id="mAuthStat">連線中…</div>';
  $('#tMenu').after(...box.children);
  $('#tMenu').style.display='none';
  $('#mIn').onclick=()=>doAuth(false);$('#mUp').onclick=()=>doAuth(true);
  $('#mPw').addEventListener('keydown',e=>{if(e.key==='Enter')doAuth(false);});
  $('#mGuest').onclick=()=>{C.uid=null;showMenu(true);setStat('');};
  $('#mLogout').onclick=async()=>{MORI_CLOUD.flush();if(C.uid){try{await FB.A.signOut(FB.auth);}catch(e){}}C.uid=null;showMenu(false);setStat('');};
  let delArm=0;
  $('#mDel').onclick=async()=>{if(!C.uid)return;if(!delArm){delArm=1;$('#mDel').textContent='再按一次確認刪除';setStat('⚠️ 帳號和雲端存檔會永久刪除，無法復原');setTimeout(()=>{delArm=0;$('#mDel').textContent='刪除帳號';},5000);return;}
    delArm=0;setStat('刪除中…');const uid=C.uid;
    try{clearTimeout(C.timer);C.pending=null;await FB.F.deleteDoc(FB.F.doc(FB.db,'mori_saves',uid));await FB.A.deleteUser(FB.auth.currentUser);
      LS.del('mori_save_v1_'+uid);LS.del('mori_save_v1_'+uid+'_t');C.uid=null;showMenu(false);setStat('帳號已刪除');}
    catch(e){console.warn(e);setStat((e&&e.code||'').includes('recent-login')?'為了安全，請先登出再登入，然後馬上按刪除':'刪除失敗：'+((e&&e.code)||''));}
    $('#mDel').textContent='刪除帳號';};
  userP.then(u=>{if(u)afterLogin(u);else setStat('');}).catch(()=>setStat('⚠️ 連不上伺服器，可以先不登入遊玩'));
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',buildUI);else buildUI();

// ---------- 遠端連線房間 ----------
window.MORI_ROOM={async join(name){
  const fb=await fbP;const u=fb.auth.currentUser;if(!u)throw new Error('need-login');
  const {ref,set,onValue,onDisconnect,remove,serverTimestamp}=fb.D;
  const me=u.uid+'_'+Math.random().toString(36).slice(2,8);
  const roomRef=ref(fb.rt,'mori_rooms/'+name),myRef=ref(fb.rt,'mori_rooms/'+name+'/'+me);
  const peers=new Map(),subs=[];let mine={},conn=false;
  onValue(ref(fb.rt,'.info/connected'),s=>{conn=!!s.val();});
  await onDisconnect(myRef).remove();
  const unsub=onValue(roomRef,snap=>{
    const val=snap.val()||{},seen=new Set(),j=[],l=[],up=[];
    for(const id in val){if(id===me)continue;seen.add(id);let pr={};try{pr=JSON.parse(val[id].p||'{}')}catch(e){}
      const ex=peers.get(id),p={peer:id,isMe:false,sameTab:false,kind:'viewer',guest:false,by:null,presence:pr,updatedAt:val[id].t||Date.now()};
      peers.set(id,p);(ex?up:j).push(p);}
    for(const [id,p] of peers)if(!seen.has(id)){peers.delete(id);l.push(p);}
    const arr=[...peers.values()];subs.forEach(f=>{try{f({peers:arr,joined:j,left:l,updated:up})}catch(e){console.warn(e)}});
  });
  return{name,
    presence(pt){mine=Object.assign({},mine,pt);for(const k in pt)if(pt[k]===null)delete mine[k];return set(myRef,{p:JSON.stringify(mine),t:serverTimestamp()});},
    onPeers(f){subs.push(f);return()=>{const i=subs.indexOf(f);if(i>=0)subs.splice(i,1);};},
    peers(){return[...peers.values()];},connected(){return conn;},
    leave(){unsub();subs.length=0;return remove(myRef);}};
}};
})();
