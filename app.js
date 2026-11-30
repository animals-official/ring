import { loadPhoto } from './image.js';
import { drawGifThumbnail, prepareRing } from './ring.js';

const SIZE = 1500;
const MOVE_STEP = 5;
const FILE_NAME = 'animals-icon.png';
const get = (id) => document.getElementById(id);
const canvas = get('preview');
const zoom = get('zoom');
const rotation = get('rotation');
const save = get('save');
const share = get('share');
const openImage = get('open-image');
const previewPicker = get('placeholder');
const photoInput = get('photo');
const removePhoto = get('remove-photo');
const moveButtons = [...document.querySelectorAll('.move button')];
const defaults = { x: 0, y: 0, zoom: 1, angle: 0 };
const position = { ...defaults };
const pointers = new Map();
const exportCanvas = document.createElement('canvas');
exportCanvas.width = SIZE;
exportCanvas.height = SIZE;

let photo;
const stickers = [];
let activeSticker = null;
let circlePreview = false;
let ring;
let selectedButton;
let ringPending = false;
let ringVersion = 0;
let exportVersion = 0;
let exportTimer;
let exportFile;
const appleTouch = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let canShareFile = false;

function composite(target) {
  const ctx = target.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, target.width, target.height);
  ctx.scale(target.width / SIZE, target.height / SIZE);
  if (photo) {
    ctx.save();

    ctx.beginPath();
    ctx.arc(SIZE / 2, SIZE / 2, SIZE / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(SIZE / 2 + position.x, SIZE / 2 + position.y);
    ctx.rotate(position.angle * Math.PI / 180);
    const scale = SIZE / Math.min(photo.width, photo.height) * position.zoom;
    const width = photo.width * scale;
    const height = photo.height * scale;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(photo, -width / 2, -height / 2, width, height);
    ctx.restore();
  }
  if (ring) {
    const width = ring.naturalWidth || ring.width;
    const height = ring.naturalHeight || ring.height;
    const scale = SIZE / Math.max(width, height);
    ctx.drawImage(ring, (SIZE - width * scale) / 2, (SIZE - height * scale) / 2, width * scale, height * scale);
  }
  for (const s of stickers) {
    ctx.save();
    ctx.translate(SIZE/2+s.x,SIZE/2+s.y);
    ctx.rotate(s.angle*Math.PI/180);
    ctx.scale(s.flip?-1:1,1);
    const scale=SIZE*.3*s.zoom/Math.max(s.image.naturalWidth,s.image.naturalHeight);
    const w=s.image.naturalWidth*scale,h=s.image.naturalHeight*scale;
    ctx.drawImage(s.image,-w/2,-h/2,w,h);
    ctx.restore();
  }
}

function update() {
  composite(canvas);
  canvas.parentElement.classList.toggle('circle-preview', circlePreview);
  const editing = activeSticker || position;
  get('adjust-title').textContent = activeSticker ? 'ミニキャラを調整' : '写真を調整';
  get('sticker-tools').hidden = !activeSticker;
  previewPicker.hidden = Boolean(photo);
  removePhoto.disabled = !photo || photoInput.disabled;
  canvas.classList.toggle('editable', Boolean(photo || activeSticker));
  for (const control of [zoom, rotation, get('reset'), ...moveButtons]) control.disabled = !photo && !activeSticker;
  zoom.value = Math.round(editing.zoom * 100);
  rotation.value = editing.angle;
  get('zoom-value').value = zoom.value + '%';
  get('rotation-value').value = rotation.value + '°';

  clearTimeout(exportTimer);
  const version = ++exportVersion;
  exportFile = undefined;
  canShareFile = false;
  openImage.hidden = true;
  save.disabled = share.disabled = true;
  get('export-status').textContent = '';
  if (!photo || ringPending) return;

  exportTimer = setTimeout(() => {
    composite(exportCanvas);
    exportCanvas.toBlob((blob) => {
      if (version !== exportVersion) return;
      if (!blob) {
        get('export-status').textContent = 'PNGを生成できませんでした。写真を選び直してください。';
        return;
      }
      exportFile = new File([blob], FILE_NAME, { type: 'image/png' });
      save.disabled = false;
      canShareFile = typeof navigator.share === 'function' &&
        navigator.canShare?.({ files: [exportFile] }) === true;
      share.hidden = appleTouch || !canShareFile;
      share.disabled = share.hidden;
    }, 'image/png');
  }, 100);
}

