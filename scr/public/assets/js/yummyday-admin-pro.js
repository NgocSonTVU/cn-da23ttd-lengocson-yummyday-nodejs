/* YUMMYDAY_V60_PHAN_NHOM_BO_KHAC: remove the old unclassified group option. */
/* YummyDay Admin Pro - dashboard real-data charts, edit ingredient groups, Excel export. */
(() => {
  'use strict';
  const GROUPS = [
    ['meat','🥩','Thịt & đồ sống'],['seafood','🐟','Cá & hải sản'],
    ['vegetables','🥬','Rau củ'],['beans','🍄','Nấm & các loại đậu'],
    ['spices','🧂','Gia vị & nước sốt'],['staples','🍚','Bún, mì & đồ khô'],
    ['dairy','🥚','Trứng & sữa'],['fruit','🍋','Trái cây'],
    ['liquids','🥤','Đồ uống & nước dùng']
  ];
  const $ = id => document.getElementById(id);
  const esc = v => String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = n => (Number(n)||0).toLocaleString('vi-VN');
  const state = {metric:'views',analytics:[],ingredients:[],keyword:'',filter:'all',page:1,perPage:18};
  const token = () => localStorage.getItem('token')||'';
  async function api(path, options={}){
    const res=await fetch(path,{...options,headers:{...options.headers,Authorization:`Bearer ${token()}`}});
    if(!res.ok){let json={};try{json=await res.json();}catch{}throw new Error(json.message||`HTTP ${res.status}`);}
    return res.json();
  }
  function inferredGroup(item){
    const raw=String(item.name||'').toLocaleLowerCase('vi');
    const n=raw.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').trim();
    if(/^(ca($| (?!chua|rot|tim|phe))|tom($| )|muc($| )|cua($| )|ghe($| )|ngheu($| )|hen($| )|oc($| )|bach tuoc|hau($| )|so huyet|ca hoi)/.test(n))return 'seafood';
    if(/^(thit($| )|heo($| )|bo($| )|ga($| )|vit($| )|suon($| )|gio heo|uc ga|bap bo|chan gio)/.test(n) && !raw.startsWith('bơ'))return 'meat';
    if(/^(trung|sua($| )|pho mai|bo lat|bo toi)/.test(n)||raw.startsWith('bơ'))return 'dairy';
    if(/^(nam($| )|chan nam|moc nhi|dau hu|dau phu|tau hu ky|dau lang|dau xanh|dau trang)/.test(n))return 'beans';
    if(/^(bot (?:canh|ca ri|nem|ngot|nghe|ot)|dau (?:an|hao|me|olive|toi|dieu)|nuoc (?:mam|tuong|mau)|muoi|duong|hat (?:nem|tieu)|tieu|ot($| )|giam|mat ong|sa te|sot|tuong|g[uư]ng|toi|hanh phi|hoa hoi|que|gia vi|thao qua)/.test(n))return 'spices';
    if(/^(banh|bun($| )|gao($| )|mien($| )|nui($| )|bot($| )|nep|com me)/.test(n))return 'staples';
    if(/^(ca chua|ca rot|bap cai|bong cai|bap |cai |rau($| )|bi($| )|bi ngo|khoai|muop|muong|dua leo|dua chuot|hanh tay|hanh la|xa lach|su su|cu cai|ngo($| ))/.test(n))return 'vegetables';
    if(/^(chanh($| )|khe($| )|thom($| )|tao($| )|xoai($| )|cam($| )|chuoi($| )|buoi($| )|du du|trai cay)/.test(n))return 'fruit';
    if(/^(bia($| )|ruou($| )|nuoc($| )|nuoc loc|nuoc dung|nuoc dua|nuoc uong)/.test(n))return 'liquids';
    return 'other';
  }
  const effectiveGroup = i => i.group_key || inferredGroup(i);
  function build(){
    const dash=$('page-dashboard'), stats=dash?.querySelector('.stats');
    if(!dash||!stats||$('ydpBoard'))return;
    stats.insertAdjacentHTML('afterend', `
      <div id="ydpBoard" class="ydp-sect">
        <section class="ydp-card"><div class="ydp-head"><h2>📊 Thống kê tương tác với công thức</h2>
          <div class="ydp-controls"><button class="ydp-toggle" data-metric="views" aria-pressed="true">Lượt xem</button>
          <button class="ydp-toggle" data-metric="favorites" aria-pressed="false">Yêu thích</button>
          <button class="ydp-toggle" data-metric="reviews" aria-pressed="false">Đánh giá</button></div></div>
          <p class="ydp-sub">Dữ liệu thực tế đã ghi nhận trong MySQL · Từ trước đến nay</p><div id="ydpChart" class="ydp-bars"></div>
          <p id="ydpChartMsg" class="ydp-notice" role="status"></p></section>
        <section class="ydp-card"><div class="ydp-head"><h2>🏆 Top món ăn nổi bật</h2><span class="ydp-notice">Xếp theo chỉ số đang chọn</span></div>
          <div id="ydpRanking" class="ydp-ranked"></div>

        </section>
      </div>
      <section class="ydp-card ydp-groupsum"><div class="ydp-head"><h2>🥕 Quản lý nguyên liệu theo nhóm</h2>
          <button class="ydp-toggle" type="button" id="ydpOpenGroups">Xem và chỉnh nhóm nguyên liệu →</button></div>
          <div class="ydp-grouplist" id="ydpGroupSummary"><p class="ydp-sub">Đang tải nhóm từ MySQL…</p></div>
      </section>`);
    const list=$('page-list');
    if(list && !$('ydpReportPanel')){
      list.querySelector('.card').insertAdjacentHTML('beforebegin', `<section id="ydpReportPanel" class="ydp-card ydp-report-panel" aria-label="Báo cáo Excel">
        <div class="ydp-report-recipes" hidden><div class="ydp-head"><div><h2>📊 Báo cáo món ăn</h2><p class="ydp-sub">Số lượt xem và yêu thích đã được ghi nhận trên hệ thống.</p></div></div>
          <div class="ydp-exportrow"><button id="ydpExportRecipes" class="ydp-export" type="button">↓ Excel danh sách món ăn</button>
            <button id="ydpExportTop" class="ydp-export ydp-export-soft" type="button">↓ Excel top lượt xem & yêu thích</button></div>
        </div>
        <div class="ydp-report-ingredients" hidden><div class="ydp-head"><div><h2>📅 Báo cáo nguyên liệu hàng tuần</h2><p class="ydp-sub">Mới: tạo trong tuần chọn · Cũ: tạo trước tuần đó (theo ngày tạo trong MySQL).</p></div></div>
          <div class="ydp-exportrow"><label for="ydpWeekOffset" class="ydp-week-label">Chọn tuần</label>
            <select class="ydp-week" id="ydpWeekOffset" aria-label="Chọn tuần báo cáo">${Array.from({length:9},(_,i)=>`<option value="${i}">${i===0?'Tuần hiện tại':i===1?'Tuần trước':`${i} tuần trước`}</option>`).join('')}</select>
            <button id="ydpExportWeekly" class="ydp-export" type="button">↓ Xuất Excel nguyên liệu cũ / mới</button></div>
        </div><p id="ydpExportMsg" class="ydp-notice" role="status" aria-live="polite"></p>
      </section>`);
    }
    if(list && !$('ydpIngredientManager')){
      const card=list.querySelector('.card');
      card.insertAdjacentHTML('beforebegin', `<section id="ydpIngredientManager" class="ydp-card">
        <div class="ydp-head"><h2>🥕 Phân nhóm nguyên liệu</h2><span class="ydp-notice">Nhóm đã lưu sẽ được dùng trên trang chủ</span></div>
        <p class="ydp-sub">Chọn nhóm cho nguyên liệu, bấm Lưu. Các nhóm chưa gán thủ công được đề xuất từ tên nguyên liệu.</p>
        <div class="ydp-grouptoolbar"><input type="search" id="ydpGroupSearch" placeholder="Tìm nguyên liệu (có hoặc không dấu)…" aria-label="Tìm nguyên liệu">
        <select id="ydpGroupFilter" aria-label="Lọc nhóm"><option value="all">Tất cả nhóm</option>${GROUPS.map(([id,icon,label])=>`<option value="${id}">${icon} ${esc(label)}</option>`).join('')}</select>
        <button class="ydp-toggle" id="ydpGroupReload" type="button">↻ Tải lại</button></div>
        <div class="ydp-group-table"><table><thead><tr><th>Nguyên liệu</th><th>Nhóm hiện tại</th><th>Chọn nhóm mới</th><th>Thao tác</th></tr></thead><tbody id="ydpGroupRows"><tr><td colspan="4" class="empty">Đang tải nguyên liệu...</td></tr></tbody></table></div>
        <button id="ydpGroupRetry" class="ydp-toggle" type="button" hidden>↻ Thử tải lại dữ liệu nhóm</button>
        <div class="ydp-pager"><span id="ydpGroupCount" class="ydp-notice"></span><button class="ydp-toggle" type="button" id="ydpGroupPrev">← Trước</button>
          <button class="ydp-toggle" type="button" id="ydpGroupNext">Sau →</button></div>
        <p id="ydpGroupMsg" class="ydp-notice" role="status"></p>
      </section>`);
    }
    document.querySelectorAll('[data-metric]').forEach(btn=>btn.addEventListener('click',()=>{
      state.metric=btn.dataset.metric;
      document.querySelectorAll('[data-metric]').forEach(x=>x.setAttribute('aria-pressed',String(x===btn)));
      renderCharts();
    }));
    $('ydpOpenGroups')?.addEventListener('click',()=>{
      document.querySelector('.navbtn[data-page="ingredients"]')?.click();
      setTimeout(()=>$('ydpIngredientManager')?.scrollIntoView({behavior:'smooth',block:'start'}),80);
    });
    $('ydpExportRecipes')?.addEventListener('click',()=>exportExcel('recipes','DanhSachMonAn'));
    $('ydpExportTop')?.addEventListener('click',()=>exportExcel('top','TopMonAn'));
    $('ydpExportWeekly')?.addEventListener('click',()=>exportExcel('ingredients_weekly','NguyenLieuTuan',Number($('ydpWeekOffset')?.value||0)));
    $('ydpGroupRetry')?.addEventListener('click',loadIngredients);
    $('ydpGroupSearch')?.addEventListener('input',e=>{state.keyword=e.target.value;state.page=1;renderIngredients();});
    $('ydpGroupFilter')?.addEventListener('change',e=>{state.filter=e.target.value;state.page=1;renderIngredients();});
    $('ydpGroupReload')?.addEventListener('click',loadIngredients);
    $('ydpGroupPrev')?.addEventListener('click',()=>{state.page=Math.max(1,state.page-1);renderIngredients();});
    $('ydpGroupNext')?.addEventListener('click',()=>{state.page+=1;renderIngredients();});
    $('ydpGroupRows')?.addEventListener('click',saveGroup);
    document.querySelectorAll('.navbtn[data-page]').forEach(btn=>btn.addEventListener('click',()=>{
      setTimeout(()=>{
        document.body.classList.toggle('ydp-ingredients-page',btn.dataset.page==='ingredients');
        const report=$('ydpReportPanel');
        if(report){report.hidden=!['recipes','ingredients'].includes(btn.dataset.page);
          report.querySelector('.ydp-report-recipes').hidden=btn.dataset.page!=='recipes';
          report.querySelector('.ydp-report-ingredients').hidden=btn.dataset.page!=='ingredients';
          $('ydpExportMsg').textContent='';}
        if(btn.dataset.page==='dashboard')loadAnalytics();
        if(btn.dataset.page==='ingredients')loadIngredients();
      },0);
    }));
    $('refreshStats')?.addEventListener('click',()=>{loadAnalytics();loadIngredients();});
    // Dữ liệu chỉ được tải khi giao diện Admin đã xác thực tại máy chủ.
    const whenVisible=()=>{
      if(!$('application').hidden){loadAnalytics();loadIngredients();return true;}
      return false;
    };
    if(!whenVisible()){
      const authTimer=setInterval(()=>{if(whenVisible()||!document.getElementById('checking')?.textContent.includes('Đang kiểm tra'))clearInterval(authTimer);},180);
      setTimeout(()=>clearInterval(authTimer),10000);
    }
  }
  function renderCharts(){
    const metric=state.metric;
    const sorted=[...state.analytics].sort((a,b)=>(Number(b[metric])||0)-(Number(a[metric])||0)||a.id-b.id).slice(0,6);
    const peak=Math.max(1,...sorted.map(r=>Number(r[metric])||0));
    const max=peak<=4?4:Math.ceil(peak/4)*4;
    const chart=$('ydpChart');
    if(!chart)return;
    chart.setAttribute('aria-label',`Biểu đồ cột 6 món có ${metric==='views'?'lượt xem':metric==='favorites'?'lượt yêu thích':'lượt đánh giá'} cao nhất`);
    const ticks=[4,3,2,1,0].map(i=>`<span>${fmt(max*i/4)}</span>`).join('');
    chart.innerHTML=sorted.length?`<div class="ydp-yaxis">${ticks}</div><div class="ydp-plot"><div class="ydp-gridlines" aria-hidden="true"></div>
      <div class="ydp-bars-inner">${sorted.map((r,index)=>{
        const value=Number(r[metric])||0, pct=Math.max(0,Math.min(100,value/max*100));
        return `<div class="ydp-barcol" title="${esc(r.title)}: ${fmt(value)}">
          <div class="ydp-bartrack"><span class="ydp-barvalue" style="bottom:calc(${pct}% + 5px)">${fmt(value)}</span>
            <div class="ydp-barfill" style="height:${pct}%"></div></div>
          <div class="ydp-barlabel" title="${esc(r.title)}">${esc(r.title)}</div></div>`;
      }).join('')}</div></div>`:'<p class="ydp-notice">Chưa có công thức.</p>';
    $('ydpRanking').innerHTML=sorted.map((r,index)=>`<div class="ydp-rankeditem"><span class="ydp-rank">${index+1}</span><strong title="${esc(r.title)}">${esc(r.title)}</strong><span>${fmt(r[metric])}${metric==='reviews'?` lượt · ${Number(r.avg_rating||0).toLocaleString('vi-VN')}/5`:''}</span></div>`).join('')||'<p class="ydp-notice">Chưa có dữ liệu.</p>';
  }
  async function loadAnalytics(){
    try {const data=await api('/api/admin/yd-pro/analytics');state.analytics=data.recipes||[];renderCharts();$('ydpChartMsg').textContent='Chỉ tính những lượt xem, lượt yêu thích và đánh giá đã được hệ thống lưu.';}
    catch(e){$('ydpChartMsg').textContent=e.message;$('ydpChartMsg').classList.add('error');}
  }
  async function exportExcel(section,filename,weekOffset=0){
    const msg=$('ydpExportMsg');
    const button=section==='ingredients_weekly'?$('ydpExportWeekly'):section==='top'?$('ydpExportTop'):$('ydpExportRecipes');
    if(!button||!msg)return;
    button.disabled=true;msg.classList.remove('error');msg.textContent='Đang lấy dữ liệu thật từ MySQL và tạo Excel…';
    try{
      const params=new URLSearchParams({section});
      if(section==='ingredients_weekly')params.set('weekOffset',String(weekOffset));
      const res=await fetch('/api/admin/yd-pro/export?'+params,{headers:{Authorization:`Bearer ${token()}`}});
      if(!res.ok){const data=await res.json().catch(()=>({}));throw new Error(res.status===401?'Phiên đã hết hạn. Đăng nhập lại tài khoản Admin.':data.message||`HTTP ${res.status}`);}
      const blob=await res.blob();const href=URL.createObjectURL(blob);
      const a=document.createElement('a');a.href=href;
      a.download=`YummyDay_${filename}_${new Date().toISOString().slice(0,10)}.xlsx`;
      document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),60000);
      msg.textContent='Đã xuất báo cáo Excel.';
    }catch(err){msg.classList.add('error');msg.textContent=err.message;}
    finally{button.disabled=false;}
  }
  async function loadIngredients(){
    const rows=$('ydpGroupRows'),msg=$('ydpGroupMsg'),retry=$('ydpGroupRetry');
    if(!rows)return;
    msg.textContent='Đang tải dữ liệu nhóm nguyên liệu…';msg.classList.remove('error');
    retry.hidden=true;
    try{
      const data=await api('/api/admin/yd-pro/ingredients');state.ingredients=data.data||[];
      msg.textContent='';renderIngredients();renderGroupSummary();
    }catch(err){
      state.ingredients=[];
      rows.innerHTML=`<tr><td colspan="4" class="empty">Không tải được dữ liệu nhóm nguyên liệu. ${esc(err.message)}</td></tr>`;
      $('ydpGroupCount').textContent='';$('ydpGroupPrev').disabled=true;$('ydpGroupNext').disabled=true;
      $('ydpGroupSummary').innerHTML='<p class="ydp-notice">Chưa có dữ liệu nhóm để hiển thị.</p>';
      msg.classList.add('error');
      msg.textContent=err.message.includes('đăng nhập')||err.message.includes('401')?'Phiên đăng nhập không hợp lệ. Hãy đăng xuất rồi đăng nhập lại Admin.':err.message;
      retry.hidden=false;
    }
  }
  function normalize(v){return String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').toLowerCase();}
  function renderIngredients(){
    if(!$('ydpGroupRows'))return;
    const key=normalize(state.keyword.trim());
    const items=state.ingredients.filter(i=>(state.filter==='all'||effectiveGroup(i)===state.filter)&&(!key||normalize(i.name).includes(key)));
    const pages=Math.max(1,Math.ceil(items.length/state.perPage));state.page=Math.min(state.page,pages);
    const rows=items.slice((state.page-1)*state.perPage,state.page*state.perPage);
    $('ydpGroupRows').innerHTML=rows.map(i=>{
      const group=effectiveGroup(i);const lab=GROUPS.find(g=>g[0]===group);
      return `<tr data-ingredient-id="${Number(i.id)}"><td><strong>${esc(i.name)}</strong></td><td>${esc(lab?.[2]||'Chưa phân loại')} ${i.group_key?'<small style="color:#477d54">(đã lưu)</small>':''}</td><td><select class="ydp-groupselect" aria-label="Nhóm cho ${esc(i.name)}">${lab?'':'<option value="" disabled selected>Chọn nhóm phù hợp</option>'}${GROUPS.map(([id,icon,label])=>`<option value="${id}" ${group===id?'selected':''}>${icon} ${esc(label)}</option>`).join('')}</select></td><td><button type="button" class="ydp-save">Lưu nhóm</button></td></tr>`;
    }).join('')||'<tr><td colspan="4" class="empty">Không tìm thấy nguyên liệu.</td></tr>';
    $('ydpGroupCount').textContent=`${fmt(items.length)} nguyên liệu · Trang ${state.page}/${pages}`;
    $('ydpGroupPrev').disabled=state.page<=1;$('ydpGroupNext').disabled=state.page>=pages;
  }
  async function saveGroup(event){
    const btn=event.target.closest('.ydp-save');if(!btn)return;
    const row=btn.closest('[data-ingredient-id]'),id=Number(row.dataset.ingredientId),group=row.querySelector('select').value;
    btn.disabled=true;
    try {
      await api(`/api/admin/yd-pro/ingredients/${id}/group`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({group_key:group})});
      const item=state.ingredients.find(i=>Number(i.id)===id);if(item)item.group_key=group;
      $('ydpGroupMsg').textContent='Đã lưu nhóm nguyên liệu. Trang chủ sẽ nhận nhóm mới khi tải lại.';
      renderIngredients();renderGroupSummary();
    }catch(e){$('ydpGroupMsg').textContent=e.message;}finally{btn.disabled=false;}
  }
  function renderGroupSummary(){
    if(!$('ydpGroupSummary'))return;
    const counts=Object.create(null);state.ingredients.forEach(i=>{const g=effectiveGroup(i);counts[g]=(counts[g]||0)+1;});
    $('ydpGroupSummary').innerHTML=GROUPS.filter(g=>counts[g[0]]).map(([id,icon,label])=>`<button type="button" class="ydp-groupchip" data-group-pick="${id}"><span>${icon} ${esc(label)}</span><span>${fmt(counts[id])}</span></button>`).join('');
    $('ydpGroupSummary').querySelectorAll('[data-group-pick]').forEach(btn=>btn.addEventListener('click',()=>{
      document.querySelector('.navbtn[data-page="ingredients"]')?.click();
      state.filter=btn.dataset.groupPick;$('ydpGroupFilter').value=state.filter;state.page=1;renderIngredients();
    }));
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',build,{once:true});else build();
})();
