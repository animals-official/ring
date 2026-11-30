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