function openPhotoPicker() {
  if (photo || photoInput.disabled) return;
  // Keep both native calls in the original click handler for Safari's user activation.
  if (typeof photoInput.showPicker === 'function') {
    try {
      photoInput.showPicker();
      return;
    } catch {
      // Older or embedded browsers can still handle the native input click.
    }
  }
  photoInput.click();
}

removePhoto.addEventListener('click', () => {
  if (!photo || photoInput.disabled) return;
  photo.width = photo.height = 1;
  photo = undefined;
  photoInput.value = '';
  for (const id of pointers.keys()) {
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }
  pointers.clear();
  Object.assign(position, defaults);
  get('photo-status').textContent = '画像はこの端末のブラウザ内で処理されます。';
  share.hidden = true;
  update();
});
previewPicker.addEventListener('click', openPhotoPicker);
photoInput.addEventListener('change', async () => {
  const file = photoInput.files[0];
  photoInput.value = '';
  if (!file) return;
  photoInput.disabled = previewPicker.disabled = removePhoto.disabled = true;
  const status = get('photo-status');
  status.textContent = '画像を読み込み中…';
  try {
    const next = await loadPhoto(file);
    if (photo) photo.width = photo.height = 1;
    photo = next;
    pointers.clear();
    Object.assign(position, defaults);
    status.textContent = file.name;
    update();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    photoInput.disabled = previewPicker.disabled = false;
    removePhoto.disabled = !photo;
  }
});

function constrainZoom(value) {
  return Math.min(4, Math.max(.5, value));
}

zoom.addEventListener('input', () => {
  (activeSticker || position).zoom = Number(zoom.value) / 100;
  update();
});
rotation.addEventListener('input', () => {
  (activeSticker || position).angle = Number(rotation.value);
  update();
});
get('reset').addEventListener('click', () => {
  Object.assign(activeSticker || position, defaults);
  if(activeSticker) activeSticker.flip=false;
  update();
});
for (const button of moveButtons) {
  button.addEventListener('click', () => {
    (activeSticker || position).x += MOVE_STEP * Number(button.dataset.x || 0);
    (activeSticker || position).y += MOVE_STEP * Number(button.dataset.y || 0);
    update();
  });
}

