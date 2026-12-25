/* Spotify remote control: Authorization Code with PKCE, no secret */
const REDIRECT=location.origin+location.pathname.replace(/index\.html$/,"");
const SCOPE="user-read-playback-state user-modify-playback-state playlist-read-private";
const STAGES={warm:"Warm-up",strength:"Strength",hard:"Difficult sets",rest:"Rest",final:"Final sets",done:"Workout done"};
const MOODS=["Cold and serious","Emotional but focused","Aggressive training","Quiet reflection","Comeback mode"];
const music=()=>ls("music")||{id:"",auto:false,map:{},moods:{}};
const keep=m=>ls("music",m);
let renewing=null,playing=null,lists=[],msg="",lastSwitch=0,lastStage="";
const box=el("details");box.className="ex";box.id="music";$("#view").before(box);
const b64=a=>btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
async function connect(){
 const v=b64(crypto.getRandomValues(new Uint8Array(48))),state=b64(crypto.getRandomValues(new Uint8Array(12)));ls("pkce",{v,state});
 location.assign("https://accounts.spotify.com/authorize?"+new URLSearchParams({client_id:music().id,response_type:"code",redirect_uri:REDIRECT,scope:SCOPE,state,code_challenge_method:"S256",code_challenge:b64(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v)))}));
}
function disconnect(why=""){ls("sp",null);playing=null;lists=[];msg=why;draw()}
async function token(body){
 const r=await fetch("https://accounts.spotify.com/api/token",{method:"POST",body:new URLSearchParams({client_id:music().id,...body})}),j=await r.json();
 if(!r.ok){if(j.error==="invalid_grant"){const m="Spotify session expired. Connect again.";disconnect(m);throw new Error(m)}throw new Error(j.error_description||j.error)}
 const sp={at:j.access_token,rt:j.refresh_token||ls("sp")?.rt,exp:Date.now()+(j.expires_in-60)*1000};ls("sp",sp);return sp;
}
async function api(path,method="GET",body){
 let sp=ls("sp");if(!sp)throw new Error("Not connected");
 if(Date.now()>sp.exp)sp=await (renewing=renewing||token({grant_type:"refresh_token",refresh_token:sp.rt}).finally(()=>renewing=null));
 const r=await fetch("https://api.spotify.com/v1/"+path,{method,headers:{Authorization:"Bearer "+sp.at},body:body&&JSON.stringify(body)});
 if(r.status===401){ls("sp",{...sp,exp:0});throw new Error("Session refreshed, tap again")}
 if(r.status===404)throw new Error("No active device. Open Spotify, play something, then come back.");
 if(r.status===403)throw new Error("Spotify refused: check Premium and that your account is allowed in the dashboard.");
 if(r.status===429)throw new Error("Too many requests. Wait a minute.");
 if(!r.ok)throw new Error("Spotify error "+r.status);
 const t=await r.text();try{return JSON.parse(t)}catch(e){return null}
}
async function refresh(){
 if(!ls("sp")||!navigator.onLine){playing=null;return draw()}
 try{playing=await api("me/player");msg=""}catch(e){playing=null;msg=e.message}draw();
}
async function cmd(path,method,body){try{await api("me/player/"+path,method,body);setTimeout(refresh,900)}catch(e){msg=e.message;draw()}}
const playList=uri=>cmd("play","PUT",{context_uri:uri});
const link=u=>{const [,type,id]=u.split(":");return "https://open.spotify.com/"+type+"/"+id};
function open_(p,text,url){const a=el("a",text,p);a.href=url;a.target="_blank";a.rel="noopener";a.style.cssText="display:block;color:var(--acc);padding:10px 0"}
function pickList(p,label,value,set){const s=el("select",null,el("label",label,p));el("option","None",s).value="";lists.forEach(l=>el("option",l.name,s).value=l.uri);s.value=value||"";s.onchange=()=>set(s.value)}
function draw(){
 box.hidden=!["Home","Guide","Today"].includes(tab);
 if(box.contains(document.activeElement)&&/INPUT|SELECT/.test(document.activeElement.tagName))return;
 const m=music(),on=!!ls("sp"),t=playing?.item,was=box.querySelector("details")?.open;box.textContent="";
 el("summary","🎵 "+(t?(playing.is_playing?"Playing: ":"Paused: ")+t.name:on?"Spotify: nothing confirmed playing":"Connect Spotify"),box);
 if(msg)el("small",msg,box);
 if(!on){const i=el("input",null,el("label","Spotify Client ID",box));i.value=m.id;i.onchange=()=>{m.id=i.value.trim();keep(m)};el("small","Redirect URI: "+REDIRECT,box);el("small","Needs Spotify Premium. Sign-in happens on Spotify’s own page.",box);
  el("button","Connect Spotify",box).onclick=()=>{m.id=i.value.trim();keep(m);/^[a-f0-9]{32}$/i.test(m.id)&&navigator.onLine?connect():toast("Needs internet and a 32-character Client ID")};return}
 if(t){const r=el("div",null,box);r.className="row";const art=t.album?.images?.at(-1)?.url;if(art){const im=el("img",null,r);im.src=art;im.alt="Album cover";im.width=im.height=64}
  el("div",t.name+" · "+(t.artists||[]).map(a=>a.name).join(", ")+" · "+(t.album?.name||""),r);open_(box,"Open song in Spotify",t.external_urls.spotify)}
 const c=el("div",null,box);c.className="row";
 [["⏮","Previous",()=>cmd("previous","POST")],[playing?.is_playing?"⏸":"▶",playing?.is_playing?"Pause":"Play",()=>cmd(playing?.is_playing?"pause":"play","PUT")],["⏭","Next",()=>cmd("next","POST")],["↻","Refresh",refresh]].forEach(([x,l,f])=>{const b=el("button",x,c);b.setAttribute("aria-label",l);b.onclick=f});
 pickList(box,"Workout playlist (tap ▶ Start below)",m.fav,v=>{m.fav=v;keep(m);draw()});
 if(m.fav){el("button","▶ Start workout playlist",box).onclick=()=>playList(m.fav);open_(box,"Open playlist in Spotify",link(m.fav))}
 const d=el("details",null,box);d.open=!!was;el("summary","Automation and moods",d);
 const l=el("label",null,d),ck=el("input",null,l);ck.type="checkbox";ck.style.width="auto";ck.checked=m.auto;l.append(" Switch playlists by workout stage (only while music is already playing)");ck.onchange=()=>{m.auto=ck.checked;keep(m)};
 for(const k in STAGES)pickList(d,STAGES[k],m.map[k],v=>{m.map[k]=v;keep(m)});
 el("h2","Her Mode moods",d);
 MOODS.forEach(n=>{pickList(d,n,m.moods[n],v=>{m.moods[n]=v;keep(m);draw()});if(m.moods[n])el("button","▶ "+n,d).onclick=()=>playList(m.moods[n])});
 el("button","Disconnect Spotify",box).onclick=()=>disconnect("Disconnected. You can also remove the app in your Spotify account settings.");
}
/* at most one automatic switch per 3 minutes, never starts silent music */
async function stage(k){
 const m=music(),uri=m.map[k];if(!m.auto||!uri||k===lastStage||!ls("sp")||!navigator.onLine||Date.now()-lastSwitch<18e4)return;
 try{const s=await api("me/player");if(!s?.is_playing||s.context?.uri===uri)return;lastStage=k;lastSwitch=Date.now();await playList(uri)}catch(e){msg=e.message;draw()}
}
const render0=render;render=function(){render0();draw()};
const onSet0=onSet;onSet=function(name,n,done){const pr=onSet0(name,n,done),total=sum(all().map(k=>nums(draft[day+k]).length));
 stage(step===P[day].length-1?"final":!total?"warm":done.length===2?"hard":"strength");return pr};
const startRest0=startRest;startRest=function(...a){startRest0(...a);setTimeout(()=>stage("rest"),1500)};
let lastDone=savedCount;setInterval(()=>{if(savedCount!==lastDone){lastDone=savedCount;stage("done")}},1000);
setInterval(()=>{if(!document.hidden&&ls("sp")&&(box.open||music().auto))refresh()},10000);
box.ontoggle=()=>{if(box.open)refresh()};
(async()=>{
 const q=new URLSearchParams(location.search),p=ls("pkce");
 if(q.has("code")||q.has("error")){HIST.replaceState(null,"",REDIRECT);
  if(q.get("code")&&p&&q.get("state")===p.state)try{await token({grant_type:"authorization_code",code:q.get("code"),redirect_uri:REDIRECT,code_verifier:p.v});toast("Spotify connected")}catch(e){msg="Connection failed: "+e.message}
  else msg="Spotify sign-in was cancelled or didn’t match. Try again.";ls("pkce",null)}
 if(ls("sp"))try{lists=(await api("me/playlists?limit=50")).items.filter(Boolean)}catch(e){msg=e.message}
 refresh();
})();
