// Read the editor's saved preference before first paint. The directory uses native links.
(() => {
  const key='bus-display-theme',root=document.documentElement,system=matchMedia('(prefers-color-scheme: dark)');
  let choice;
  try{choice=localStorage.getItem(key);}catch{}
  const paint=()=>{const dark=(choice==='dark'||choice==='light')?choice==='dark':system.matches;
    root.dataset.theme=dark?'dark':'light';
    const b=document.getElementById('theme-toggle');
    if(b){b.setAttribute('aria-pressed',String(dark));b.setAttribute('aria-label','深色模式');b.title=dark?'切换到浅色模式':'切换到深色模式';}
  };
  paint();system.addEventListener('change',paint);
  addEventListener('storage',e=>{if(e.key===key){choice=e.newValue;paint();}});
  addEventListener('DOMContentLoaded',()=>{
    paint();
    document.getElementById('theme-toggle').addEventListener('click',()=>{choice=root.dataset.theme==='dark'?'light':'dark';try{localStorage.setItem(key,choice);}catch{}paint();});
    const menu=document.querySelector('.tool-menu');
    document.addEventListener('click',e=>{if(menu.open&&(!menu.contains(e.target)||e.target.closest('a')))menu.open=false;});
    document.addEventListener('keydown',e=>{if(menu.open&&e.key==='Escape'){menu.open=false;menu.querySelector('summary').focus();}});
  });
})();
