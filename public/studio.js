(() => {
 const one = (q) => document.querySelector(q);
 const all = (q) => [...document.querySelectorAll(q)];
 const contact = one('#contact'), viewer = one('#viewer');
 const offer = one('[data-offer]'), videoOffer = offer.textContent;
 const nav = (detail) => {
   document.body.classList.toggle('detail-mode', detail);
   document.body.classList.toggle('movie', !detail);
   offer.textContent = detail ? '상품 링크와 원하시는 언어를 보내주세요. 페이지 길이를 확인하고 비용과 일정을 안내드립니다.' : videoOffer;
   all('[data-nav]').forEach(a => {
     if (a.dataset.nav === (detail ? 'detail' : 'video')) a.setAttribute('aria-current','page');
     else a.removeAttribute('aria-current');
   });
 };
 all('[data-contact]').forEach(b => b.onclick = () => contact.showModal());
 all('dialog').forEach(dialog => {
   dialog.querySelector('.exit').onclick = () => dialog.close();
   dialog.addEventListener('click',e => {
     if (e.target !== dialog) return;
     const b = dialog.getBoundingClientRect();
     if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) dialog.close();
   });
 });
 one('.to-top').onclick = () => { window.scrollTo(0,0); one('.mast a').focus(); };
 if (!viewer) { nav(true); return; }
 const data = new Map(JSON.parse(one('#catalog').textContent).map(row => [row[0],row]));
 data.set('reel',['reel','Showreel','','00:30',false]);
 const features = [
   ['reel','banner','2026 Video Portfolio','Showreel'],
   ['ice','peak','Travel Film','Iceland'],
   ['moru','beans','Brand Film','MORU']
 ];
 const groups = all('[data-group]'), projects = all('.project');
 const player = viewer.querySelector('video');
 let slide = 0;
 function setFeature(i) {
   slide = (i+features.length)%features.length;
   const [key,poster,label,heading] = features[slide];
   const hero = one('.backdrop');
   hero.src = 'media/'+poster+'.webp';
   one('.feature').dataset.id = key;
   one('#kicker').textContent = label;
   one('#headline').textContent = heading;
   one('.watch').dataset.open = key;
   one('.watch span').textContent = key === 'reel' ? '쇼릴 재생' : '영상 재생';
   one('.length').textContent = data.get(key)[3];
   one('.current').textContent = String(slide+1).padStart(2,'0');
   one('.track i').style.transform = 'translateX('+slide*100+'%)';
 }
 setFeature(0);
 one('.prev').onclick = () => setFeature(slide-1);
 one('.next').onclick = () => setFeature(slide+1);
 let x,y;
 const feature = one('.feature');
 feature.ontouchstart = e => { x=e.touches[0].clientX; y=e.touches[0].clientY; };
 feature.ontouchend = e => {
   const dx=e.changedTouches[0].clientX-x, dy=e.changedTouches[0].clientY-y;
   if(Math.abs(dx)>60 && Math.abs(dx)>2*Math.abs(dy))setFeature(slide+(dx<0?1:-1));
 };
 function filter(key) {
   let count = 0;
   groups.forEach(a => {
     if (a.dataset.group === key) a.setAttribute('aria-current','true');
     else a.removeAttribute('aria-current');
   });
   projects.forEach(el => {
     el.hidden = key !== 'video' && !el.dataset.tags.split(' ').includes(key);
     if (!el.hidden) count++;
   });
   one('#video-title small').textContent = count;
 }
 function openPlayer(key,play) {
   const [,title,tags,,excerpt] = data.get(key);
   one('#playing').textContent = title;
   one('#viewer .excerpt').hidden = !excerpt;
   one('#credit').open = false;
   one('#credit').hidden = !tags.includes('gaming');
   one('#problem').textContent = '';
   one('#share span').textContent = '링크 복사';
   one('#share').classList.remove('copied');
   viewer.classList.toggle('portrait',tags.includes('shorts'));
   viewer.dataset.key = key;
   player.poster = 'media/'+(key==='reel'?'banner':key)+(tags.includes('shorts')?'-tall':'')+'.webp';
   player.src = 'media/'+key+'.mp4';
   if(!viewer.open)viewer.showModal();
   if(play) player.play().catch(err => {if(err.name!=='AbortError' && viewer.open)one('#problem').textContent='영상의 재생 버튼을 눌러 주세요.'});
 }
 player.onerror = () => {if (player.hasAttribute('src')) one('#problem').textContent='영상을 불러오지 못했습니다. 연결 상태를 확인하고 다시 열어주세요.';};
 viewer.addEventListener('close',()=>{
   player.pause();player.removeAttribute('src');player.load();
   if(location.hash.startsWith('#play-')) history.replaceState(null,'',location.pathname+location.search+'#video');
 });
 one('#share').onclick = async () => {
   const link = new URL(location.href);
   link.search = '';
   link.hash = 'play-'+viewer.dataset.key;
   try {await navigator.clipboard.writeText(link.href);
     one('#share span').textContent = location.protocol==='file:'?'내 PC 링크 복사됨':'복사 완료';
     one('#share').classList.add('copied');}
   catch {window.prompt('현재 미리보기 링크',link.href);}
 };
 all('[data-open]').forEach(el => el.onclick = () => openPlayer(el.dataset.open,true));
 function route() {
   const hash = location.hash.slice(1);
   if (hash === 'main-content') return;
   if (viewer.open) viewer.close();
   if (contact.open) contact.close();
   const detail = hash==='detail';
   nav(detail);
   one('#cinema').hidden = detail;
   one('#details-pane').hidden = !detail;
   const group=groups.some(a=>a.dataset.group===hash)?hash:'video';
   filter(group);
   if(hash.startsWith('play-') && data.has(hash.slice(5)))openPlayer(hash.slice(5),false);
   else if(group!=='video') one('.collection').scrollIntoView({block:'start'});
   else window.scrollTo(0,0);
 }
 window.addEventListener('hashchange',route);
 groups.forEach(a=>a.addEventListener('click',e=>{
   e.preventDefault();
   if (a.hash!==location.hash) history.pushState(null,'',a.hash);
   filter(a.dataset.group);
   const top=one('.collection').getBoundingClientRect().top;
   if(top<0 || top>innerHeight*.54) one('.collection').scrollIntoView({block:'start'});
 }));
 all('[data-nav]').forEach(a=>a.addEventListener('click',()=>{if(a.hash===location.hash)route();}));
 route();
})();
