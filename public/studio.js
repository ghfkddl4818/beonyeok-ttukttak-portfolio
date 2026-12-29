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
 // Keep process films outside the catalogue so a demonstration never counts as a client work.
 const studies = {
   shorts: ['쇼츠', '한 문장, 세 가지 스타일', '자막 디자인 · 리액션 컷 · 키네틱 타이포그래피',
     [[0,'기본 자막'],[4.2,'표정과 숫자 강조'],[8.4,'움직이는 글자']], ['renfest']],
   commercial: ['광고', '제품에 시선을 모으는 모션', '키네틱 타이포그래피 · 로고 모션 · 앱 UI',
     [[0,'라테 아트 원본'],[2,'타이포그래피'],[4.5,'로고 모션'],[9,'앱 화면과 전환']], ['moru','timo']],
   gaming: ['게임', '두 사람의 반응을 한 화면에', '하이라이트 선별 · 세로 화면 재구성 · 영문 자막',
     [[0,'가로 원본'],[4,'같은 장면을 세로로'],[8,'게임과 리액션 연결']], ['game','low']],
   documentary: ['다큐·정보', '해설에 맞춰 움직이는 지도', '해설 편집 · 위치 도해 · 경로 애니메이션',
     [[0,'시점과 장소'],[3.67,'지명과 사건'],[9.88,'이동 경로']], ['noris']],
   animation: ['애니메이션', '1.36초가 바꾼 대화의 리듬', '대사 편집 · 반응 컷 · 음성 타이밍',
     [[0,'질문과 대답'],[4,'쉼을 줄인 비교본'],[8,'침묵을 살린 완성본']], ['school']],
   film: ['여행', '세로 화면으로 따라가는 물길', '풍경 컷 구성 · 리프레이밍 · 자막 배치',
     [[0,'가로 풍경'],[5,'세로 구도 선택'],[10,'세로 편집본']], ['ice']]
 };
 const fullFilm = document.createElement('a');
 fullFilm.href = 'https://youtu.be/pTV-TeVUqjA';
 fullFilm.target = '_blank';
 fullFilm.rel = 'noopener noreferrer';
 fullFilm.textContent = 'YouTube에서 본편 보기 · 9분 08초 ↗';
 fullFilm.hidden = true;
 one('#credit').before(fullFilm);
 const filmCredits = {
   b17:'노리쇠 · 멤피스 벨 도입부 36초. 기록 영상과 인물 사진의 출처는 본편 설명란에 있습니다.',
   slice:'가상 매장 광고 · <a href="https://www.pexels.com/video/7172270/" target="_blank" rel="noopener noreferrer">피자 원본 영상</a>에 손동작 추적과 포장 모션을 더했습니다.',
   renfest: `<a href="https://cinestudy.org/2026/02/20/edit-this-podcast-documentary/" target="_blank" rel="noopener noreferrer">Cinestudy · EDIT THIS – Podcast/Documentary</a><br>Directed by Greg Sabo<br>Produced by Greg Sabo and Peter John Ross<br>A-Camera/Cinematography by Greg Sabo<br>B-Camera Operator – Peter John Ross<br>Hosted by Peter John Ross and Greg Sabo<br>Edited by DETAILER<br>© Copyright Sonnyboo™ All Rights Reserved ®<br>#CINESTUDY #SONNYBOO #SABOROSS`,
   school:'자체 제작 연습작 · AI 생성 이미지와 합성 음성 활용',
   moru:'가상 브랜드 광고 · Pexels 영상 소재, 자체 제작 타이포그래피와 로고 모션',
   timo:'가상 앱 소개 · 인터페이스와 모션 자체 제작',
   ice:'Pexels 영상 소재 · DETAILER 편집',
   noris:'노리쇠 갈리폴리 본편 중 일부를 발췌했습니다.'
 };
 const credit = one('#credit');
 const gameCredit = credit.innerHTML.split('</summary>').at(-1);
 filmCredits.game = filmCredits.low = gameCredit;
 filmCredits.push = '<a href="https://commons.wikimedia.org/wiki/File:Fantastic_Contraption_-_Greg%27s_Monorail_Hugger.webm" target="_blank" rel="noopener noreferrer">Fantastic Contraption – Greg’s Monorail Hugger</a> · Sarah Northway, 2016. DETAILER 가로 재편집, 한글 자막, 화면 확대와 음향 편집. 원본과 편집본 모두 <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 3.0</a> 적용. 효과음 Kenney Interface Sounds (CC0).';
 filmCredits.bind = '가상 브랜드 광고 연습작 · Pexels 촬영 소재 <a href="https://www.pexels.com/video/5752372/" target="_blank" rel="noopener noreferrer">준비</a> · <a href="https://www.pexels.com/video/5752378/" target="_blank" rel="noopener noreferrer">핸드랩</a> · <a href="https://www.pexels.com/video/5752365/" target="_blank" rel="noopener noreferrer">훈련</a>. DETAILER 편집 및 로고 디자인. 출연자의 실제 제품 추천과 무관합니다.';
 filmCredits.arch = filmCredits.bell = filmCredits.renfest;
 const companion = document.createElement('button');
 companion.type = 'button';
 companion.className = 'companion';
 companion.hidden = true;
 credit.before(companion);
 companion.onclick = () => {
   const next = viewer.dataset.key === 'bell' ? 'arch' : 'bell';
   if (location.hash.startsWith('#play-')) history.replaceState(null, '', '#play-'+next);
   openPlayer(next,true);
   viewer.scrollTop = 0;
   companion.focus({preventScroll:true});
 };
 const studyCredits = {
   gaming:gameCredit+'<br>원본과 세로 편집본을 비교한 이 시연에도 CC BY-SA 3.0을 적용합니다.',
   shorts:filmCredits.renfest, animation:filmCredits.school+' · 대사 간격을 바꾼 장면은 비교용입니다.',
   documentary:'노리쇠 본편 해설에 맞춰 새로 그린 위치 개념도입니다. 실제 지형과 거리는 단순화했습니다.',
   commercial:'MORU · timo 자체 제작 예시 / <a href="https://www.pexels.com/video/13736548/" target="_blank" rel="noopener">라테 아트 원본</a>',
   film:'ICELAND · Pexels 영상 소재 / <a href="https://www.pexels.com/video/16107787/" target="_blank" rel="noopener">강</a> · <a href="https://www.pexels.com/video/6971779/" target="_blank" rel="noopener">폭포</a>'
 };
 const panel = document.createElement('details');
 panel.className='cf-process';
 panel.innerHTML=`<summary><svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.7"><path d="M12 2 2 7l10 5 10-5zM2 12l10 5 10-5M2 17l10 5 10-5"/></svg><span></span><small></small><i aria-hidden="true"></i></summary>
   <div class="process-body"><div class="chooser" role="group" aria-label="작업 과정 분야"></div><div class="lesson"></div></div>`;
 one('.tools').after(panel);
 const chooser=panel.querySelector('.chooser'),lesson=panel.querySelector('.lesson');
 let currentGroup='video', selectedStudy='shorts';
 function stopStudy(release=false) {
   const v=lesson.querySelector('video');
   if (!v) return;
   v.pause();
   if (release) { v.onerror=null; v.removeAttribute('src'); v.load(); lesson.replaceChildren(); }
 }
 function setPanel(group) {
   stopStudy(true);
   panel.open=false;
   currentGroup=group;
   chooser.hidden=group!=='video';
   const study=studies[group];
   panel.querySelector('summary span').textContent=study?study[0]+' 편집 과정 보기':'분야별 작업 과정 보기';
   panel.querySelector('summary small').textContent=study?study[2]:'6개 분야';
 }
 function showStudy(key) {
   stopStudy(true);
   selectedStudy=key;
   for (const button of chooser.children) button.setAttribute('aria-pressed',String(button.dataset.study===key));
   const [name,title,skills,steps,works]=studies[key];
   lesson.innerHTML=`<div class="demo-screen"><video playsinline preload="none" aria-label="${name} 편집 과정" poster="media/process-${key}.webp" src="media/process-${key}.mp4"></video><button class="start-demo" type="button" aria-label="${name} 편집 과정 재생"><span aria-hidden="true">▶</span></button></div>
     <div class="lesson-copy"><h3>${title}</h3><p>${skills}</p>
     <div class="chapters" role="group" aria-label="장면별 재생"></div>
     <div class="results"></div><details class="source-note"><summary>제작 정보 및 출처</summary>${studyCredits[key]}</details>
     <span role="status"></span></div>`;
   const v=lesson.querySelector('video'), chapters=lesson.querySelector('.chapters');
   const problem=lesson.querySelector('[role=status]');
   const start=lesson.querySelector('.start-demo');
   function playDemo() {
     start.hidden=true;
     v.controls=true;
     v.play().catch(err=>{if(err.name!=='AbortError') problem.textContent='영상의 재생 버튼을 눌러 주세요.';});
   }
   start.onclick=playDemo;
   v.onerror=()=>{problem.textContent='시연을 불러올 수 없습니다. 완성작을 열어 보세요.';};
   steps.forEach(([at,label])=>{
     const button=document.createElement('button');
     button.type='button';
     button.innerHTML='<span>00:'+String(Math.floor(at)).padStart(2,'0')+'</span>'+label;
     button.onclick=()=>{
       if(v.readyState===0) v.addEventListener('loadedmetadata',()=>{v.currentTime=at;},{once:true});
       else v.currentTime=at;
       playDemo();
     };
     chapters.append(button);
   });
   function updateStep() {
     const index=steps.findLastIndex(([at])=>at<=v.currentTime+.01);
     Array.from(chapters.children).forEach((b,i)=>b.classList.toggle('now',index===i));
   }
   v.ontimeupdate=updateStep;updateStep();
   for (const id of works) {
     const button=document.createElement('button');
     button.type='button';
     button.textContent=(works.length>1?data.get(id)[1]:data.get(id)[4]?'발췌본 보기':'완성작 보기')+'  ▶';
     button.setAttribute('aria-label', data.get(id)[1]+(data.get(id)[4]?' 발췌본':' 완성작')+' 보기');
     button.onclick=()=>openPlayer(id,true);
     lesson.querySelector('.results').append(button);
   }
 }
 for (const [key,[label]] of Object.entries(studies)) {
   const b=document.createElement('button');
   b.dataset.study=key;
   b.type='button';b.textContent=label;
   b.onclick=()=>showStudy(key);
   chooser.append(b);
 }
 panel.ontoggle=()=>{
   if(panel.open) {
     showStudy(currentGroup==='video'?selectedStudy:currentGroup);
     if(panel.getBoundingClientRect().bottom>innerHeight) panel.scrollIntoView({block:'start'});
   }
   else stopStudy(true);
 };

 function filter(key) {
   setPanel(key);
   let count = 0;
   groups.forEach(a => {
     if (a.dataset.group === key) a.setAttribute('aria-current','true');
     else a.removeAttribute('aria-current');
   });
   projects.forEach(el => {
     el.hidden = el.dataset.key === 'arch' ? key !== 'shorts' : key !== 'video' && !el.dataset.tags.split(' ').includes(key);
     if (!el.hidden) count++;
   });
   one('#video-title small').textContent = count;
 }
 function openPlayer(key,play) {
   const [,title,tags,,excerpt] = data.get(key);
   one('#playing').textContent = title;
   one('#viewer .excerpt').hidden = !excerpt;
   one('#credit').open = false;
   stopStudy();
   fullFilm.hidden = key !== 'b17';
   companion.hidden = key !== 'bell' && key !== 'arch';
   companion.textContent = key === 'bell' ? '같은 인터뷰의 쇼츠 보기 · 18초 →' : '인터뷰 본편 보기 · 45초 →';
   credit.hidden = !filmCredits[key];
   credit.innerHTML = '<summary>출처 및 라이선스</summary>'+(filmCredits[key] || '');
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
   if(viewer.open) return;
   player.pause();player.removeAttribute('src');player.load();
   if(location.hash==='#play-'+viewer.dataset.key) history.replaceState(null,'',location.pathname+location.search+'#video');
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
