(() => {
  // Positions are survey metres (x east, y south), the same plan the 3D campus is built on.
  const PLACES = [
    { id: 'westgate', name: '西大门', at: [48, 337], where: '国泰路，2025 年 10 月启用', desc: '两座白色方塔嵌着黑色竖向格栅，中间的白色横梁上是红色校名“安徽省太和中学”。' },
    { id: 'lake', name: '状元湖', at: [138, 338], where: '校园西部', desc: '太和老城护城河留下的一段。三孔白石桥横跨湖面，湖边有绿瓦六角亭和一条弧形的红柱长廊。' },
    { id: 'park', name: '喷泉', at: [201, 284], where: '状元湖东北边的公园里', desc: '圆形喷泉四周是树林和修剪整齐的绿篱，往北到综合楼，往南到集会广场。' },
    { id: 'zonghe', name: '综合楼', at: [195, 234], where: '公园北边', desc: '灰色大楼，顶层朝南是一整条蓝色玻璃，右上角竖排着金色楼名。' },
    { id: 'dome', name: '科技楼', at: [249, 295], where: '喷泉东边', desc: '五层楼，屋顶东南角有一座银色的天文观测圆顶。东面正对教学楼的院子。' },
    { id: 'teaching', name: '教学楼', at: [307, 298], where: '校园东部', desc: '主楼中间开着一个大门洞，两侧是玻璃幕墙，右边竖排金色“教学楼”三个字。院子中央立着托金球的不锈钢雕塑。' },
    { id: 'plaza', name: '集会广场', at: [283, 338], where: '教学楼南边', desc: '升旗和年级集会的地方，南边就是新教学楼。' },
    { id: 'newblock', name: '新教学楼', at: [292, 391], where: '原来的老操场位置', desc: '五层，围成“回”字形。灰色仿石外墙，有宽壁柱和阳台栏杆。' },
    { id: 'oldhall', name: '花戏楼', at: [299, 239], where: '校园北路，县级文物保护单位', desc: '清道光十六年（1836）旅居太和的山西商人所建，原是山西会馆。橙色琉璃瓦，青砖墙，圆窗，红门。' },
    { id: 'eastgate', name: '东大门', at: [386, 239], where: '观音堂街', desc: '传统牌楼样式：朱红柱，两重橙色琉璃瓦檐，中间挂着蓝底金字的校名匾额。' },
    { id: 'track', name: '新运动场', at: [345, 81], where: '校园北面，2025 年暑期建设', desc: '位置和轮廓按卫星图整理。那时跑道还没铺好，所以图中跑道、草坪和看台的样子是推测的。' },
  ];
  photo3d(document.querySelector('.hero'), 'teaching', document.querySelector('.hero-photo'));
  const kinds = window.PICTURES || {}, label = id => (kinds[id] === 'ai' ? 'AI 效果图' : '3D 示意图');
  document.querySelectorAll('[data-kind]').forEach(e => (e.textContent = label(e.dataset.kind)));

  const R = (x, y, w, h, p = '') => `<rect class="bld" data-p="${p}" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
  const lake = [[119,290],[127.8,285.2],[137.9,287.2],[145.6,293.6],[151.1,302],[156.6,310.6],[156.7,320.8],[160,330.5],[162,340.5],[158.6,350.2],[151.7,357.7],[142.2,361.4],[131.9,361.9],[122,359.4],[115.9,351.3],[115.5,341.1],[116,330.8],[115,320.5],[117.1,310.4],[117.5,300.1]];
  const smooth = pts => { const n = pts.length, m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; let d = 'M' + m(pts[n - 1], pts[0]); pts.forEach((q, i) => (d += `Q${q} ${m(q, pts[(i + 1) % n])}`)); return d + 'Z'; };
  const map = document.getElementById('map');
  map.innerHTML = `<div class="map-in"><svg viewBox="22 12 392 432" aria-hidden="true">
    <rect x="8" y="230" width="18" height="214" fill="#d3dbe1"/><rect x="400" y="230" width="13" height="214" fill="#d3dbe1"/>
    <path d="M36 262H55L82 268H114V253H151L152 236H221V262H264L268 247 399 243V324L392 332 340 332 308 347 359 354 352 436 341 437 210 426 39 405 34 396Z" fill="#fff"/>
    <path d="M95 296 108 278.5 200 275 201 288 191 306 203 322 201 338H169L160 363 140 366.5 112 365.5 96 357 94 316Z" fill="#cfe0d2"/>
    <g data-p="lake"><path d="${smooth(lake)}" fill="#7fa79d"/><path d="M111.5 322 160 317" stroke="#fff" stroke-width="4"/><circle cx="130.5" cy="299" r="3.6" fill="#2f6f60"/>
    <path d="M160.5 325 165 341 157 357.5 138.5 364.2" fill="none" stroke="#2f6f60" stroke-width="3.4" stroke-linejoin="round"/></g>
    <circle cx="206" cy="303" r="9.5" fill="#9cc0d8" stroke="#fff" stroke-width="2"/>
    <g transform="rotate(4.6 345.5 81)"><rect x="306" y="16" width="79" height="130" rx="39" fill="#cf8a66"/><rect x="317" y="27" width="57" height="108" rx="28" fill="#a9cba6"/></g>
    ${R(55, 266, 27, 50)}${R(47, 372, 69, 14)}${R(50, 392, 62, 8)}${R(116, 257, 34, 10)}${R(154, 243, 18, 15, 'zonghe')}${R(172, 241, 46, 19, 'zonghe')}
    <path class="bld" data-p="dome" fill-rule="evenodd" d="M223 270H266V325H223ZM237 287H250V315H237Z"/><circle cx="255" cy="311" r="5" fill="#f4f7f9"/>
    <path class="bld" data-p="teaching" d="M263 267H340V322H328V287H263ZM274 312H328V324.5H274Z"/>
    ${R(341, 267, 55, 15)}${R(341, 309, 37, 13)}${R(376, 285, 21, 20)}${R(378, 306, 18, 15)}${R(131, 379, 18, 13)}${R(120, 377, 11, 29)}${R(149, 375, 54, 16)}${R(166, 414, 40, 10)}
    <path class="bld" data-p="newblock" transform="rotate(6.4 292 391)" fill-rule="evenodd" d="M233 362H351V420H233ZM249 377H335V405H249Z"/>
    ${R(278, 247, 42, 10, 'oldhall')}${R(385, 248, 7, 16, 'eastgate')}${R(28, 329, 8, 6, 'westgate')}${R(28, 341, 8, 6, 'westgate')}<circle cx="293" cy="297.5" r="2.4" fill="#d9a53a"/>
    <text class="street" transform="translate(23 400) rotate(-90)" text-anchor="middle">国泰路</text><text class="street" transform="translate(410 385) rotate(-90)" text-anchor="middle">观音堂街</text>
    <g transform="translate(52 206)" fill="#6b7786"><path d="M0-16 6 4 0 0-6 4Z"/><text class="street" y="17" text-anchor="middle">北</text></g>
  </svg></div>`;

  const inner = map.firstElementChild, stage = document.getElementById('stage'), $ = id => document.getElementById(id);
  const pins = PLACES.map((p, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'pin'; b.textContent = p.name;
    b.style.left = ((p.at[0] - 22) / 392) * 100 + '%'; b.style.top = ((p.at[1] - 12) / 432) * 100 + '%';
    b.onclick = () => { show(i); if (matchMedia('(max-width: 860px)').matches) stage.scrollIntoView({ block: 'start' }); };
    inner.append(b); return b;
  });
  map.querySelectorAll('[data-p]:not([data-p=""])').forEach(e => (e.onclick = () => pins[PLACES.findIndex(p => p.id === e.dataset.p)].click()));
  let cur = -1, pic = null, relief = null, down = null;
  let toured = false; // the next picture is fetched ahead only once someone is actually touring
  function show(i) {
    if (cur >= 0) toured = true;
    i = (i + PLACES.length) % PLACES.length; if (i === cur) return; cur = i; const p = PLACES[i];
    $('p-name').textContent = p.name; $('enter3d').href = '3d/index.html#' + p.id; $('p-where').textContent = p.where; $('p-desc').textContent = p.desc; $('stage-kind').textContent = label(p.id);
    pins.forEach((b, k) => b.setAttribute('aria-current', k === i));
    map.querySelectorAll('.bld').forEach(e => e.classList.toggle('on', e.dataset.p === p.id));
    const im = new Image(), old = pic; im.alt = p.name; im.className = 'in'; if (p.id === 'teaching') im.style.transform = 'scale(1.0638)'; pic = im;
    im.onerror = () => { if (pic === im) im.classList.remove('in'); else im.remove(); };
    im.onload = () => { if (pic !== im) return im.remove(); im.getBoundingClientRect(); im.classList.remove('in'); setTimeout(() => { if (pic === im && p.id === 'teaching' && !relief) relief = photo3d(stage, 'teaching'); stage.querySelectorAll('img').forEach(e => e !== pic && e.remove()); }, 600); if (toured) new Image().src = `images/${PLACES[(i + 1) % PLACES.length].id}.jpg`; };
    relief?.stop(); relief = null; stage.querySelectorAll('.photo3d').forEach(e => e.remove());
    im.src = `images/${p.id}.jpg`; stage.prepend(im); if (old) stage.prepend(old);
  }
  $('prev').onclick = () => show(cur - 1); $('next').onclick = () => show(cur + 1);
  $('tour').addEventListener('keydown', e => { if (e.key === 'ArrowRight') show(cur + 1); if (e.key === 'ArrowLeft') show(cur - 1); });
  // a sideways swipe on the picture moves along the tour; up and down still scrolls the page
  stage.addEventListener('touchstart', e => { const t = e.touches[0]; down = e.touches.length === 1 ? [t.clientX, t.clientY] : null; }, { passive: true });
  stage.addEventListener('touchend', e => { if (!down) return; const t = e.changedTouches[0], x = t.clientX - down[0], y = t.clientY - down[1]; down = null; if (Math.abs(x) > 45 && Math.abs(x) > Math.abs(y) * 1.6) show(cur + (x < 0 ? 1 : -1)); });
  show(0); // the first screen already shows the teaching block
})();
