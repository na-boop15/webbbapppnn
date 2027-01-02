"use strict";
db.editions ||= [];
function seriesInfo(name,create=false){
 let info=db.editions.find(x=>x.name===name);
 if(!info&&create){info={name};db.editions.push(info)}
 return info;
}
function compareBook(a,b){
 return (a.rank??Infinity)-(b.rank??Infinity)||natural(a.title,b.title);
}
function members(name){return books.filter(b=>!b.trash&&b.series===name).sort(compareBook)}
function orderedParts(b,list){
 const order=new Map((b.partOrder||[]).map((k,i)=>[k,i]));
 return volumesIn(list).sort((a,b)=>(order.get(a.path)??Infinity)-(order.get(b.path)??Infinity)||natural(a.path,b.path));
}
function missing(items){
 const nums=items.map(x=>{
  const t=x.title.normalize("NFKC").trim();
  if(/\d\s*[-~–]\s*\d/.test(t))return NaN;
  const m=t.match(/(\d{1,5})\s*권(?:\D|$)/)||t.match(/(?:^|[^0-9])(\d{1,5})(?:\s*(?:화|완|완결|권))?$/);
  return m?+m[1]:NaN;
 }).filter(n=>n>0&&n<10000);
 if(nums.length<2)return "번호가 있는 제목이 두 권 이상이면 누락을 확인할 수 있어요.";
 const seq=[...new Set(nums)].sort((a,b)=>a-b),gaps=[];
 for(let i=1;i<seq.length;i++){
  const lo=seq[i-1]+1,hi=seq[i]-1;
  if(lo<=hi)gaps.push(lo===hi?lo:lo+"–"+hi);
 }
 return (gaps.length?"누락 추정 · "+gaps.join(", ")+"권":"보유한 번호 사이에 누락 없음")+(seq.length<nums.length?" · 중복 번호 있음":"");
}
function tally(b){return b.done?1:0}
function progressText(b,n){
 if(n>1){
  const all=members(b.series);
  return all.filter(tally).length+" / "+all.length+"권 완독";
 }
 if(b.volCount>1)return (b.done?b.volCount:(b.readVolumes||[]).length)+" / "+b.volCount+"권 완독";
 return "";
}
function seriesPanel(list){
 const name=sub.slice(1),all=members(name),b=all[0];
 if(!b)return "";
 const last=all.filter(x=>x.last).sort((x,y)=>y.last-x.last)[0];
 return '<div class="seriesPanel">'+cover(b,all.length)+
 '<div class="grow"><b>'+all.filter(tally).length+" / "+all.length+'권 완독</b><small>'+esc(missing(all))+'</small>'+
 (last?'<small>최근 · '+esc(last.title)+'</small>':'')+
 btn(last?"이어 읽기":"첫 권 읽기","read('"+(last||b).id+"')","primary")+
 btn("관리","manageSeries('"+b.id+"')","line")+'</div></div>';
}
function manageSeries(id){
 const b=book(id),name=b.series,all=members(name);
 modal(name,row("대표 표지 편집","coverMenu('"+id+"',true)")+
 row("권 추가 · 제외","setMembers('"+id+"')")+
 row("순서 변경 · 누락 확인","arrange('"+id+"')")+
 row("묶음 해제","ungroup('"+id+"')")+
 "<p class=sub>"+esc(missing(all))+"</p>");
}
function ungroup(id){
 const name=book(id).series;
 if(!confirm("‘"+name+"’ 묶음을 해제할까요? 개별 책과 기록은 유지돼요."))return;
 const all=members(name),info=seriesInfo(name);
 for(const b of all){delete b.series;delete b.rank}
 if(info)db.editions.splice(db.editions.indexOf(info),1);
 if(put()&&info?.cover)N.remove(info.cover);
 sub="";hide();draw();
}
let grouped;
function setMembers(id){
 const old=id?book(id).series:"",all=old?members(old):[];
 const choices=books.filter(b=>!b.trash).sort((a,b)=>Number(b.series===old)-Number(a.series===old)||natural(a.title,b.title));
 grouped={old,choices,all};
 modal(old?"권 추가 · 제외":"시리즈 묶기",
 '<input class="seriesInput" id="groupName" placeholder="시리즈 이름" maxlength="100" value="'+esc(old)+'">'+
 '<input class="seriesInput" type="search" placeholder="제목 검색" oninput="findMembers(this.value)">'+
 '<div id="picks">'+choices.map((b,i)=>'<label class="row pick"><input type="checkbox" value="'+i+'" '+(old&&old===b.series?"checked":"")+'><span class=grow>'+esc(b.title)+'<small>'+b.type+ (b.series?" · "+esc(b.series):"")+'</small></span></label>').join("")+'</div>'+
 '<div class="saveBar">'+btn("선택한 책 묶기","saveMembers()","wide primary")+'</div>');
 const update=()=>$("picks").nextElementSibling.firstChild.textContent="선택한 "+$("picks").querySelectorAll("input:checked").length+"권 묶기";
 $("picks").onchange=update;update();
}
function findMembers(q){
 for(const label of $("picks").children)label.hidden=!label.textContent.toLowerCase().includes(q.toLowerCase().trim());
}
function saveMembers(){
 const {old,choices,all}=grouped,name=$("groupName").value.trim();
 const picked=[...$("picks").querySelectorAll(":checked")].map(x=>choices[+x.value]);
 if(!name)return msg("시리즈 이름을 입력해 주세요.");
 if(picked.length<2)return msg("두 권 이상 선택해 주세요. 묶음 전체는 관리에서 해제할 수 있어요.");
 if(name!==old&&(members(name).length||seriesInfo(name)))return msg("같은 이름의 시리즈가 있어요. 그 시리즈의 관리에서 추가해 주세요.");
 if(picked.some(b=>b.series&&b.series!==old)&&!confirm("다른 시리즈에 속한 책도 선택했어요. 이 시리즈로 옮길까요?"))return;
 const selectedSet=new Set(picked);
 for(const b of all)if(!selectedSet.has(b)){delete b.series;delete b.rank}
 for(const b of picked){if(!old||b.series!==old)delete b.rank;b.series=name}
 const info=old&&seriesInfo(old);
 if(info&&name!==old)info.name=name;
 if(!put())return;
 hide();page=1;tab=0;filter="";sub="@"+name;draw();
}
let ordering;
async function arrange(id,nested=false){
 const b=book(id);
 let items;
 try{items=nested?orderedParts(b,await names(b)):members(b.series)}
 catch{return msg("권 목록을 불러오지 못했어요.")}
 ordering={items,b,nested};
 modal("권 순서와 누락 확인",'<p class=sub>'+esc(missing(items))+'</p>'+
 btn("번호순으로 정렬","sortOrder()","line")+'<div id="orderRows"></div><div class="saveBar">'+btn("순서 저장","commitOrder()","wide primary")+'</div>');
 paintOrder();
}
function sortOrder(){ordering.items.sort((a,b)=>natural(a.title,b.title));paintOrder()}
function paintOrder(){
 const {items}=ordering;
 $("orderRows").innerHTML=items.map((b,i)=>'<div class="row orderRow"><small>'+(i+1)+'</small><span class=grow>'+esc(b.title)+'</span>'+
 (i?btn("↑","shiftOrder("+i+",-1)","line"):"")+
 (i+1<items.length?btn("↓","shiftOrder("+i+",1)","line"):"")+'</div>').join("");
}
function shiftOrder(i,d){
 const a=ordering.items;
 [a[i],a[i+d]]=[a[i+d],a[i]];paintOrder();
 $("orderRows").children[i+d].scrollIntoView({block:"nearest"});
}
function commitOrder(){
 const {b,items,nested}=ordering;
 if(nested)b.partOrder=items.map(v=>v.path);
 else items.forEach((v,i)=>v.rank=i);
 if(!put())return;
 hide();draw();msg("읽는 순서를 저장했어요.");
}
async function scanVolumes(){
 for(const b of books.slice()){
  if(b.trash||b.type!=="ZIP"||b.volCount!=null)continue;
  try{
   b.volCount=volumesIn(await names(b)).length;
   if(b.volCount>1)for(const el of document.querySelectorAll('[data-vol="'+b.id+'"]')){
    el.textContent="총 "+b.volCount+"권";el.hidden=false;
   }
  }catch{}
  await new Promise(r=>setTimeout(r,15));
 }
 put();
}
