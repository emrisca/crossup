(() => {
'use strict';
const byId = id => document.getElementById(id);
const canvas = byId('sky'), message = byId('message');
const spec = window.OCULUS_SETTINGS;
const values = Object.fromEntries(Object.entries(spec).map(([k, def]) => [k,def[2]]));
const ramps = {blocks:'░▒▓█',braille:'⠁⠃⠇⡇⣇⣧⣷⣿',kana:'ハミナテスムネモキホヲワ',
    classic: ".,:;-~+=!|i/\\txzovcraeumwq08%#@",
    binary: "01", technical: ".:-+<>/\\=()[]{}|X#",
    alphanumeric: "il1rtf7xzvco23a5k6b9nhq8mBWHM"
};
const clamp = (x,lo,hi) => Math.max(lo,Math.min(x,hi));
const rgb = v => String(v).trim().split(/\s+/).map(Number);
const toHex = v => '#' + rgb(v).map(x => Math.round(x*255).toString(16).padStart(2,'0')).join('');
const fromHex = hex => hex.slice(1).match(/../g).map(v => parseInt(v,16)/255).join(' ');
const state={time:0,intro:0,awake:0,x:0,y:0,px:0,py:0,tx:0,ty:0,tiltX:0,tiltY:0,ax:0,ay:0,axis:0,
    dx:0,dy:0,spinSpeed:0,drag:false,dist:0,idle:0,blink:10,nextBlink:5,repeat:false,glance:4,focus:1};
let gl,gpu,needsSize=true,needsFont=true,paused=false,fps=60,lastTime=0,deadline=0;
let lastX=0,lastY=0,lastMove=0,request=0,detail=null;
const shaderIds=["human","emerald","six","tomoe","ripple","rinne","control","sage","rank","serpent","void","horror","graphite","scarlet","upperone","moon","kokushibo","mechanical","golb","lich","spider","imu"],skinTones={"classic":null,"porcelain":[1,0.78,0.69],"peach":[1,0.61,0.41],"honey":[0.86,0.456,0.196],"tan":[0.69,0.33,0.173],"umber":[0.48,0.21,0.098],"espresso":[0.31,0.122,0.071],"custom":null}
const creature=()=>['golb','lich','spider'].includes(values.style)
const lidless=()=>['lich','spider'].includes(values.style)
const styles=spec.style[3].map(o=>o[0]), forms=spec.form[3].map(o=>o[0]), conditions=spec.look[3].map(o=>o[0]);
const manyEyes=()=>values.style==='void' && values.voidfield;
const grouped=()=>creature()||allSix();const allSix=()=>values.style==='kokushibo';
const singleStyles=spec.leftstyle[3].slice(1).map(([value])=>value);
const layoutControls=new Set(['pair','side','leftstyle','second','leftcolor']);
const fixedControls=new Set('pair side leftstyle form look hue iris second leftcolor size pupil veins lashes lid scale spin '.split(' '));
function setOption(key,v) {
    if (!Object.prototype.hasOwnProperty.call(spec,key)) return; if((key==='style'||key==='leftstyle')&&['upperone','moon'].includes(v))v=key==='style'?'kokushibo':'match';
    const [,kind,,lo,hi]=spec[key];
    if(kind==='slider') {
        if(!Number.isFinite(+v)) return;
        v=clamp(+v,lo,hi);
    } else if(kind==='color') {
        const parts=rgb(v);
        if(parts.length!==3 || parts.some(x=>!isFinite(x))) return;
        v=parts.map(x=>clamp(x,0,1)).join(' ');
    } else if(kind==='bool') v=v===true || v===1 || v==='true';
    else if(kind==='combo' && !lo.some(opt=>opt[0]===v)) return;
    else if(kind==='text') v=String(v).slice(0,128);
    if(values[key]===v) return;
    const wasMany=manyEyes(),wasSix=grouped();
    values[key]=v;
    if(wasMany!==manyEyes())needsFont=true;
    if(wasMany!==manyEyes() || wasSix!==grouped() || (key==='style' && grouped())){
        state.changeOnClose=false;
        state.blink=10;
        if(values.intro) replay();
    }
    if(key==='density'||wasSix!==grouped()) needsSize=true;
    if(key==='shufflefield'){fieldSeed=Math.floor(Math.random()*4294967296);needsSize=true} if(key==='population'||key==='variety'||key==='giant')needsSize=true; if(['lefttext','iristex','pupiltex','lidtex','whitetex','glyphset','glyphs'].includes(key)) needsFont=true;
    if(key==='intro') { if(v)replay(); else state.intro=5; }
    if(key==='replay' && gpu && gpu.hasDrawn) replay();
    if(key==='style'||key==='leftstyle') {state.axis=0;state.spinSpeed=0}

    if(key==='blink')state.nextBlink=3.5;
}
function reset(){
    Object.assign(state,{x:0,y:0,px:0,py:0,tx:0,ty:0,ax:0,ay:0,tiltX:0,tiltY:0,axis:0,dx:0,dy:0,spinSpeed:0,drag:false,idle:0,glance:4,changeOnClose:false});
}
function replay(){reset();Object.assign(state,{intro:0,time:0,fieldTime:0,blink:10,nextBlink:3.35,focus:1.50,repeat:false});}
function blink(){state.changeOnClose=false;state.blink=0;state.repeat=false;state.nextBlink=2.7+Math.random()*4}
function keyStyle(step,left=false) {
    if(left&&(manyEyes()||grouped())) return;
    const key=left&&values.pair?'leftstyle':'style';
    const choices=key==='leftstyle'?singleStyles:styles;
    const from=values[key]==='match'?values.style:values[key];
    setOption(key,choices[(choices.indexOf(from)+step+choices.length)%choices.length]);
    syncUI();
}
function syncUI() {
    const locked=manyEyes(),six=grouped();
    const swarm=byId('section-population');if(swarm)swarm.hidden=!locked;const anatomy=byId('section-form');
    if(anatomy) anatomy.hidden=locked;
    for(const [key, [,kind]] of Object.entries(spec)) {
        const input=byId('o-'+key);
        if(!input) continue;
        if(kind==='bool') input.checked=values[key];
        else input.value=kind==='color'?toHex(values[key]):values[key];
        if(kind==='slider') input.nextSibling.textContent=values[key]+(key==='population'?'':'%');
        const field=input.parentElement;
        field.hidden=(locked && fixedControls.has(key)) || (six && layoutControls.has(key));
        if(field.hidden) continue;
        if(key==='style') field.firstChild.textContent=values.pair&&!locked&&!six?'Right eye design':'Iris design';
        if(['population','variety','rainbow','retreat','emerge','syncblink','giant'].includes(key))field.hidden=!locked;
        if(key==='lefttext')field.hidden=!values.pair||locked||six;
        if(key==='skin'||key==='skincolor')field.hidden=locked||six||(key==='skincolor'&&values.skin!=='custom')
        if(lidless()&&['blink','blinktext'].includes(key))field.hidden=true
        if(creature()&&['form','look','veins','lashes','lid'].includes(key))field.hidden=true
        if(values.style==='spider'&&['size','pupil'].includes(key))field.hidden=true
        if(key==='shufflefield')field.hidden=!locked;
        if(key==='timecolor')field.hidden=!values.clockface;
        if(key==='datecolor')field.hidden=!values.daystamp;
        if(key==='iris')field.hidden=!values.hue;
        if(key==='voidfield') field.hidden=values.style!=='void';
        if(key==='side') field.hidden=values.pair;
        if(key==='second'||key==='leftstyle') field.hidden=!values.pair;
        if(key==='hue') field.firstChild.textContent=!six&&values.pair&&values.leftstyle!=='match'?'Custom right color':spec.hue[0];
        if(key==='leftcolor') input.parentElement.hidden=!values.pair||!values.second;
        if(key==='glyphs') input.parentElement.hidden=values.glyphset!=='custom';
    }
}
function previewPanel() {
    const panel=byId('panel');
    if(!panel) return;
    const toggle=()=>{panel.hidden=!panel.hidden;syncUI()};
    for (const [key,[label,kind,,lo,hi]] of Object.entries(spec)){
        const field=document.createElement('label');
        const caption=document.createElement('span');
        caption.textContent=label;
        const input=document.createElement(kind==='combo'?'select':'input');
        input.id='o-'+key;
        if(kind==='combo') for(const [v,text] of lo) input.add(new Option(text,v));
        else input.type=({slider:'range',bool:'checkbox'})[kind]||kind;
        if(kind==='text') input.maxLength=64;
        field.dataset.type=input.type;
        field.append(caption,input);
        if(kind==='slider') {input.min=lo;input.max=hi;field.append(document.createElement('output'))}
        input.oninput=()=>{
            if(key==='iris')values.hue=true;
            setOption(key,kind==='bool'?input.checked:kind==='color'?fromHex(input.value):input.value);
            if(kind==='slider') input.nextSibling.textContent=values[key]+(key==='population'?'':'%');
            if(kind==='combo'||kind==='bool'||key==='iris') syncUI();
        };
        const section={"style":"Design and layout","population":"Void swarm","form":"Iris and eyelids","clockface":"Clock and date","density":"ASCII lettering","intro":"Movement","spectrum":"Effects"}[key];
        if(section){const h=document.createElement('h2');h.id='section-'+key;h.textContent=section.toUpperCase();byId('controls').append(h);}
        byId('controls').append(field);
    }
    byId('close').onclick=toggle;
    byId('reset').onclick=reset;
    byId('again').onclick=replay;
    byId('defaults').onclick=()=>{for(const k in spec) setOption(k,spec[k][2]); reset();syncUI()};
    window.addEventListener('keydown',e=>{
        if(e.key==='Escape'){panel.hidden=true;canvas.focus()}
        if(e.target.matches('input[type=text]')||e.ctrlKey||e.metaKey||e.altKey||e.repeat) return;
        if(e.key.toLowerCase()==='s') {toggle(); if(panel.hidden) canvas.focus()}
        if(e.key.toLowerCase()==='r') reset();
        if(e.key.toLowerCase()==='b') blink();
        if(!panel.hidden && e.target.matches('input,select')) return;
        if(e.key==='ArrowRight'||e.key==='ArrowLeft') {e.preventDefault();keyStyle(e.key==='ArrowRight'?1:-1,e.shiftKey)}
        if(/^[0-9]$/.test(e.key)) {setOption('style',styles[(Number(e.key)+9)%10]);syncUI()}
        if(e.code==='Space'&&!e.target.matches('button,input,select')){e.preventDefault();replay()}
    });
    syncUI();
}
function pointer(e){
    if(!state.drag && e.target!==canvas && !byId('panel').hidden) return;
    const s=state;
    s.px=clamp(e.clientX*2/innerWidth-1,-1,1);
    s.py=clamp(1-e.clientY*2/innerHeight,-1,1);
    s.tx=s.px;s.ty=s.py;s.idle=0;s.glance=2.5;
    if(!s.drag)return;
    const now=performance.now(),dt=clamp((now-lastMove)/1000,.009,.080);
    const k=1.94/Math.max(330,Math.min(innerWidth,innerHeight));
    const a=e.clientX-lastX,b=lastY-e.clientY;
    s.dist+=Math.hypot(a,b);
    s.ax=clamp(s.ax+a*k,-.57,.57); s.ay=clamp(s.ay+b*k,-.43,.43);
    s.axis+=a*k*1.43;
    s.spinSpeed=mix(s.spinSpeed,clamp(a*k/dt,-4,4),.41);
    lastX=e.clientX;lastY=e.clientY;lastMove=now;
}
canvas.addEventListener('mousedown',e=>{
    if(e.button!==0)return;
    e.preventDefault();pointer(e);state.drag=true;state.dist=0;state.spinSpeed=0;
    lastX=e.clientX;lastY=e.clientY;lastMove=performance.now();
});
window.addEventListener('mousemove',pointer);
function release(){
    if(!state.drag)return;
    state.drag=false;state.spinSpeed*=Math.exp(-Math.max(0,performance.now()-lastMove-30)/60);
}
window.addEventListener('mouseup',e=>{
    if(e.button===0 && state.drag&&state.dist<6) {
        blink();
        if(values.cycle) state.changeOnClose=!manyEyes()&&!grouped()&&values.pair&&values.leftstyle!=='match'&&e.clientX<innerWidth*.5?'left':'main';
    }
    release()
});
window.addEventListener('blur',release);
window.addEventListener('resize',()=>{needsSize=true});
function mix(a,b,k){return a+(b-a)*k}
function smooth(x,start,end) {
    const a=clamp((x-start)/(end-start),0,1);return a*a*(3-2*a);
}
function advance(dt) {
    const s=state, v=values, e=dt*v.speed*.01;
    s.fieldTime=(s.fieldTime||0)+e*v.blink*.01;
    s.idle+=e;s.time+=e;s.intro+=dt;s.blink+=dt;
    if(s.changeOnClose && s.blink>=.088){
        const left=s.changeOnClose==='left';
        s.changeOnClose=false;keyStyle(1,left);
    }
    if(!lidless()&&!manyEyes() && s.intro>3.9 && v.blink>0){
        s.nextBlink-=e*v.blink*.01;
        if(s.nextBlink<=0 && s.blink>.304){
            s.blink=0;
            if(!s.repeat && Math.random()<.114){s.nextBlink=.409;s.repeat=true}
            else{s.nextBlink=2.62+Math.random()*4.33;s.repeat=false}
        }
    }
    if(s.idle>2.7 && v.idle){
        s.glance-=e;
        if(s.glance<=0) {
            if(Math.random()<.31){s.tx=s.ty=0}
            else{s.tx=(Math.random()-.50)*1.18;s.ty=(Math.random()-.55)*.93}
            s.glance=.52+Math.random()*2.85;
        }
    }else if(!v.idle){s.tx=s.px;s.ty=s.py}
    const ready=smooth(s.intro,1.86,3.32);
    const gain=v.tracking?v.sensitivity*.01:0;
    const targetX=clamp(s.tx*gain,-1.14,1.14),targetY=clamp(s.ty*gain,-1.25,1.25);
    const k=1-Math.exp(-dt*(s.idle>2.7?21:12));
    s.x=mix(s.x,ready*targetX+(1-ready)*-.13,k);
    s.y=mix(s.y,ready*targetY+(1-ready)*-.41,k);
    s.dx=mix(s.dx,s.px,1-Math.exp(-dt*6.2));s.dy=mix(s.dy,s.py,1-Math.exp(-dt*6.2));
    if(!s.drag){
        s.ax*=Math.exp(-dt*2.45);s.ay*=Math.exp(-dt*2.45);
        s.axis+=dt*s.spinSpeed;s.spinSpeed*=Math.exp(-dt*3.1);
    }
    s.tiltX=mix(s.tiltX,s.ax,1-Math.exp(-dt*13));s.tiltY=mix(s.tiltY,s.ay,1-Math.exp(-dt*13));
    const contracted=.94-.325*Math.exp(-Math.pow((s.intro-2.09)/.49,2));
    const rest=1+.067*Math.sin(s.time*1.35)+.027*Math.cos(s.time*2.03)+.17*smooth(s.idle,3.,6.);
    s.focus=mix(s.focus,mix(1.53,mix(contracted,rest,smooth(s.intro,2.24,3.91)),smooth(s.intro,1.48,2.08)),1-Math.exp(-dt*7));
}
function openAmount(s,outerDelay=0) {
    const t=s.intro;
    const twitch=.061*(smooth(t,.20,.40)-smooth(t,.4,.58));
    const peek=.39*(smooth(t,.64,1.26)-smooth(t,1.27,1.48));
    const awake=smooth(t,1.52,2.48)*(1+.073*Math.exp(-Math.pow((t-2.60)/.38,2)));
    const autoClose=1.-smooth(s.blink,0,.092)+smooth(s.blink,.119,.305);
    const narrow=(values.tracking && s.idle<3.5) ? .095*(1-smooth(s.idle,2.25,3.50))*Math.exp(-8*(s.x*s.x+s.y*s.y)):0;
    const opening=outerDelay ? smooth(t,outerDelay,outerDelay+.69) : twitch+peek+awake;
    return opening*autoClose*(1-narrow+.01*Math.sin(.91*s.time));
}
function randomSequence(seed) {
    return () => { seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; };
}
function surface(w,h) {
    const img=document.createElement('canvas');img.width=w;img.height=h;
    return img.getContext('2d',{alpha:false});
}
function buildFont(){

    const ctx=surface(256,384*6),base=values.glyphset==='custom'?values.glyphs:ramps[values.glyphset]
    gpu.lengths=new Float32Array(6)
    ctx.fillStyle='white';ctx.textAlign='center';ctx.textBaseline='middle'
    ctx.font='bold 44px Consolas, "Yu Gothic", "Segoe UI Symbol", monospace'
    ;[base||ramps.classic,values.lefttext,values.iristex,values.pupiltex,values.whitetex,values.lidtex].forEach((txt,n)=>{
      let chars=Array.from(txt.trim()||(!n?ramps.classic:'')).slice(0,64)
      gpu.lengths[n]=chars.length
      chars.forEach((ch,i)=>ctx.fillText(ch,(i%8)*32+16,384*n+48*(i>>3)+24,28))
    })
    upload(gpu.font,ctx.canvas,false);needsFont=false;
}
function program(name) {
    const p=gl.createProgram();
    for(const [kind,code] of [[gl.VERTEX_SHADER,window.EYE_SHADERS[name==='field'?'fieldVertex':'vertex']],[gl.FRAGMENT_SHADER,window.EYE_SHADERS[name]]]){
        const sh=gl.createShader(kind);
        gl.shaderSource(sh,code);gl.compileShader(sh);
        if (!gl.getShaderParameter(sh,gl.COMPILE_STATUS)) throw Error(name+' shader: '+gl.getShaderInfoLog(sh));
        gl.attachShader(p,sh); gl.deleteShader(sh);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    const loc={};
    for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){
        const name=gl.getActiveUniform(p,i).name;
        loc[name]=gl.getUniformLocation(p,name);
    }
    return {p,loc};
}
function texture(repeat=false,mip=false) {
    const id=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,id);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,mip?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    for(const param of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])
        gl.texParameteri(gl.TEXTURE_2D,param,repeat?gl.REPEAT:gl.CLAMP_TO_EDGE);
    return id;
}
function upload(tex,img,repeat) {
    gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAX_LEVEL,repeat?10:3);
    gl.generateMipmap(gl.TEXTURE_2D);
}
function target() {return {tex:texture(),fb:gl.createFramebuffer()}}
function allocate(obj,w,h) {
    obj.w=w;obj.h=h;
    gl.bindTexture(gl.TEXTURE_2D,obj.tex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    gl.bindFramebuffer(gl.FRAMEBUFFER,obj.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,obj.tex,0);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw Error('Cannot create scene buffers.');
}

function initialize(){
    const rnd=randomSequence(8619);
    gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);
    const labels=texture();gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    gpu={labels,scene:program('scene'),field:program('field'),ink:program('ink'),blur:program('blur'),
        frame:target(),temp:target(),glow:target(),font:texture(false,true),vessels:texture(false,true),
        hairs:texture(false,true),mark:texture(false,true),grain:texture(true)};
    gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,256,256,0,gl.RED,gl.UNSIGNED_BYTE,Uint8Array.from({length:65536},()=>rnd()*256));
    if(!detail)detail=window.ocularDetail();
    upload(gpu.vessels,detail.veins,false);upload(gpu.hairs,detail.lashes,false);upload(gpu.mark,detail.mark,false);
    needsSize=needsFont=true;
    message.hidden=true;
}
function resize(){
    const ratio=window.devicePixelRatio||1;
    const w=canvas.width=Math.max(1,Math.round(innerWidth*ratio));
    const h=canvas.height=Math.max(1,Math.round(innerHeight*ratio));
    const line=Math.max(8.0,11.5*Math.pow(Math.min(h,w*.66)/1080,.45)*100/values.density);
    gpu.cols=Math.max(1,Math.floor(w/Math.round(line*.60)));
    gpu.rows=Math.max(1,Math.floor(h/Math.round(line)));
    // Small eyes need extra samples for the lettering. ASCII density still
    // controls the size and number of the glyphs in the final pass.
    const sampling=grouped()?clamp(334/Math.min(gpu.rows*2,gpu.cols*1.21),1,3):1;
    allocate(gpu.frame,Math.round(2*gpu.cols*sampling),Math.round(2*gpu.rows*sampling));
    allocate(gpu.temp,gpu.cols,gpu.rows);
    allocate(gpu.glow,gpu.cols,gpu.rows);
    fieldLayout(w/h);
    needsSize=false;
}
function begin(prog,buffer,textures) {
    gl.bindFramebuffer(gl.FRAMEBUFFER,buffer?buffer.fb:null);
    gl.viewport(0,0,buffer?buffer.w:canvas.width,buffer?buffer.h:canvas.height);
    gl.useProgram(prog.p);
    let unit=0;
    for(const name in textures) {
        gl.activeTexture(gl.TEXTURE0+unit);
        gl.bindTexture(gl.TEXTURE_2D,textures[name]);
        gl.uniform1i(prog.loc[name],unit++);
    }
    return prog.loc;
}
function draw() {gl.drawArrays(gl.TRIANGLES,0,3)}
// Each entry gives center (from top left), half-width and tilt in radians.
// Keep a deterministic composition across blinks, reloads and density changes.
let fieldSeed=Math.floor(Math.random()*4294967296)
function fieldLayout(aspect){
 const rand=randomSequence(fieldSeed),n=Math.round(values.population),eyes=[]
 // Pack in height units, leaving room for the eyelids and tilted corners.
 const base=Math.min(.43*aspect,.64,.446*Math.sqrt(aspect/n))
 for(let i=0;i<n;i++){
   let r=base*(1+values.variety*.01*(rand()-.51)*.95)
   let best=null,score=-Infinity
   for(let trial=0;trial<340;trial++){
     const x=r*1.04+rand()*(aspect-2.08*r),y=.65*r+rand()*(1-1.30*r)
     let clearance=2
     for(const o of eyes)clearance=Math.min(clearance,Math.hypot(x-o.x,(y-o.y)*1.65)/(r+o.r))
     const merit=Math.min(1.06,clearance)+rand()*.12
     if(merit>score){best={x,y,clearance};score=merit}
     if(clearance>1.01&&trial>1)break
   }
   const {x,y,clearance}=best
   if(clearance<1)r*=Math.max(.49,2*clearance-1)
   eyes.push({x,y,r,a:(rand()-.5)*.58})
 }
 let data=new Float32Array(33*4),offset=+values.giant
 if(offset)data.set([.5,.5,Math.min(.41*aspect,.60),0])
 eyes.forEach(({x,y,r,a},i)=>data.set([x/aspect,y,r,a],4*(i+offset)))
 gpu.places=data;gpu.eyeCount=n+offset
}

