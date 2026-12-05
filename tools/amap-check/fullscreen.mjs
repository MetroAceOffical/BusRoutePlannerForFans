export function initFullscreen(onResize) {
 const doc = document, root = doc.documentElement, byId = id => doc.getElementById(id);
 const toggle = byId('fullscreenToggle'), label = byId('fullscreenLabel');
 const drawer = byId('detailPanel'), drawerToggle = byId('detailToggle');
 let active = false, requestedNative = false, scrollX = 0, scrollY = 0;

 function paint() {
  root.classList.toggle('atlas-fullscreen', active);
  toggle.setAttribute('aria-pressed', active);
  label.textContent = active ? '退出全屏' : '全屏';
  toggle.setAttribute('title', label.textContent);toggle.setAttribute('aria-label', label.textContent);
  drawerToggle.hidden = !active;
  if (!active) drawer.hidden = false;
  drawerToggle.textContent = drawer.hidden ? '显示详情' : '收起详情';
  drawerToggle.setAttribute('aria-expanded', !drawer.hidden);
  root.classList.toggle('atlas-detail-hidden', active && drawer.hidden);
  window.requestAnimationFrame(onResize);
 }
 function enter() {
  if (active) return;
  scrollX = window.scrollX;
  scrollY = window.scrollY;
  active = true;
  paint();
  // The document includes the credential dialog and the live status region.
  // Keep the viewport layout even if browser policy rejects the native request.
  if (root.requestFullscreen && !doc.fullscreenElement) {
   requestedNative = true;
   try {
    root.requestFullscreen().catch(() => { requestedNative = false });
   } catch { requestedNative = false }
  }
 }
 function exit() {
  if (!active) return;
  active = false;
  paint();
  if (requestedNative && doc.fullscreenElement === root) {
   doc.exitFullscreen().catch(() => {});
  }
  toggle.focus({preventScroll:true});
  window.scrollTo(scrollX, scrollY);
 }
 toggle.addEventListener('click', () => active ? exit() : enter());
 drawerToggle.addEventListener('click', () => {
  drawer.hidden = !drawer.hidden;
  paint();
 });
 doc.addEventListener('fullscreenchange', () => {
  if (!requestedNative) return;
  if (doc.fullscreenElement === root) {
   // An exit click can arrive before the native enter request completes.
   if (!active) doc.exitFullscreen().catch(() => {});
  } else {
   requestedNative = false;
   exit();
  }
 });
 doc.addEventListener('keydown', event => {
  if (event.key === 'Escape' && active && !event.defaultPrevented && !byId('access').open) {
   event.preventDefault();
   exit();
  }
 });
 paint();
 return {enter, exit};
}
