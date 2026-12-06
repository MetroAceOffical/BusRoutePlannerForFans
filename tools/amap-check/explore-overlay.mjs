const protectedItems = '.map-fullscreen,.amap-logo,.amap-copyright,.amap-controls > *';
const finitePoint = p => p && Number.isFinite(p.x) && Number.isFinite(p.y);
const clamp = (value, low, high) => Math.max(low, Math.min(value, high));

// The sample SVG and live map supply their own coordinate projection.
export function createExploreOverlay({stage,project,decorateAction,paintGuides,hasGuides=()=>false}) {
  const doc = stage.ownerDocument, win = doc.defaultView;
  const canvas = doc.createElement('canvas');
  canvas.className = 'explore-fog';
  canvas.setAttribute('aria-hidden','true');
  canvas.hidden = true;
  stage.append(canvas);
  const ctx = canvas.getContext('2d');
  let fog = null, popup = null, frame = null, destroyed = false;

  function projectPoint(location) {
    if (!Array.isArray(location) || !Number.isFinite(location[0]) || !Number.isFinite(location[1])) return null;
    const pixel = project(location);
    return finitePoint(pixel) ? pixel : null;
  }

  function clearDisc(p,radius) {
    ctx.beginPath();
    ctx.arc(p.x,p.y,radius,0,2*Math.PI);
    ctx.fill();
  }

  function drawFog(w,h,protectedRects) {
    if (!fog || !ctx || !w || !h) return;
    const density = Math.min(win.devicePixelRatio || 1, 2);
    const cw = Math.max(1,Math.round(w*density)), ch = Math.max(1,Math.round(h*density));
    if (canvas.width !== cw) canvas.width = cw;
    if (canvas.height !== ch) canvas.height = ch;
    ctx.setTransform(cw/w,0,0,ch/h,0,0);
    ctx.clearRect(0,0,w,h);
    ctx.fillStyle = 'rgba(90, 96, 96, .56)';
    ctx.fillRect(0,0,w,h);
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = ctx.strokeStyle = '#000';
    ctx.lineWidth = 42;
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const path of fog.paths ?? []) {
      let start = null, count = 0;
      function finish() {
        if (count === 1) clearDisc(start,ctx.lineWidth/2);
        else if (count > 1) ctx.stroke();
        count = 0;
      }
      for (const location of path) {
        const p = projectPoint(location);
        if (!p) { finish(); continue }
        if (!count) { start = p; ctx.beginPath(); ctx.moveTo(p.x,p.y) }
        else ctx.lineTo(p.x,p.y);
        count++;
      }
      finish();
    }
    for (const entry of fog.points ?? []) {
      const p = projectPoint(Array.isArray(entry) ? entry : entry?.point);
      if (p) clearDisc(p,Number.isFinite(entry.radius) && entry.radius > 0 ? entry.radius : 34);
    }
    ctx.restore();
    for (const r of protectedRects) ctx.clearRect(r.left,r.top,r.width,r.height);
  }

  function placeBubble(w,h,protectedRects) {
    if (!popup) return;
    const {el,point} = popup, p = projectPoint(point);
    if (!p || p.x < 0 || p.y < 0 || p.x > w || p.y > h || !w || !h) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    const bw = el.offsetWidth, bh = el.offsetHeight, gap = 12, margin = 4;
    const candidates = [
      [p.x-bw/2, p.y-bh-gap], [p.x-bw/2,p.y+gap],
      [p.x-bw-gap,p.y-bh/2], [p.x+gap,p.y-bh/2],
    ];
    let lowest = Infinity;
    for (const [idealX,idealY] of candidates) {
      const x = clamp(idealX,margin,w-bw-margin), y = clamp(idealY,margin,h-bh-margin);
      let covered = 0;
      for (const r of protectedRects) {
        covered += Math.max(0,Math.min(x+bw,r.left+r.width)-Math.max(x,r.left)) *
          Math.max(0,Math.min(y+bh,r.top+r.height)-Math.max(y,r.top));
      }
      const overStation = p.x >= x-gap/2 && p.x <= x+bw+gap/2 && p.y >= y-gap/2 && p.y <= y+bh+gap/2;
      const score = covered*10000 + (overStation ? 1000 : 0) + Math.hypot(x-idealX,y-idealY);
      if (score < lowest) {
        lowest = score;
        el.style.left = x+'px';
        el.style.top = y+'px';
      }
    }
  }

  function paint() {
    if (destroyed || (!fog && !popup && !hasGuides())) return;
    const bounds = stage.getBoundingClientRect();
    const protectedRects = [];
    for (const el of stage.querySelectorAll(protectedItems)) {
      const r = el.getBoundingClientRect();
      if (r.width && r.height) protectedRects.push({
        left:r.left-bounds.left-2, top:r.top-bounds.top-2, width:r.width+4, height:r.height+4,
      });
    }
    drawFog(stage.clientWidth,stage.clientHeight,protectedRects);
    placeBubble(stage.clientWidth,stage.clientHeight,protectedRects);
    paintGuides?.(stage.clientWidth,stage.clientHeight,protectedRects,popup?.el.hidden===false?popup.point:null);
  }

  function refresh() {
    if (destroyed || frame !== null || (!fog && !popup && !hasGuides())) return;
    frame = win.requestAnimationFrame(()=>{frame=null; paint()});
  }

  function setFog(data) {
    fog = data;
    canvas.hidden = !data;
    refresh();
  }
  function clearFog() { setFog(null) }

  function closeBubble() {
    if (!popup) return;
    const {el,trigger} = popup;
    const restore = el.contains(doc.activeElement);
    popup = null;
    el.remove();
    if (restore && trigger?.isConnected) trigger.focus?.({preventScroll:true});
    refresh();
  }

  function openBubble({point,title,description,actions}) {
    if (destroyed) return;
    closeBubble();
    const trigger = doc.activeElement;
    const el = doc.createElement('section'), head = doc.createElement('div');
    const name = doc.createElement('strong'), dismiss = doc.createElement('button');
    const choices = doc.createElement('div');
    el.className = 'explore-bubble';
    el.setAttribute('role','dialog');
    el.setAttribute('aria-label',title);
    head.className = 'explore-bubble-head';
    name.textContent = title;
    dismiss.className = 'explore-dismiss';
    dismiss.type = 'button';
    if(decorateAction)decorateAction(dismiss,'close','关闭站点操作');
    else{
      dismiss.textContent = '×';
      dismiss.setAttribute('aria-label','关闭站点操作');
    }
    dismiss.addEventListener('click',closeBubble);
    head.append(name,dismiss);
    choices.className = 'explore-actions';
    for (const action of actions) {
      const button = doc.createElement('button');
      button.type = 'button';
      if (decorateAction && action.icon) decorateAction(button,action.icon,action.label);
      else button.textContent = action.label;
      button.disabled = Boolean(action.disabled);
      if (button.disabled && !description) {
        const hint = doc.createElement('small');
        hint.textContent = '不可用';
        button.append(hint);
      } else if (!button.disabled) {
        button.addEventListener('click',action.onClick);
      }
      choices.append(button);
    }
    el.append(head);
    if (description) {
      const note = doc.createElement('p');
      note.className = 'explore-bubble-note';
      note.textContent = description;
      el.append(note);
    }
    el.append(choices);
    for (const type of ['click','pointerdown','dblclick','wheel']) {
      el.addEventListener(type,event=>event.stopPropagation());
    }
    stage.append(el);
    popup = {el,point,trigger};
    paint();
    if (!el.hidden) (choices.querySelector('button:enabled') || dismiss).focus({preventScroll:true});
  }

  function escape(event) {
    if (!popup || event.key !== 'Escape' || event.defaultPrevented || doc.querySelector('dialog[open]')) return;
    event.preventDefault();
    closeBubble();
  }
  doc.addEventListener('keydown',escape,true);
  const resize = win.ResizeObserver ? new win.ResizeObserver(refresh) : null;
  resize?.observe(stage);
  win.addEventListener('resize',refresh);
  function destroy() {
    destroyed = true;
    resize?.disconnect();
    win.removeEventListener('resize',refresh);
    doc.removeEventListener('keydown',escape,true);
    if (frame !== null) win.cancelAnimationFrame(frame);
    closeBubble();
    canvas.remove();
    fog = null;
  }
  return {setFog,clearFog,openBubble,closeBubble,refresh,paint,destroy};
}