function drawField(g,s,v,aspect) {
    const u=begin(g.field,g.frame,{grain:g.grain});
    gl.clearColor(0,0,0,1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform4fv(u['places[0]'],g.places);
    gl.uniform1f(u.aspect,aspect);
    gl.uniform1f(u.clock,s.time);
    gl.uniform1f(u.age,s.intro);
    gl.uniform4f(u.flags,+v.rainbow,+v.retreat,+v.emerge,+v.syncblink)
    gl.uniform3f(u.pointer,s.px*.5+.5,s.py*.5+.5,+v.giant)
    gl.uniform1f(u.beat,v.blink>0?(s.fieldTime||0):-1);
    gl.uniform1f(u.closure,s.blink);
    gl.uniform2f(u.lookAt,s.x,s.y);
    gl.uniform2f(u.lightPos,v.lightfollow?s.dx:0,v.lightfollow?s.dy:0);
    gl.uniform2f(u.tilt,s.tiltX,s.tiltY);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,g.eyeCount);
}
const dial=byId('dial'),pen=dial.getContext('2d'),bands=new Float32Array(32)
if(window.wallpaperRegisterAudioListener)window.wallpaperRegisterAudioListener(a=>{
 for(let i=0;i<32;i++)bands[i]=mix(bands[i],Math.min(1,((a[i]||0)+(a[i+64]||0))*1.4),.42)
})
function overlay(s,v,w,h){
 const active=v.clockface||v.daystamp||v.spectrum||v.blinktext;dial.hidden=true;if(!active)return 0;
 const factor=Math.min(1,1920/w,1440/h);w=Math.round(w*factor);h=Math.round(h*factor);if(dial.width!==w||dial.height!==h){dial.width=w;dial.height=h}
 pen.clearRect(0,0,w,h)
 if(!v.clockface&&!v.daystamp&&!v.spectrum&&!v.blinktext)return
 let now=new Date(),pair=v.pair&&!grouped()&&!manyEyes(),unit=pair?Math.min(Math.min(.56*h,.197*w)*v.scale/100,.224*w):Math.min(.708*h,.373*w)*v.scale/100
 let r=grouped()||manyEyes()?.195*h:.399*unit*v.size/100
 pen.textAlign='center';pen.textBaseline='middle';pen.fillStyle='#fff5bc';pen.strokeStyle='#000';pen.lineWidth=3;pen.lineJoin='round'
 function arc(text,radius,angle,step,size){
 pen.font='bold '+size+'px Consolas,monospace'
 Array.from(text).forEach((ch,i)=>{let a=angle+step*(i-(text.length-1)/2);pen.save();pen.rotate(a);pen.translate(0,-radius);if(step<0)pen.rotate(Math.PI);pen.strokeText(ch,0,0);pen.fillText(ch,0,0);pen.restore()})
 }
 let show=!lidless()&&v.blinktext&&s.blink<.40
 if(show){pen.font='bold '+Math.min(h*.05,w/(v.blinktext.length*.75))+'px Consolas,monospace';pen.strokeText(v.blinktext,w/2,h/2);pen.fillText(v.blinktext,w/2,h/2);return 2}
 pen.globalAlpha=lidless()?1:clamp(openAmount(s),0,1)
 let anchors=pair?[.253,.747]:[.5],cy=h/2
 if(creature()){
   let f=Math.min(.43*h,.232*w)*v.scale/100,a=v.style==='golb'?1.03:v.style==='lich'?.87:.527
   anchors=[.5-f*a/w,.5+f*a/w];cy-=f*(v.style==='golb'?.44:v.style==='lich'?.025:-.063);unit=f;r=f*(v.style==='lich'?.56:.44)
 }else if(grouped()){
   unit=Math.min(Math.min(.17*h,.161*w)*v.scale/100,Math.min(.188*h,.168*w))
   anchors=[.5-1.84*unit/w,.5+1.84*unit/w];r=.45*unit*v.size/100
 }else if(manyEyes()){
   let best=+v.giant*4
   for(let i=best;i<gpu.eyeCount*4;i+=4)if(gpu.places[i+2]>gpu.places[best+2])best=i
   anchors=[gpu.places[best]];cy=(1-gpu.places[best+1])*h
   unit=gpu.places[best+2]*h;r=.45*unit
 }
 for(const k of anchors){
 pen.save();pen.translate(k*w+(grouped()||manyEyes()?0:clamp(s.x*.41,-.33,.33)*unit),cy-(grouped()||manyEyes()?0:clamp(s.y*.14,-.13,.13)*unit))
 let size=clamp(r*.115,Math.min(9,.115*unit),30);let arcR=Math.min(.61*r,unit*(v.form==="sleepy"?.13:.20))
 pen.fillStyle=toHex(v.timecolor);if(v.clockface)arc(now.toTimeString().slice(0,8),arcR,0,size*.67/arcR,size)
 pen.fillStyle=toHex(v.datecolor);if(v.daystamp)arc(now.toLocaleDateString('en-CA'),arcR,Math.PI,-size*.55/arcR,size*.8)
 pen.fillStyle="#fff5bc";if(v.spectrum)for(let i=0;i<64;i++){let a=bands[Math.abs(i-32)%32];if(a>.002)arc(a>.36?'#':'+',r*(.36+.25*a),i*Math.PI/32,0,size*.72)}
 pen.restore()
 }
 return 1
}
function render(){
    if(needsSize) resize();
    if(needsFont) buildFont();
    const g=gpu,s=state,v=values;
    g.hasDrawn=true;
    const w=canvas.width,h=canvas.height;
    const many=manyEyes();
    let u;
    if(many)drawField(g,s,v,w/h);
    else drawStandard(g,s,v,w/h);
    if(v.bloom) {
        u=begin(g.blur,g.temp,{source:g.frame.tex});
        gl.uniform2f(u.resolution,g.cols,g.rows);
        gl.uniform2f(u.delta,1.78/g.cols,0);draw();
        u=begin(g.blur,g.glow,{source:g.temp.tex});
        gl.uniform2f(u.delta,0,1.08/g.rows);draw();
    }
    let mode=overlay(s,v,w,h)
    if(mode){gl.bindTexture(gl.TEXTURE_2D,g.labels);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,dial)}
    u=begin(g.ink,null,{labels:g.labels,scene:g.frame.tex,atlas:g.font,glow:g.glow.tex});
    gl.uniform2f(u.resolution,w,h);gl.uniform2f(u.cells,g.cols,g.rows);gl.uniform1f(u.labelMode,mode||0);
    gl.uniform1fv(u['lengths[0]'],g.lengths);gl.uniform4f(u.fx,+v.scramble,+v.matrix,+v.pulse,+(!many&&!grouped()&&v.pair));gl.uniform1f(u.clock,s.time);
    const irisCells=Math.min(g.rows*.17,g.cols*.0966)*v.scale*.01;
    gl.uniform1f(u.sealDetail,grouped() ? .34+.62*(1-smooth(irisCells,6,29)):0);
    gl.uniform1f(u.brightness,v.brightness*.01);
    gl.uniform1f(u.bloom,+v.bloom);gl.uniform1f(u.crt,+(v.scanlines));gl.uniform1f(u.glitch,+(v.glitch));draw();
}