function photoPosition(){return position;}
function point(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * SIZE / rect.width - SIZE / 2,
    y: (event.clientY - rect.top) * SIZE / rect.height - SIZE / 2,
  };
}
function gesture() {
  const [first, second] = pointers.values();
  if (!second) return { ...first, distance: 0 };
  return {
    x: (first.x + second.x) / 2,
    y: (first.y + second.y) / 2,
    distance: Math.hypot(second.x - first.x, second.y - first.y),
  };
}
canvas.addEventListener('pointerdown', (event) => {
  if ((!photo && !activeSticker) || event.button !== 0 || pointers.size >= 2) return;
  pointers.set(event.pointerId, point(event));
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', (event) => {
  if (!pointers.has(event.pointerId)) return;
  const before = gesture();
  pointers.set(event.pointerId, point(event));
  const after = gesture();
  const position = activeSticker || photoPosition();
  const nextZoom = before.distance ? constrainZoom(position.zoom * after.distance / before.distance) : position.zoom;
  const ratio = nextZoom / position.zoom;
  position.x = after.x + (position.x - before.x) * ratio;
  position.y = after.y + (position.y - before.y) * ratio;
  position.zoom = nextZoom;
  update();
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(type, (event) => pointers.delete(event.pointerId));
}

async function chooseRing(button, image, url) {
  const version = ++ringVersion;
  const status = get('ring-status');
  ringPending = true;
  status.textContent = 'リングを読み込み中…';
  update();
  try {
    const overlay = await prepareRing(image, url, SIZE);
    if (version !== ringVersion) return;
    ring = overlay;
    selectedButton?.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-pressed', 'true');
    selectedButton = button;
    status.textContent = '';
  } catch {
    if (version === ringVersion) status.textContent = 'このリングを読み込めませんでした。';
  } finally {
    if (version === ringVersion) {
      ringPending = false;
      update();
    }
  }
}

async function loadRings() {
  const status = get('ring-status');
  try {
    const response = await fetch('./rings.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error('Manifest unavailable');
    const entries = await response.json();
    if (!Array.isArray(entries)) throw new Error('Invalid manifest');
    if (!entries.length) {
      status.textContent = 'リングはまだ登録されていません。公開までお待ちください。';
      return;
    }
    const buttons = entries.map(({ name, file }, index) => {
      const button = document.createElement('button');
      button.className = 'ring';
      button.type = 'button';
      button.setAttribute('aria-pressed', 'false');
      const url = './rings/' + encodeURIComponent(file);
      const isGif = /\.gif$/i.test(file);
      const image = isGif ? document.createElement('canvas') : new Image();
      if (isGif) {
        image.width = image.height = 128;
        image.setAttribute('aria-hidden', 'true');
        drawGifThumbnail(image, url).catch(() => {});
      } else {
        image.alt = '';
        if (index > 0) image.loading = 'lazy';
        image.src = url;
      }
      const label = document.createElement('span');
      label.textContent = name;
      button.append(image, label);
      button.addEventListener('click', () => {
        openPhotoPicker();
        chooseRing(button, image, url);
      });
      return { button, image, url };
    });
    get('rings').append(...buttons.map(({ button }) => button));
    const [first] = buttons;
    await chooseRing(first.button, first.image, first.url);
  } catch {
    status.textContent = 'リング一覧を取得できませんでした。ページを再読み込みしてください。';
  }
}

function openPng(inNewTab) {
  if (!exportFile) return;
  const link = document.createElement('a');
  const url = URL.createObjectURL(exportFile);
  link.href = url;
  if (inNewTab) {
    link.target = '_blank';
    link.rel = 'noopener';
    get('export-status').textContent = '開いた画像を長押しして「写真に保存」を選んでください。';
  } else {
    link.download = FILE_NAME;
  }
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function sharePng() {
  if (!exportFile) return;
  const file = exportFile;
  try {
    // The PNG is prepared when editing stops so the share sheet opens on this tap.
    await navigator.share({ files: [file] });
  } catch (error) {
    if (error.name === 'AbortError' || file !== exportFile) return;
    if (appleTouch) {
      openImage.hidden = false;
      get('export-status').textContent = '共有を開けませんでした。「画像を開いて保存」をお試しください。';
    } else {
      get('export-status').textContent = '共有できませんでした。「画像を保存する！」をお試しください。';
    }
  }
}

save.addEventListener('click', () => {
  if (appleTouch && canShareFile) {
    sharePng();
  } else {
    openPng(appleTouch);
  }
});
share.addEventListener('click', sharePng);
openImage.addEventListener('click', () => openPng(true));


function selectSticker(s) {
  activeSticker=s;
  pointers.clear();
  const list=get('sticker-layers');
  list.replaceChildren();
  for(const layer of [null,...stickers]){
    const b=document.createElement('button');
    b.type='button'; b.className='secondary';
    b.textContent=layer ? layer.name+' #'+(stickers.indexOf(layer)+1) : '写真';
    b.setAttribute('aria-pressed',String(layer===s));
    b.onclick=()=>selectSticker(layer);
    list.append(b);
  }
  update();
}
get('circle-mode').onclick=()=>{
  circlePreview=!circlePreview;
  get('circle-mode').textContent=circlePreview?'正方形表示':'円形表示';
  get('circle-mode').setAttribute('aria-pressed',String(circlePreview));
  update();
};
const noRing=document.createElement('button');
noRing.type='button';noRing.className='ring';noRing.textContent='リングなし';
noRing.onclick=()=>{++ringVersion;ringPending=false;ring=undefined;selectedButton?.setAttribute('aria-pressed','false');selectedButton=noRing;noRing.setAttribute('aria-pressed','true');get('ring-status').textContent='';update();};
get('rings').append(noRing);
get('sticker-flip').onclick=()=>{if(activeSticker){activeSticker.flip=!activeSticker.flip;update();}};
get('sticker-delete').onclick=()=>{if(activeSticker){stickers.splice(stickers.indexOf(activeSticker),1);selectSticker(null);}};
function reorder(delta){if(!activeSticker)return;const i=stickers.indexOf(activeSticker),j=i+delta;if(j>=0&&j<stickers.length){[stickers[i],stickers[j]]=[stickers[j],stickers[i]];selectSticker(activeSticker);}}
get('sticker-front').onclick=()=>reorder(1);
get('sticker-back').onclick=()=>reorder(-1);
async function loadStickers(){
  const status=get('sticker-status');
  try{
    const response=await fetch('./stickers.json',{cache:'no-cache'});
    if(!response.ok)throw Error();
    const entries=await response.json();
    status.textContent=entries.length?'':'ミニキャラは準備中です。';
    for(const {name,file} of entries){
      const b=document.createElement('button'), image=new Image(), label=document.createElement('span');
      b.type='button';b.className='ring';image.alt='';image.src='./stickers/'+encodeURIComponent(file);label.textContent=name;b.append(image,label);
      b.onclick=async()=>{try{await image.decode();const s={...defaults,x:350,y:350,image,name,flip:false};stickers.push(s);selectSticker(s);if(!matchMedia('(prefers-reduced-motion: reduce)').matches)canvas.parentElement.animate?.([{boxShadow:'0 0 0 1px #d4b98200'},{boxShadow:'0 0 22px 3px #d4b98288'},{boxShadow:'0 0 0 1px #d4b98200'}],{duration:480,easing:'ease-out'});}catch{status.textContent='素材を読み込めませんでした。';}};
      get('stickers').append(b);
    }
  }catch{status.textContent='ミニキャラ一覧を取得できませんでした。';}
}
selectSticker(null);
loadRings();
loadStickers();

for(const type of ['rings','stickers']){get('tab-'+type).addEventListener('click',()=>{for(const t of ['rings','stickers']){get('tab-'+t).setAttribute('aria-pressed',String(t===type));const pane=get(t==='rings'?'ring-pane':'sticker-pane');pane.hidden=t!==type;if(t===type&&!matchMedia('(prefers-reduced-motion: reduce)').matches)pane.animate?.([{opacity:.45,transform:'translateY(3px)'},{opacity:1,transform:'translateY(0)'}],{duration:200,easing:'ease-out'});}});}

/* Continuous vector field traced from the approved silhouette reference. */
(()=>{const main=document.querySelector('main');if(!main)return;const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.classList.add('signature-field');svg.setAttribute('aria-hidden','true');main.prepend(svg);
const shapes=["99,17 98,15 91,12 87,8 82,5 79,0 77,0 75,3 73,0 70,0 69,4 65,6 59,4 48,5 38,3 28,3 18,6 9,12 3,19 0,29 2,37 6,43 6,51 7,52 19,52 20,49 17,46 20,42 33,44 38,43 39,52 42,53 52,52 53,50 51,47 53,42 56,46 56,51 65,52 69,50 65,44 65,36 74,28 82,28 89,31 93,31 99,24","0,22 1,26 6,29 19,29 25,34 23,39 20,39 16,41 17,43 28,43 38,39 43,39 42,41 45,41 61,40 70,37 74,33 91,36 95,39 96,43 90,47 73,49 71,51 71,52 78,50 91,49 97,47 99,43 99,40 97,36 77,28 70,16 60,9 48,7 33,13 35,5 32,1 26,3 23,0 18,1 16,4 16,11 10,14","1,6 0,12 1,15 4,16 3,9 7,5 14,4 18,5 25,12 33,25 27,41 17,50 17,60 18,61 25,61 25,60 24,58 20,57 21,53 33,47 39,40 43,45 45,56 50,60 58,60 59,59 57,58 52,57 49,55 51,45 51,41 62,39 63,40 62,45 67,60 76,60 74,58 70,57 69,54 68,44 72,40 74,45 83,53 89,60 92,61 99,61 97,57 94,57 91,55 81,40 79,32 86,32 89,29 90,27 87,20 83,18 77,17 70,21 66,22 41,23 35,19 22,3 17,1 8,1","0,17 2,23 13,25 17,34 18,43 22,53 22,65 21,70 16,74 24,74 31,52 33,66 32,70 28,74 34,75 42,51 60,47 69,47 82,64 82,69 77,74 85,74 89,63 94,70 94,73 91,76 99,76 98,64 91,54 92,40 88,31 92,21 90,14 86,11 83,9 73,10 66,15 64,24 49,24 40,21 28,6 26,1 24,0 21,4 17,1 15,6 11,8 6,14","12,0 9,9 2,18 0,36 2,50 9,65 11,75 11,89 5,94 30,95 69,95 87,88 96,77 99,67 98,56 92,45 82,39 78,38 75,40 77,43 85,46 90,50 93,58 93,67 90,75 84,82 76,87 68,88 69,74 64,60 51,47 31,38 26,33 24,29 33,26 34,19 21,9 19,0 15,3","4,9 0,15 0,27 4,32 11,35 10,39 14,44 19,45 22,54 19,62 21,73 31,90 37,94 40,119 35,127 40,127 43,123 45,105 47,123 44,127 49,127 52,96 69,92 72,93 79,104 80,110 73,121 68,127 73,127 86,107 85,102 94,110 96,123 94,127 99,127 98,105 92,97 94,89 96,89 96,93 98,84 98,76 96,72 85,65 78,64 60,66 41,64 34,52 35,45 42,41 45,34 61,28 68,22 71,13 70,2 67,0 69,10 64,19 63,8 58,2 60,6 60,13 52,6 60,17 58,22 48,29 49,22 48,18 47,27 44,30 38,32 40,18 36,29 29,37 24,36 19,30 19,26 23,20 31,13 33,5 30,12 22,19 18,25 17,32 12,29 12,24 15,19 10,23 9,23 9,17 16,6 10,12 5,23 2,16 6,8","99,15 89,5 87,0 83,4 79,0 77,5 70,8 55,5 43,5 34,7 24,12 17,22 9,29 2,38 0,47 5,53 12,52 20,46 25,38 29,41 29,44 33,51 40,51 40,49 46,49 41,46 42,43 46,38 60,38 66,50 78,51 78,49 75,47 75,35 85,22 89,21 95,21 99,18"];
function draw(){const w=document.documentElement.clientWidth,h=main.clientHeight;if(!w||!h)return;svg.setAttribute('viewBox','0 0 '+w+' '+h);svg.replaceChildren();const pitch=w<721?90:145,dy=w<721?75:110;const cols=Math.max(2,Math.floor(w/pitch));const step=w/cols;let seed=731;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};const grid=[],usage=Array(7).fill(0);for(let r=0;r<Math.ceil(h/dy);r++){const count=cols-r%2;grid[r]=[];for(let c=0;c<count;c++){const blocked=new Set([grid[r][c-1],grid[r-1]?.[c+(r%2?0:-1)],grid[r-1]?.[c+(r%2?1:0)],grid[r-2]?.[c]]);const choices=usage.map((v,i)=>({i,v,t:rand()})).filter(a=>!blocked.has(a.i)).sort((a,b)=>a.v-b.v||a.t-b.t);const n=choices[0].i;grid[r][c]=n;usage[n]++;const pts=shapes[n].split(' ').map(p=>p.split(',').map(Number)),height=Math.max(...pts.map(p=>p[1])),area=Math.abs(pts.reduce((sum,a,i)=>{const b=pts[(i+1)%pts.length];return sum+a[0]*b[1]-b[0]*a[1]},0))/2,target=w<721?650:1650,scale=Math.min(Math.sqrt(target/area),(w<721?58:88)/100,(w<721?58:88)/height);const p=document.createElementNS(ns,'path');let d='';for(let i=0;i<pts.length;i++){const a=pts[i],b=pts[(i+1)%pts.length],m=[(a[0]+b[0])/2,(a[1]+b[1])/2];if(i===0){const z=pts[pts.length-1];d='M'+(z[0]+a[0])/2+' '+(z[1]+a[1])/2}d+=' Q'+a.join(' ')+' '+m.join(' ')}p.setAttribute('d',d+'Z');p.setAttribute('transform','translate('+((c+.5+(r%2)*.5)*step-50*scale)+' '+((r+.5)*dy-height*scale/2)+') scale('+scale+')');svg.append(p)}}}
let pending=false;const schedule=()=>{if(!pending){pending=true;requestAnimationFrame(()=>{pending=false;draw()})}};new ResizeObserver(schedule).observe(main);window.addEventListener('resize',schedule);draw();})();
