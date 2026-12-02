/* cw.js — Monster Calculator v2 canonical wizard runtime.
 *
 * Markup contract (authored by each widget; the runtime NEVER rearranges the form):
 *   <div class="cw" data-cw>
 *     <section class="cw-step" data-title="Step title"> …fields… </section>
 *     …
 *     <section class="cw-step cw-result" data-title="Your result"> …results… </section>
 *   </div>
 *   The widget exposes its calculator as window.cwCalc (or data-cw-calc="name" on .cw).
 *
 * Mode routing:
 *   - A control (select/input) with data-cw-mode-control="group" holds the group's value.
 *   - Steps and inner panels with data-cw-mode="group:value" are active only when the
 *     group's current value equals that value. Non-matching steps leave the sequence;
 *     non-matching panels are hidden in place. Elements without data-cw-mode always show.
 * Segmented controls:
 *   - <div class="cw-seg" data-cw-seg="targetId"> <button data-v="…">…</button> </div>
 *     Clicking a button sets the target element's value, marks the button .on and fires
 *     'change' on the target (so mode controls and widget listeners react).
 * Embed contract:
 *   - With ?embed=1, posts {nnEmbedHeight:<px>} to the parent whenever the visible step
 *     or results change. Height = lowest visible content edge inside the widget.
 */
