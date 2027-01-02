"use strict";
let artwork=null;
function coverMenu(id,series=false){
 const b=book(id);
 artwork={b, series, owner:series?seriesInfo(b.series,true):b};
 const title=series?"시리즈 대표 표지":"표지 편집";
 modal(title,'<div class="row coverPreview">'+cover(b,series?members(b.series).length:0)+
 '<div class="grow">'+esc(series?b.series:b.title)+'<br><small>라움 서재에만 적용돼요.</small></div></div>'+
 row("사진 보관함에서 선택","pickArt(true)")+
 row("파일에서 선택","pickArt(false)")+
 row("클립보드 이미지 붙여넣기","pasteArt()")+
 (series?row("권별 표지에서 선택","memberArt()"):"")+
 (artwork.owner.cover?row(series?"첫 권 표지로 복원":"원래 표지로 복원","saveArt(null)"):"")+
 '<input id="album" hidden type="file" accept="image/*" onchange="openArt(this.files[0])">'+
 '<input id="diskArt" hidden type="file" onchange="openArt(this.files[0])">'+
 '<div id="pasteField" hidden><p>아래 칸을 길게 눌러 이미지를 붙여넣어 주세요.</p><textarea placeholder="여기에 붙여넣기"></textarea></div>');
}
function pickArt(album){const input=$(album?"album":"diskArt");input.value="";input.click()}
async function pasteArt(){
 const state=artwork;
 try{
  for(const item of await navigator.clipboard.read()){
   const type=item.types.find(t=>t.startsWith("image/"));
   if(type){const blob=await item.getType(type);if(artwork===state&&$("album"))openArt(blob);return;}
  }
 }catch{}
 if($("pasteField")){
  $("pasteField").hidden=false;
  $("pasteField").querySelector("textarea").focus();
 }
}
document.addEventListener("paste",e=>{
 if(!$("album"))return;
 const f=[...e.clipboardData.files].find(x=>x.type.startsWith("image/"));
 if(f){e.preventDefault();openArt(f)}
});
function memberArt(){
 modal("대표로 쓸 표지", members(artwork.b.series).map(b=>
 '<div class="row">'+cover(b)+btn(esc(b.title),"useMember('"+b.id+"')","grow")+"</div>").join(""));
}
async function useMember(id){
 try{await openArt(await resolvePicture(coverPath(book(id))))}
 catch{msg("해당 권에 표지가 없어요. 다른 권을 선택해 주세요.")}
}
function currentArt(){
 const b=cur;
 if(!b||!comic||!loaded)return;
 const double=b.double&&!b.web&&(!b.solo||part!==0)&&part+1<pics.length;
 const opts=[btn("이 책 표지","pageArt(false,0)","wide line")];
 if(b.series&&members(b.series).length>1)opts.push(btn("시리즈 대표 표지","pageArt(true,0)","wide line"));
 if(double){
  opts.push("<h3>"+(part+2)+"쪽</h3>",btn("이 책 표지","pageArt(false,1)","wide line"));
  if(opts.length>3)opts.push(btn("시리즈 대표 표지","pageArt(true,1)","wide line"));
 }
 modal("현재 페이지를 표지로 지정","<h3>"+(part+1)+"쪽</h3>"+opts.join(""));
}
async function pageArt(series,plus){
 const b=cur;
 artwork={b,series,owner:series?seriesInfo(b.series,true):b};
 try{await openArt(await mediaBlob(b.id,pics[part+plus]))}
 catch{msg("페이지 이미지를 열지 못했어요.")}
}
async function openArt(blob){
 if(!blob)return;
 const state=artwork,img=new Image(),src=URL.createObjectURL(blob);
 try{
  img.src=src;await img.decode();
  if(artwork!==state||layer.hidden)return;
  modal(state.series?"대표 표지 맞추기":"표지 맞추기",
   '<canvas id="crop" width="710" height="1000"></canvas>'+
   '<div class="artControls">'+btn("초기화","resetArt()")+
   '<input id="zoomArt" type="range" aria-label="표지 확대" min="1" max="5" step=".01" value="1"><span id="zoomLabel">1×</span></div>'+
   '<small class="artTip">이미지를 끌어 위치를 맞추거나 두 손가락으로 확대하세요.</small>'+
   '<div class="artControls">'+btn("취소","hide()","line")+btn("표지 저장","renderArt()","primary grow")+'</div>');
  const canvas=$("crop"),cx=canvas.getContext("2d"),slider=$("zoomArt");
  const W=canvas.width,H=canvas.height,fit=Math.max(W/img.naturalWidth,H/img.naturalHeight);
  let x=0,y=0,z=1;
  function paint(){
   const w=img.naturalWidth*fit*z,h=img.naturalHeight*fit*z;
   x=Math.min(0,Math.max(W-w,x));y=Math.min(0,Math.max(H-h,y));
   cx.fillStyle="#fff";cx.fillRect(0,0,W,H);cx.drawImage(img,x,y,w,h);
   slider.value=z;$("zoomLabel").textContent=Number(z.toFixed(1))+"×";
  }
  state.reset=()=>{z=1;x=(W-img.naturalWidth*fit)/2;y=(H-img.naturalHeight*fit)/2;paint()};
  state.reset();
  const touches=new Map();
  const point=e=>{const r=canvas.getBoundingClientRect();return [(e.clientX-r.left)*W/r.width,(e.clientY-r.top)*H/r.height]};
  function getPose(){
   const [a,b=a]=touches.values();
   return [(a[0]+b[0])/2,(a[1]+b[1])/2,Math.hypot(a[0]-b[0],a[1]-b[1])||1];
  }
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);touches.set(e.pointerId,point(e))};
  canvas.onpointermove=e=>{
   if(!touches.has(e.pointerId))return;
   const [a,b,d]=getPose();touches.set(e.pointerId,point(e));
   const [c,f,r]=getPose(),next=Math.max(1,Math.min(5,z*r/d));
   x=c-(a-x)*next/z;y=f-(b-y)*next/z;z=next;paint();
  };
  canvas.onlostpointercapture=canvas.onpointercancel=canvas.onpointerup=e=>touches.delete(e.pointerId);
  slider.oninput=()=>{const f=+slider.value/z;x=W/2+(x-W/2)*f;y=H/2+(y-H/2)*f;z=+slider.value;paint()};
 }catch{msg("이미지를 읽지 못했어요. JPG 또는 PNG로 선택해 주세요.")}
 finally{URL.revokeObjectURL(src)}
}
function resetArt(){artwork.reset()}
function renderArt(){
 const c=$("crop"),state=artwork;
 c.toBlob(blob=>{if($("crop")!==c||state!==artwork)return;if(blob)saveArt(blob);else msg("이미지를 저장할 수 없어요.")},"image/jpeg",.9);
}
async function saveArt(blob){
 const state=artwork;if(!state||state.busy)return;
 state.busy=true;
 const owner=state.owner,old=owner.cover,id=blob?crypto.randomUUID():null;
 try{
  if(blob)await persistFile(id,blob);
  owner.cover=id;
  if(!put()){owner.cover=old;if(id)N.remove(id);return;}
  if(old)N.remove(old);
  if(state===artwork){hide();if(!cur)draw();msg(blob?"표지를 저장했어요.":"기본 표지로 복원했어요.")}
 }catch{msg("표지를 저장할 공간을 확인해 주세요.")}
 finally{state.busy=false}
}
