/* offline, updates, old-data rescue */
const net = el("small", "");
const upd = el("button", "");
upd.hidden = true;
$("#status").after(net, upd);
const online = () => {
  net.textContent = navigator.onLine ? "● Online" : "○ Offline: logging still works, data stays on this phone";
};
addEventListener("online", online);
addEventListener("offline", online);
online();
navigator.storage?.persist?.();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("service-worker.js").then(reg => {
    if (!reg) return;
    const offer = w => {
      upd.hidden = false;
      upd.textContent = "Update ready: tap to install";
      upd.onclick = () => {
        if (pending() || draft.id) return toast("Save your workout first, then update");
        navigator.serviceWorker.addEventListener("controllerchange", () => location.reload());
        w.postMessage("skip");
      };
    };
    if (reg.waiting) offer(reg.waiting);
    reg.onupdatefound = () => {
      const w = reg.installing;
      w.onstatechange = () => {
        if (w.state === "installed" && navigator.serviceWorker.controller) offer(w);
      };
    };
  });
}

/* Earlier app version kept workouts in IndexedDB: copy them only if localStorage has none */
(async () => {
  try {
    if (ls("logs") || !(await indexedDB.databases()).some(d => d.name === "barband")) return;
    const wait = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    const od = await wait(indexedDB.open("barband"));
    const old = [];
    for (const n of od.objectStoreNames) {
      old.push(...(await wait(od.transaction(n).objectStore(n).getAll())).flat().filter(l => l && l.t && l.ex));
    }
    od.close();
    if (old.length && !ls("logs") && ls("logs", old)) {
      logs = old;
      canon();
      render();
    }
  } catch (e) {
    console.warn("Old data not copied", e);
  }
})();
