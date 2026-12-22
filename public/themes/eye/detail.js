// Generated once, then mapped onto the globe, moving lid margins and iris.
window.ocularDetail = function ocularDetail() {
    let seed=90817;
    function random(){ seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296 }
    const mix=(a,b,t)=>a+(b-a)*t;
    function paper(w,h) {
        const c=document.createElement('canvas'); c.width=w;c.height=h;
        const g=c.getContext('2d',{alpha:false});g.lineCap=g.lineJoin='round';
        g.fillStyle='black';g.fillRect(0,0,w,h);return g;
    }
    const g=paper(1536,1536);
    // Branching capillaries travel inward from the corners in globe space.
    function branch(x,y,ang,len,width,life,level) {
        const n=Math.max(4,Math.ceil(len/8));
        let bend=0;
        for(let i=0;i<n;i++){
            const t=i/n;
            bend=bend*.68+(random()-.5)*.58;
            let dir=ang+bend+.10*Math.sin(t*12+ang);
            const X=x+Math.cos(dir)*len/n,Y=y+Math.sin(dir)*len/n;
            g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);
            g.lineWidth=Math.max(.7,width*(1-.68*t));
            g.strokeStyle='rgba(255,255,255,'+(life*(1-.47*t))+')';g.stroke();
            if(level>0&&random()<.069&&t<.85){
                const s=(random()<.5?-1:1);
                branch(X,Y,dir+s*(.32+random()*.79),len*(.24+random()*.28),width*.54,life*.86,level-1);
            }
            x=X;y=Y;
        }
    }
    for(let i=0;i<148;i++){
        const a=i/148*Math.PI*2+(random()-.5)*.057;
        const r=678+random()*72;
        branch(768+Math.cos(a)*r,768+Math.sin(a)*r,a+Math.PI+(random()-.5)*.56,
            r-(181+random()*232),2.1+random()*7.1,.50+random()*.49,2);
    }
    const l=paper(2048,384);
    l.globalCompositeOperation='lighter';
    function lash(x,len,dir,hook,width,intensity,upper) {
        const path=t=>[x+dir*t+hook*t*t, -3+len*(t*1.17-.17*t*t)];
        let p=path(0);
        for(let i=1;i<=14;i++){
            const t=i/14, q=path(t);
            l.beginPath();l.moveTo(...p);l.lineTo(...q);
            l.lineWidth=width*(1.04-t*.98);
            l.strokeStyle='rgba('+(upper?'255,0,0,':'0,255,0,')+intensity*(1-t*.37)+')';l.stroke(); p=q;
        }
    }
    // The hair roots share each lid's curve. Longer groups grow toward the outer corner.
    for(const up of [true,false]) {
        const count=up?78:59;
        for(let i=0;i<count;i++){
            let u=(i+random()*.67)/count;
            let x=138+1842*u;
            const w=Math.pow(Math.sin(u*Math.PI),.60)*(.53+.78*u);
            const length=(up?316:204)*w*(.54+.58*random());
            const inclination=length*((u-.44)*1.64+.20+(random()-.5)*.55);
            const curl=length*((u-.36)*.57+.32*(random()-.5));
            const thickness=(up?14:8)*(.42+random()*.65);
            lash(x,length,inclination,curl,thickness,.69+random()*.3,up);
            if(up||random()>.45)lash(x-4,length*(.60+random()*.27),inclination-28,curl*.8,thickness*.67,.7,up);
        }
    }
    // Hand-built brush mark for the gold iris reference.
    const k=paper(512,512);k.globalCompositeOperation='lighter';k.strokeStyle='#f00';
    function stroke(w,...pts){
        k.lineWidth=w;k.beginPath();pts.forEach((p,i)=>i?k.lineTo(...p):k.moveTo(...p));k.stroke();
    }
    stroke(32,[231,42],[155,119],[350,102]);stroke(31,[296,55],[381,132]);
    stroke(34,[62,188],[448,167]);stroke(36,[242,130],[203,207],[145,255],[69,297]);
    stroke(35,[304,187],[363,234],[442,266]);stroke(25,[280,232],[232,265],[178,288]);
    stroke(28,[321,281],[255,324],[150,363]);stroke(32,[363,335],[317,374],[242,414],[135,450]);
    // The other two channels hold the screen-left and screen-right seals.
    // These stay legible even on systems without Japanese fonts.
    k.strokeStyle='#0f0';
    // 壱
    stroke(39,[118,114],[250,111],[402,97]);
    stroke(41,[257,47],[251,170]);
    stroke(32,[150,185],[367,171]);
    stroke(35,[80,231],[67,291]);
    stroke(33,[86,244],[250,236],[445,224],[408,280]);
    stroke(41,[185,296],[178,409],[190,437],[227,442],[328,436],[372,425],[389,379]);
    stroke(38,[336,294],[270,330],[182,353]);
    k.strokeStyle='#00f';
    // 上弦
    stroke(34,[235,29],[232,182]);
    stroke(28,[244,104],[362,91]);
    stroke(33,[91,193],[354,176],[412,177]);
    stroke(29,[88,242],[188,236],[179,305],[98,311],[84,368],[182,357],[172,434],[152,469],[106,446]);
    stroke(28,[315,218],[341,249]);
    stroke(30,[234,273],[433,259]);
    stroke(27,[324,274],[272,349],[336,340]);
    stroke(31,[387,308],[260,448],[426,426]);
    stroke(27,[392,388],[447,454]);
    return {veins:g.canvas,lashes:l.canvas,mark:k.canvas};
};
