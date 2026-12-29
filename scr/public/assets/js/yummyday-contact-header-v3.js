/* YUMMYDAY_CONTACT_HEADER_V3 – only progressive enhancement for navigation. */
(()=>{'use strict';
  const fav=document.getElementById('ydcFavNav');
  let user=null;
  try{user=JSON.parse(sessionStorage.getItem('user')||'null');}catch{}
  if(fav&&user&&sessionStorage.getItem('token'))fav.hidden=false;
  const dropdown=document.querySelector('.ydc-method-menu');
  if(dropdown){
    document.addEventListener('click',ev=>{if(dropdown.open&&!dropdown.contains(ev.target))dropdown.open=false;});
    document.addEventListener('keydown',ev=>{if(ev.key==='Escape'&&dropdown.open){dropdown.open=false;dropdown.querySelector('summary')?.focus();}});
  }
})();