(function(){
'use strict';
var EMBED=/[?&]embed=1(&|$)/.test(window.location.search);

function init(root){
  var steps=Array.prototype.slice.call(root.querySelectorAll('.cw-step'));
  if(!steps.length)return;
  var calcName=root.getAttribute('data-cw-calc')||'cwCalc';

  /* --- runtime chrome (added as siblings of the authored sections) --- */
  var top=document.createElement('div');top.className='cw-top';
  top.innerHTML='<div class="cw-steptitle"></div><div class="cw-count"></div><div class="cw-bar"><span></span></div>';
  root.insertBefore(top,root.firstChild);
  var err=document.createElement('div');err.className='cw-error';err.setAttribute('role','alert');
  var nav=document.createElement('div');nav.className='cw-nav';
  var back=document.createElement('button');back.type='button';back.className='cw-back';back.textContent='Back';
  var next=document.createElement('button');next.type='button';next.className='cw-next';next.textContent='Continue';
  nav.appendChild(back);nav.appendChild(next);
  root.appendChild(err);root.appendChild(nav);
  var titleEl=top.querySelector('.cw-steptitle'),countEl=top.querySelector('.cw-count'),barEl=top.querySelector('.cw-bar>span');

  /* --- snapshot of authored defaults (for Start over) --- */
  var snap=[];
  root.querySelectorAll('input,select,textarea').forEach(function(el){
    snap.push({el:el,value:el.value,checked:el.checked});
  });

  /* --- segmented controls --- */
  root.querySelectorAll('.cw-seg').forEach(function(seg){
    var target=document.getElementById(seg.getAttribute('data-cw-seg'));
    var btns=Array.prototype.slice.call(seg.querySelectorAll('button'));
    function sync(){
      btns.forEach(function(b){b.classList.toggle('on',target&&b.getAttribute('data-v')===target.value);});
    }
    btns.forEach(function(b){
      b.addEventListener('click',function(){
        if(!target)return;
        target.value=b.getAttribute('data-v');
        sync();
        target.dispatchEvent(new Event('change',{bubbles:true}));
      });
    });
    if(target)target.addEventListener('change',sync);
    sync();
    seg._cwSync=sync;
  });

  /* --- mode routing --- */
  var modeControls=Array.prototype.slice.call(root.querySelectorAll('[data-cw-mode-control]'));
  function modeVal(group){
    for(var i=0;i<modeControls.length;i++){
      if(modeControls[i].getAttribute('data-cw-mode-control')===group)return modeControls[i].value;
    }
    return null;
  }
  function modeMatch(el){
    var spec=el.getAttribute('data-cw-mode');
    if(!spec)return true;
    var idx=spec.indexOf(':');
    if(idx<0)return true;
    return modeVal(spec.slice(0,idx))===spec.slice(idx+1);
  }
  function activeSteps(){
    return steps.filter(function(s){return modeMatch(s);});
  }
  function routePanels(scope){
    scope.querySelectorAll('[data-cw-mode]').forEach(function(el){
      if(el.classList.contains('cw-step'))return;
      el.hidden=!modeMatch(el);
    });
  }

  var cur=0; /* index into activeSteps() */
  function currentStep(){return activeSteps()[cur];}

  function validate(step){
    var bad=null;
    step.querySelectorAll('input,select,textarea').forEach(function(el){
      el.classList.remove('cw-bad');
      if(el.closest('[hidden]')||el.classList.contains('cw-source')||el.disabled)return;
      if(!el.hasAttribute('required'))return;
      var val=(el.value==null?'':String(el.value)).trim();
      var ok=val!=='';
      if(ok&&(el.type==='number'||el.getAttribute('inputmode')==='decimal'||el.getAttribute('inputmode')==='numeric')){
        ok=/\d/.test(val);
        if(ok&&el.getAttribute('min')!==null&&el.getAttribute('min')!=='')ok=parseFloat(val)>=parseFloat(el.getAttribute('min'));
        if(ok&&el.getAttribute('max')!==null&&el.getAttribute('max')!=='')ok=parseFloat(val)<=parseFloat(el.getAttribute('max'));
      }
      if(!ok){el.classList.add('cw-bad');if(!bad)bad=el;}
    });
    if(bad){
      err.textContent='Please check the highlighted field — it needs a value in the range shown.';
      err.classList.add('on');
      bad.focus();
      return false;
    }
    err.classList.remove('on');
    return true;
  }

  function runCalc(){
    var fn=window[calcName];
    if(typeof fn==='function'){try{fn();}catch(e){if(window.console)console.error(e);}}
  }

  function show(){
    var act=activeSteps();
    if(cur<0)cur=0;
    if(cur>act.length-1)cur=act.length-1;
    steps.forEach(function(s){s.hidden=true;});
    var step=act[cur];
    if(!step)return;
    routePanels(step);
    step.hidden=false;
    var isResult=step.classList.contains('cw-result');
    titleEl.textContent=step.getAttribute('data-title')||'';
    countEl.textContent='Step '+(cur+1)+' of '+act.length;
    barEl.style.width=((cur+1)/act.length*100)+'%';
    back.textContent=isResult?'Edit answers':'Back';
    next.textContent=isResult?'Start over':'Continue';
    back.disabled=(cur===0&&!isResult);
    if(isResult)runCalc();
    postHeightSettled();
  }

  back.addEventListener('click',function(){
    var step=currentStep();
    if(step&&step.classList.contains('cw-result')){cur=0;show();return;}
    if(cur>0){cur--;show();}
  });
  next.addEventListener('click',function(){
    var step=currentStep();
    if(!step)return;
    if(step.classList.contains('cw-result')){ /* Start over */
      snap.forEach(function(s){s.el.value=s.value;s.el.checked=s.checked;s.el.classList.remove('cw-bad');});
      root.querySelectorAll('.cw-seg').forEach(function(seg){if(seg._cwSync)seg._cwSync();});
      modeControls.forEach(function(c){c.dispatchEvent(new Event('change',{bubbles:true}));});
      err.classList.remove('on');
      cur=0;show();return;
    }
    if(!validate(step))return;
    cur++;show();
  });

  modeControls.forEach(function(c){
    c.addEventListener('change',function(){
      var step=currentStep();
      routePanels(root);
      var act=activeSteps();
      var idx=step?act.indexOf(step):-1;
      cur=idx>=0?idx:Math.min(cur,act.length-1);
      show();
    });
  });

  /* --- embed height posting (legacy contract: {nnEmbedHeight}) --- */
  var lastH=0,timer=null;
  function measure(){
    var max=0;
    var els=root.querySelectorAll('*');
    for(var i=0;i<els.length;i++){
      var e=els[i];
      if(e.closest('[hidden]'))continue;
      var cs=getComputedStyle(e);
      if(cs.display==='none'||cs.visibility==='hidden'||cs.position==='fixed')continue;
      var r=e.getBoundingClientRect();
      if(r.width===0&&r.height===0)continue;
      var b=r.bottom+window.scrollY;
      if(b>max)max=b;
    }
    return Math.ceil(max)+16;
  }
  function postHeight(){
    if(!EMBED||window.parent===window)return;
    var h=measure();
    if(Math.abs(h-lastH)>2){lastH=h;window.parent.postMessage({nnEmbedHeight:h},'*');}
  }
  /* Post now, again on the next animation frame, and once more after ~200ms:
     a first-paint measurement (fonts/layout not yet settled) must not stick as
     the frame height. postHeight() itself only posts when the value moved. */
  function postHeightSettled(){
    postHeight();
    if(window.requestAnimationFrame)requestAnimationFrame(function(){postHeight();});
    setTimeout(postHeight,200);
  }
  if(EMBED){
    window.addEventListener('load',function(){postHeight();setTimeout(postHeight,300);setTimeout(postHeight,900);});
    window.addEventListener('resize',postHeight);
    new MutationObserver(function(){
      if(timer)return;
      timer=setTimeout(function(){timer=null;postHeight();},120);
    }).observe(root,{childList:true,subtree:true,attributes:true});
  }

  routePanels(root);
  show();
}

function boot(){
  document.querySelectorAll('[data-cw]').forEach(init);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);
else boot();
})();
