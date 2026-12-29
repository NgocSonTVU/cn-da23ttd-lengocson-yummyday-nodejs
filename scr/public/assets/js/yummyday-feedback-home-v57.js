/* YummyDay V57: approved, explicitly consented website feedback only. */
(()=>{'use strict';
 const cards=document.getElementById('ydSiteFeedbackCards');
 const more=document.getElementById('ydSiteFeedbackMore');
 const summary=document.getElementById('ydSiteRatingSummary');
 if(!cards||!more||!summary)return;
 const average=document.getElementById('ydSiteRatingAverage');
 const count=document.getElementById('ydSiteRatingCount');
 let offset=0,loading=false,total=0;
 const node=(tag,cls,value)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(value!==undefined)el.textContent=value;return el;};
 function renderCard(f){
  const card=node('article','ydw-card');
  const head=node('div','ydw-card-head');
  const name=String(f.full_name||'Thành viên YummyDay').trim();
  const avatar=node('span','ydw-avatar',Array.from(name)[0]?.toUpperCase()||'Y');avatar.setAttribute('aria-hidden','true');
  const details=node('div','ydw-card-info');details.append(node('strong','ydw-card-name',name));
  const date=new Date(f.created_at);if(!Number.isNaN(date.getTime()))details.append(node('time','ydw-card-date',date.toLocaleDateString('vi-VN')));
  head.append(avatar,details);card.append(head);
  const stars=Math.max(1,Math.min(5,Number(f.stars)||1));
  const starRow=node('div','ydw-card-stars','★'.repeat(stars)+'☆'.repeat(5-stars));starRow.setAttribute('aria-label',stars+' trên 5 sao');
  card.append(starRow,node('p','ydw-card-comment',String(f.comment||'')));
  return card;
 }
 async function load(){
  if(loading)return;loading=true;more.disabled=true;
  try{
   const response=await fetch('/api/contact/public/feedback?limit=4&offset='+offset,{cache:'no-store'});
   if(!response.ok)throw new Error('Không thể tải đánh giá lúc này.');
   const payload=await response.json(),rows=Array.isArray(payload.data)?payload.data:[];
   total=Number(payload.total)||0;
   if(offset===0){
    cards.replaceChildren();
    if(total>0){
     const avg=Number(payload.average)||0;
     average.textContent=avg.toLocaleString('vi-VN',{minimumFractionDigits:1,maximumFractionDigits:1});
     const stars=summary.querySelector('.ydw-rating-stars');if(stars){stars.style.setProperty('--rating-fill',(Math.max(0,Math.min(5,avg))/5*100)+'%');stars.setAttribute('aria-label',avg+' trên 5 sao');}
     count.textContent=total+' đánh giá';summary.hidden=false;
    }else{
     summary.hidden=true;
     cards.append(node('p','ydw-empty','Chưa có đánh giá công khai được duyệt. Hãy chia sẻ trải nghiệm của bạn tại trang Liên hệ!'));
    }
   }
   rows.forEach(item=>cards.append(renderCard(item)));
   offset+=rows.length;more.textContent='Xem thêm đánh giá →';more.hidden=offset>=total||rows.length===0;
  }catch(err){
   if(offset===0)cards.replaceChildren(node('p','ydw-empty','Chưa thể tải đánh giá. Vui lòng thử lại sau.'));
   more.textContent='Thử tải lại';more.hidden=false;
  }finally{loading=false;more.disabled=false;}
 }
 more.addEventListener('click',load);load();
})();
