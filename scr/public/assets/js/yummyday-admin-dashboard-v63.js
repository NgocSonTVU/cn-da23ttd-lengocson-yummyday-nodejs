/* Dashboard V63: real analytics only, no invented totals. */
(()=>{'use strict';
 const $=id=>document.getElementById(id);
 const fmt=n=>Number(n||0).toLocaleString('vi-VN');
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
 const colors=['#50ae59','#f7b934','#4da4e9','#b476dd','#f08a5a','#49b9b3'];
 function setup(){const app=$('application'),dash=$('page-dashboard'),top=app?.querySelector('.top');if(!app||!dash||!top||$('yd-v63-dashboard'))return;
  const heading=top.querySelector('#heading');const wrap=document.createElement('div');wrap.className='yd-v63-top-left';
  const toggle=document.createElement('button');toggle.id='ydSidebarToggle';toggle.type='button';toggle.textContent='☰';toggle.setAttribute('aria-label','Thu gọn thanh công cụ');toggle.setAttribute('aria-expanded','true');
  heading.parentNode.insertBefore(wrap,heading);wrap.append(toggle,heading);
  const setCollapsed=v=>{document.body.classList.toggle('yd-v63-collapsed',v);toggle.textContent=v?'☰':'≡';toggle.setAttribute('aria-expanded',String(!v));toggle.setAttribute('aria-label',v?'Mở thanh công cụ':'Thu gọn thanh công cụ');try{localStorage.setItem('yd-admin-sidebar-collapsed',String(v))}catch{}};
  let saved=false;try{saved=localStorage.getItem('yd-admin-sidebar-collapsed')==='true'}catch{}setCollapsed(saved);toggle.addEventListener('click',()=>setCollapsed(!document.body.classList.contains('yd-v63-collapsed')));
  const panel=document.createElement('div');panel.id='yd-v63-dashboard';panel.innerHTML=`<div class="yd-v63-metrics" aria-label="Tổng quan dữ liệu">
   <div class="yd-v63-metric"><span class="label">🍲 Món ăn</span><strong id="yd63Recipes">—</strong></div>
   <div class="yd-v63-metric"><span class="label">🥕 Nguyên liệu</span><strong id="yd63Ingredients">—</strong></div>
   <div class="yd-v63-metric"><span class="label">👥 Người dùng</span><strong id="yd63Users">—</strong></div>
   <div class="yd-v63-metric"><span class="label">⭐ Đánh giá</span><strong id="yd63Reviews">—</strong></div></div>
   <div class="yd-v63-grid">
    <section class="yd-v63-chartcard"><div class="yd-v63-charthead"><h2>👁️ Lượt xem</h2><strong id="yd63ViewsCount">—</strong></div><p class="yd-v63-description">6 món được xem nhiều nhất · Dữ liệu đã ghi nhận</p><div id="yd63ViewsChart" aria-label="Biểu đồ cột lượt xem theo món"></div></section>
    <section class="yd-v63-chartcard"><div class="yd-v63-charthead"><h2>❤️ Yêu thích</h2><strong id="yd63FavCount">—</strong></div><p class="yd-v63-description">Tỷ lệ lượt yêu thích theo 5 món dẫn đầu và nhóm còn lại</p><div id="yd63FavChart" aria-label="Biểu đồ tròn phân bổ lượt yêu thích"></div></section>
    <section class="yd-v63-chartcard"><div class="yd-v63-charthead"><h2>⭐ Đánh giá</h2><strong id="yd63ReviewCount">—</strong></div><p class="yd-v63-description">Phân bố số lượt đánh giá theo mức từ 1 đến 5 sao</p><div id="yd63ReviewChart" aria-label="Biểu đồ thanh ngang đánh giá 1 tới 5 sao"></div></section>
   </div><p class="yd-v63-footnote">Các số liệu được lấy từ MySQL; không ước lượng lượt xem theo ngày và không tạo số liệu giả.</p>`;
  const stats=dash.querySelector('.stats');stats.insertAdjacentElement('beforebegin',panel);
  const refresh=()=>{if(!app.hidden&&!dash.hidden)load();};$('refreshStats')?.addEventListener('click',refresh);document.querySelector('.navbtn[data-page="dashboard"]')?.addEventListener('click',()=>setTimeout(refresh,90));
  if(!app.hidden)load();else{const observer=new MutationObserver(()=>{if(!app.hidden){observer.disconnect();load()}});observer.observe(app,{attributes:true,attributeFilter:['hidden']});}
 }
 async function fetchAdmin(url){const token=localStorage.getItem('token');const res=await fetch(url,{headers:{Authorization:`Bearer ${token||''}`}});if(!res.ok)throw Error(`Không tải được thống kê (${res.status}).`);return res.json()}
 async function load(){const status=$('yd63ViewsChart');if(!status)return;try{
 const [data,rating]=await Promise.all([fetchAdmin('/api/admin/yd-pro/analytics'),fetchAdmin('/api/admin/yd-pro/rating-distribution')]);
 const recipes=Array.isArray(data.recipes)?data.recipes:[],cnt=data.counts||{};
 [['yd63Recipes',cnt.recipes],['yd63Ingredients',cnt.ingredients],['yd63Users',cnt.users],['yd63Reviews',cnt.reviews]].forEach(([id,v])=>{$(id).textContent=v==null?'—':fmt(v)});
 const total=key=>recipes.reduce((s,r)=>s+Math.max(0,Number(r[key])||0),0);
 $('yd63ViewsCount').textContent=fmt(total('views'))+' lượt';$('yd63FavCount').textContent=fmt(total('favorites'))+' lượt';$('yd63ReviewCount').textContent=fmt(rating.total)+' lượt';
 const top=recipes.filter(r=>Number(r.views)>0).sort((a,b)=>Number(b.views)-Number(a.views)||Number(a.id)-Number(b.id)).slice(0,6),peak=Math.max(1,...top.map(r=>Number(r.views)));
 status.innerHTML=top.length?`<div class="yd-v63-bars">${top.map(r=>`<div class="yd-v63-bar" title="${esc(r.title)}: ${fmt(r.views)} lượt"><span class="val">${fmt(r.views)}</span><div class="fill" style="height:${Math.max(2,100*Number(r.views)/peak)}%"></div></div>`).join('')}</div><div class="yd-v63-bar-labels">${top.map(r=>`<span title="${esc(r.title)}">${esc(r.title)}</span>`).join('')}</div>`:'<p class="yd-v63-chart-status">Chưa ghi nhận lượt xem.</p>';
 const favTotal=total('favorites'),favorites=recipes.filter(r=>Number(r.favorites)>0).sort((a,b)=>Number(b.favorites)-Number(a.favorites)||Number(a.id)-Number(b.id));
 const slices=favorites.slice(0,5).map(r=>({name:r.title,n:Number(r.favorites)}));const remaining=favorites.slice(5).reduce((s,r)=>s+Number(r.favorites),0);if(remaining)slices.push({name:'Các món khác',n:remaining});
 if(!favTotal){$('yd63FavChart').innerHTML='<p class="yd-v63-chart-status">Chưa ghi nhận lượt yêu thích.</p>'}else{
 let acc=0;const stops=slices.map((r,i)=>{const start=acc;acc+=r.n/favTotal*100;return `${colors[i]} ${start.toFixed(3)}% ${acc.toFixed(3)}%`}).join(',');
 $('yd63FavChart').innerHTML=`<div class="yd-v63-donut-layout"><div class="yd-v63-donut" style="background:conic-gradient(${stops})"><div class="yd-v63-donut-center">♥ ${fmt(favTotal)}<small>yêu thích</small></div></div><div class="yd-v63-legend">${slices.map((r,i)=>`<div class="yd-v63-legend-item" title="${esc(r.name)}"><span class="dot" style="background:${colors[i]}"></span><span>${esc(r.name)}</span><b>${(r.n/favTotal*100).toLocaleString('vi-VN',{maximumFractionDigits:1})}%</b></div>`).join('')}</div></div>`}
 const stars=rating.stars||{},totalRatings=Number(rating.total)||0,max=Math.max(1,...[1,2,3,4,5].map(n=>Number(stars[n]||0)));
 $('yd63ReviewChart').innerHTML=`<div class="yd-v63-ratings">${[5,4,3,2,1].map(n=>`<div class="yd-v63-ratingrow"><span>${n} ★</span><div class="track"><div class="fill" style="width:${Number(stars[n]||0)/max*100}%"></div></div><b>${fmt(stars[n]||0)}</b></div>`).join('')}</div><div class="yd-v63-ratingavg">Điểm trung bình <strong>${totalRatings?Number(rating.average||0).toLocaleString('vi-VN',{maximumFractionDigits:2}):'—'} / 5</strong></div>`;
 }catch(err){const msg=`Không thể tải biểu đồ: ${err.message}`;['yd63ViewsChart','yd63FavChart','yd63ReviewChart'].forEach(id=>$(id).innerHTML=`<p class="yd-v63-chart-status error">${esc(msg)}</p>`);console.error('[YummyDay Dashboard V63]',err)}
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',setup,{once:true});else setup();
})();
