/* offline, updates, old-data rescue */
const net=el("small",""),upd=el("button","");upd.hidden=true;$("#status").after(net,upd);
const online=()=>net.textContent=navigator.onLine?"● Online":"○ Offline: logging still works, data stays on this phone";
addEventListener("online",online);addEventListener("offline",online);online();
navigator.storage?.persist?.();
if("serviceWorker" in navigator)navigator.serviceWorker.register("service-worker.js").then(reg=>{if(!reg)return;
 const offer=w=>{upd.hidden=false;upd.textContent="Update ready: tap to install";upd.onclick=()=>{if(pending()||draft.id)return toast("Save your workout first, then update");navigator.serviceWorker.addEventListener("controllerchange",()=>location.reload());w.postMessage("skip")}};
 if(reg.waiting)offer(reg.waiting);
 reg.onupdatefound=()=>{const w=reg.installing;w.onstatechange=()=>{if(w.state==="installed"&&navigator.serviceWorker.controller)offer(w)}};
});
/* an earlier app version kept workouts in IndexedDB: copy them only if this one has none */
(async()=>{try{if(window.claude||ls("logs")||!(await indexedDB.databases()).some(d=>d.name==="barband"))return;const old=await store();if(old?.length&&ls("logs",old)){logs=old;canon();render()}}catch(e){}})();
