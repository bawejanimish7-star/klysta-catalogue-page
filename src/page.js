{
const $=i=>document.getElementById(i),
items=[...document.querySelectorAll('#list li')],
boxes=items.map(l=>l.querySelector('input')),
wa=t=>'https://wa.me/?text='+encodeURIComponent(t);
const picked=()=>boxes.filter(b=>b.checked);
const msg=()=>picked().map(b=>b.dataset.t+':\n'+b.closest('li').querySelector('.c').href).join('\n\n');
const bar=()=>{const n=picked().length;$('bar').hidden=!n;$('n').textContent=n+(n===1?' catalogue':' catalogues')+' selected';$('send').href=wa(msg());$('copy').textContent='Copy links'};
const find=()=>{const w=$('q').value.toLowerCase().split(/\s+/).filter(Boolean);let any=false;
document.querySelectorAll('#list section').forEach(s=>{let k=false;s.querySelectorAll('li').forEach(l=>{const ok=w.every(x=>l.dataset.s.includes(x));l.hidden=!ok;k=k||ok});s.hidden=!k;any=any||k});$('none').hidden=any};
$('q').addEventListener('input',find);
$('list').addEventListener('change',bar);
$('nav').addEventListener('click',()=>{$('q').value='';find()});
$('clear').addEventListener('click',()=>{boxes.forEach(b=>b.checked=false);bar()});
$('copy').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(msg());$('copy').textContent='Copied'}catch{$('copy').textContent='Copy blocked'}});
}
