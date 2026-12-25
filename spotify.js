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
let mood="",connecting=false,seenAt=0,shown="";
const art=(p,src,cls)=>{const i=el(src?"img":"i",null,p);if(src){i.src=src;i.alt=""}if(cls)i.className=cls;return i};
const clock=ms=>Math.floor(ms/60000)+":"+String(Math.floor(ms/1000)%60).padStart(2,"0");
function tick(){const t=playing?.item,p=box.querySelector("progress");if(!t||!p)return;const at=Math.min(t.duration_ms||0,(playing.progress_ms||0)+(playing.is_playing?Date.now()-seenAt:0));p.max=t.duration_ms||1;p.value=at;box.querySelector(".time").textContent=clock(at)+" / "+clock(t.duration_ms||0)}
setInterval(tick,1000);
function draw(){
 box.hidden=!["Home","Guide","Today"].includes(tab);
 if(box.contains(document.activeElement)&&/INPUT|SELECT/.test(document.activeElement.tagName))return;
 if(playing&&playing!==shown){shown=playing;seenAt=Date.now()}
 const m=music(),on=!!ls("sp"),t=playing?.item,open=[...box.querySelectorAll("details")].map(d=>d.open),x=box.querySelector(".shelf")?.scrollLeft||0;box.textContent="";
 const s=el("summary",null,box);if(t)art(s,t.album?.images?.at(-1)?.url);el("span",connecting?"Connecting to Spotify…":t?(playing.is_playing?"Playing: ":"Paused: ")+t.name:on?"♫ Music: nothing playing":"♫ Connect Spotify",s);
 if(msg){const e=el("p",msg,box);e.setAttribute("role","alert")}
 if(!on){el("p","Control your own Spotify from your workout. Premium is needed, and you sign in on Spotify’s page.",box);const i=el("input",null,el("label","Spotify Client ID",box));i.value=m.id;i.onchange=()=>{m.id=i.value.trim();keep(m)};el("small","Redirect URI: "+REDIRECT,box);
  const b=el("button",connecting?"Connecting…":"Connect Spotify",box);b.disabled=connecting;b.onclick=()=>{m.id=i.value.trim();keep(m);/^[a-f0-9]{32}$/i.test(m.id)&&navigator.onLine?connect():toast("Needs internet and a 32-character Client ID")};return}
 if(t){art(box,t.album?.images?.[0]?.url,"art");el("div",t.name,box).className="title";el("span",(t.artists||[]).map(a=>a.name).join(", "),box).className="mid";el("progress",null,box);el("small","",box).className="time mid"}
 else el("p","Start any song in Spotify, then control it here.",box).className="mid";
 el("small",playing?.device?"On "+playing.device.name:navigator.onLine?"Connected · no active device":"Offline",box).className="mid";
 const c=el("div",null,box);c.className="ctl";
 [["⏮","Previous",()=>cmd("previous","POST")],[playing?.is_playing?"⏸":"▶",playing?.is_playing?"Pause":"Play",()=>cmd(playing?.is_playing?"pause":"play","PUT")],["⏭","Next",()=>cmd("next","POST")]].forEach(([g,l,f],k)=>{const b=el("button",g,c);b.setAttribute("aria-label",l);if(k===1)b.className="main";b.onclick=f});
 if(t)open_(box,"Open song in Spotify",t.external_urls.spotify);else open_(box,"Open Spotify","https://open.spotify.com/");
 el("h2","Your playlists",box);const shelf=el("div",null,box);shelf.className="shelf";
 lists.forEach(l=>{const b=el("button",null,shelf);art(b,l.images?.[0]?.url);el("span",l.name,b);b.setAttribute("aria-pressed",m.fav===l.uri);b.onclick=()=>{m.fav=l.uri;keep(m);draw()}});shelf.scrollLeft=x;
 if(m.fav){el("button","▶ Start workout playlist",box).onclick=()=>playList(m.fav);open_(box,"Open playlist in Spotify",link(m.fav))}
 const md=el("details",null,box);md.open=!!open[0];el("summary","Her Mode moods",md);const g=el("div",null,md);g.className="moods";
 MOODS.forEach(n=>{const b=el("button",n,g);b.setAttribute("aria-pressed",mood===n);b.onclick=()=>{mood=n;draw()}});
 if(mood){pickList(md,"Playlist for “"+mood+"”",m.moods[mood],v=>{m.moods[mood]=v;keep(m);draw()});if(m.moods[mood])el("button","▶ Play "+mood,md).onclick=()=>playList(m.moods[mood])}
 const d=el("details",null,box);d.open=!!open[1];el("summary","Automatic switching",d);
 const l=el("label",null,d),ck=el("input",null,l);ck.type="checkbox";ck.style.width="auto";ck.checked=m.auto;l.append(" Switch by workout stage, only while music plays");ck.onchange=()=>{m.auto=ck.checked;keep(m)};
 for(const k in STAGES)pickList(d,STAGES[k],m.map[k],v=>{m.map[k]=v;keep(m)});
 el("button","↻ Refresh",box).onclick=refresh;el("button","Disconnect Spotify",box).onclick=()=>disconnect("Disconnected.");tick();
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
box.open=!!ls("musicOpen");box.ontoggle=()=>{ls("musicOpen",box.open);if(box.open)refresh()};
(async()=>{
 const q=new URLSearchParams(location.search),p=ls("pkce");
 if(q.has("code")||q.has("error")){HIST.replaceState(null,"",REDIRECT);connecting=true;draw();
  if(q.get("code")&&p&&q.get("state")===p.state)try{await token({grant_type:"authorization_code",code:q.get("code"),redirect_uri:REDIRECT,code_verifier:p.v});toast("Spotify connected")}catch(e){msg="Connection failed: "+e.message}
  else msg="Spotify sign-in was cancelled or didn’t match. Try again.";connecting=false;ls("pkce",null)}
 if(ls("sp"))try{lists=(await api("me/playlists?limit=50")).items.filter(Boolean)}catch(e){msg=e.message}
 refresh();
})();