function drawStandard(g,s,v,aspect){
    const mode=shaderIds.indexOf(v.style);
    const six=grouped();
    const match=six||v.leftstyle==='match';
    const leftMode=match?mode:shaderIds.indexOf(v.leftstyle);
    const eyes=v.hue?rgb(v.iris):window.IRIS_COLORS[mode];
    const leftEyes=!six&&v.second?rgb(v.leftcolor):match?eyes:window.IRIS_COLORS[leftMode];
    const dither=v.idle?.0045:0;
    let u=begin(g.scene,g.frame,{grain:g.grain,vessels:g.vessels,hairs:g.hairs,emblem:g.mark});
    gl.uniform2f(u.viewport,g.frame.w,g.frame.h);
    gl.uniform2f(u.lookAt,s.x+dither*Math.cos(s.time*12),s.y+dither*Math.sin(s.time*17));
    gl.uniform2f(u.lightPos,v.lightfollow?s.dx:0,v.lightfollow?s.dy:0);
    gl.uniform2f(u.tilt,s.tiltX,s.tiltY);
    let skin=v.skin==='custom'?rgb(v.skincolor):skinTones[v.skin]
    gl.uniform4fv(u.complexion,skin&&!six?[...skin,1]:[0,0,0,0])
    gl.uniform3fv(u.irisColor,eyes);gl.uniform3fv(u.otherColor,leftEyes);
    gl.uniform1i(u.pair,+(six||v.pair));gl.uniform1i(u.mainDesign,mode);gl.uniform1i(u.leftDesign,leftMode);
    gl.uniform1i(u.form,forms.indexOf(v.form));gl.uniform1i(u.condition,conditions.indexOf(v.look));
    gl.uniform1f(u.aspect,aspect);gl.uniform1f(u.clock,s.time);
    if(allSix()) gl.uniform2f(u.outerOpening,openAmount(s,1.89),openAmount(s,2.30));
    gl.uniform1f(u.opening,openAmount(s));gl.uniform1f(u.dilation,s.focus);
    gl.uniform1f(u.axis,s.axis);gl.uniform1f(u.spinning,+v.spin);
    gl.uniform1f(u.irisSize,v.size*.01);gl.uniform1f(u.pupilSize,v.pupil*.01);
    gl.uniform1f(u.scale,v.scale*.01);gl.uniform1f(u.lashAmount,v.lashes*.01);
    gl.uniform1f(u.veinAmount,v.veins*.01);gl.uniform1f(u.lidAmount,v.lid*.01);
    gl.uniform1f(u.singleSide,v.side==='left'?-1:1);gl.uniform1f(u.intro,.16+.84*smooth(s.intro,0,1.15));
    draw();
}
function fail(error) {
    message.hidden=false;
    message.textContent='Oculus needs WebGL 2. Enable graphics acceleration and reopen the wallpaper.\n\n'+error.message;
    console.error(error);
}
function schedule(){
    if(!request && !paused && !document.hidden && gl && !gl.isContextLost()) request=requestAnimationFrame(tick);
}
function tick(now){
    request=0;
    if(paused || document.hidden || gl.isContextLost()) return;
    if(now+.65>=deadline) {
        const step=1000/fps;
        deadline=deadline===0||now-deadline>step?now+step:deadline+step;
        const dt=lastTime?clamp((now-lastTime)*.001,0,.16):0;
        lastTime=now;
        advance(dt);
        try{render()} catch(e){fail(e);return}
    }
    schedule();
}
function restart() { lastTime=deadline=0;release();schedule() }
document.addEventListener('visibilitychange',restart);
window.wallpaperPropertyListener={
    applyUserProperties(props) {
        for(const key in props) if(props[key]) setOption(key,props[key].value);
        syncUI();
    },
    applyGeneralProperties(props) {
        if(Number(props.fps)>0) {fps=clamp(Number(props.fps),1,240);deadline=0}
    },
    setPaused(value){paused=Boolean(value);restart()}
};
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();release()});
canvas.addEventListener('webglcontextrestored',()=>{try{initialize();restart()}catch(e){fail(e)}});
try {
    previewPanel();
    gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false,powerPreference:'default'});
    if(!gl) throw Error('WebGL 2 context unavailable.');
    initialize();schedule();
} catch(e){fail(e)}
})();


