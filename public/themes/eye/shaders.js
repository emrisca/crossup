// Analytic eye renderer. Each sample intersects a spherical globe under articulated eyelids.
// Directional fibers use unit vectors, so the angular noise has no wrapped seam.
window.EYE_SHADERS={
vertex:`#version 300 es
void main(){
    vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
    gl_Position=vec4(p*2.-1.,0.,1.);
}`,
scene:`#version 300 es
precision highp float;
precision highp int;
uniform sampler2D grain,vessels,hairs,emblem;
uniform vec2 viewport,lookAt,lightPos,tilt,outerOpening;
uniform vec4 complexion;uniform vec3 irisColor,otherColor;
uniform float aspect,clock,opening,dilation,axis,irisSize,pupilSize,scale,lashAmount,veinAmount,lidAmount,singleSide,spinning,intro;
uniform int mainDesign,leftDesign,form,condition;
int design;
uniform bool pair;
out vec4 frag;
const float TAU=6.28318530718;
float sat(float x){return clamp(x,0.,1.);}
float sq(float x){return x*x;}
mat2 rot(float t){ float c=cos(t),s=sin(t);return mat2(c,s,-s,c);}
float noise(vec2 p){
    vec2 i=floor(p),f=fract(p);
    return textureLod(grain,(i+f*f*(3.-2.*f)+.5)/256.,0.).r;
}
float fuzz(vec2 p){return .48*noise(p)+.27*noise(p*2.18+13.)+.16*noise(p*5.01)+.09*noise(p*11.84);}
float line(float d,float r,float w){return 1.-smoothstep(r-w,r+w,abs(d));}
float disk(vec2 q,float r,float w){return 1.-smoothstep(r-w,r+w,length(q));}
float band(float r,float t,float w){return line(r-t,w,.011);}
float hook(vec2 q,float dist,float phase,float s) {
    // A repeated curved comma with the tip tangent to the ring.
    float a=atan(q.y,q.x+.000001)-phase;
    float k=TAU/3.;
    a=mod(a+k*.5,k)-k*.5;
    vec2 v=(vec2(cos(a),sin(a))*length(q)-vec2(dist,0.))/s;
    float dotShape=disk(v,.112,.012);
    float outer=disk(v-vec2(-.076,.052),.194,.012);
    float inner=disk(v-vec2(-.149,.016),.175,.012);
    float tail=outer*(1.-inner)*smoothstep(-.078,.014,v.y);
    return max(dotShape,tail);
}
// Full arrangements in height-normalized coordinates. Mirror geometry only.
vec4 creature(vec2 screen,vec3 tone){
 float side=screen.x<0.?-1.:1.;
 vec2 p=rot(-tilt.x*.078)*screen/(min(.43,.232*aspect)*scale);
 p.x=abs(p.x);
 vec2 gaze=vec2(lookAt.x*side,lookAt.y);
 vec2 light=vec2(lightPos.x*side,lightPos.y);
 float zone=.95;
 vec3 c=vec3(0.);
 if(mainDesign==18){
    vec2 a=(p-vec2(1.03,.44))/.418,b=(p-vec2(.62,-.45))/.382;
    vec2 q=length(a)<length(b)?a:b;
    float d=length(q);
    q.y/=max(.001,opening);
    float r=length(q);
    c=vec3(.59,.045,.024)*(.39+.38*noise(p*3.))*(1.-smoothstep(.93,1.75,d));
    vec3 gold=vec3(.94,.61,.218)*(.78+.16*q.y);
    gold+=vec3(.18,.22,.12)*disk(q-vec2(.09,.12),.86,.05);
    vec2 pupil=q-gaze*.29;
    float ir=length(pupil)/clamp(irisSize*.78+.22,.73,1.3);
    gold=mix(gold,vec3(1.,.97,.72),1.-smoothstep(.436,.48,ir));
    gold=mix(gold,tone,1.-smoothstep(.325,.376,ir));
    gold+=vec3(1.2)*disk(q-vec2(.41*side,.51)-light*.08,.196,.037);
    c*=smoothstep(.99,1.14,r);
    c+=gold*(1.-smoothstep(.92,.98,r));
    if(r<.94)zone=ir<.37?.55:.75;
 }else if(mainDesign==19){
    vec2 q=(p-vec2(.87,.025))/vec2(.701,.671);
    float r=length(q)+.035*sin(q.x*3.+q.y)+.022*sin(5.*q.x-2.*q.y);
    float f=fuzz(p*16.);
    vec3 bone=vec3(.59,.871,.93)*(.61+.37*f+.115*q.y);
    float crack=band(r,1.12,.017)*smoothstep(-.24,.42,sin(5.*atan(q.y,q.x)+2.));
    bone*=1.-.93*crack;
    c=bone*smoothstep(.99,1.046,r)*(1.-smoothstep(1.16,1.58,r));
    c+=vec3(.11,.245,.18)*band(r,1.44,.16)*f;
    vec2 dotPos=q-gaze*.49;
    float d=length(dotPos);
    c+=tone*(disk(dotPos,.164*clamp(pupilSize,.67,1.55),.018)+.113*exp(-sq(d/.3)));
    if(r<1.)zone=d<.17?.35:.55;
 }else{
    // Four bilateral pairs: principal, lateral, rear lateral and posterior.
    vec2 q=(p-vec2(.527,-.063))/.49;
    vec2 b=(p-vec2(1.266,.143))/.267;
    vec2 h=(p-vec2(1.698,.337))/.19;
    vec2 k=(p-vec2(1.043,.636))/.158;
    if(length(b)<length(q))q=b;
    if(length(h)<length(q))q=h;
    if(length(k)<length(q))q=k;
    float r=length(q),ang=atan(q.y,q.x);
    float fiber=noise(vec2(ang*72.+r*2.,r*3.));
    vec3 rim=mix(vec3(.37,.092,.018),vec3(1.,.69,.32),fiber*fiber);
    vec3 fur=mix(rim,vec3(.92,.84,.7),smoothstep(1.11,1.68,r));
    c=fur*(.23+.74*fiber)*smoothstep(.938,1.07,r)*(1.-smoothstep(1.1,1.64,r));
    vec2 lens=q-gaze*.068;
    float d=length(lens);
    vec3 glass=vec3(.009,.005,.012)+tone*.47*pow(sat(d),4.);
    glass+=vec3(.68,.243,.054)*band(d,.79,.105)*smoothstep(.14,.84,-q.y);
    vec2 reflection=q-light*.14;
    float crown=reflection.y+.49*sq(reflection.x);
    glass+=mix(vec3(.46,.171,.169),vec3(.67,.95,.91),smoothstep(.44,.85,crown))*smoothstep(.27,.43,crown)*(1.-smoothstep(.76,.97,r));
    glass+=vec3(.79,.92,1.)*disk(reflection-vec2(-.48*side,.48),.108,.046);
    glass+=vec3(.53,.68,.77)*band(r,.916,.021)*smoothstep(.05,.75,q.y);
    c+=glass*(1.-smoothstep(.927,.983,r));
    if(r<.96)zone=r<.68?.55:.35;
 }
 return vec4(c*intro,zone);
}

vec3 pattern(vec2 q,vec3 pigment,float pupil,float offset) {
    float r=length(q);
    vec2 u=q/max(.0001,r);
    float t=(r-pupil)/max(.001,1.-pupil);
    float angle=(mainDesign==16&&design==14?.045*sin(axis):axis)+spinning*(.055*sin(clock*.37)+((design==3||design==5)?.072*clock:.0));
    vec2 v=rot(-angle)*q;
    vec2 a=rot(-angle)*u;
    if(design==17){
        float theta=atan(v.y,v.x);
        vec3 steel=vec3(.55,.69,.78);
        float brushed=.53+.27*cos(theta*2.-1.)+.12*sin(r*164.);
        float gear=step(.16,cos(theta*24.));
        vec3 metal=steel*brushed*(.075+.96*gear);
        metal+=steel*(band(r,.97,.018)+band(r,.82,.016));
        metal+=pigment*band(r,.75,.024)*(.38+.83*step(-.78,cos(10.*theta)));
        float blade=theta*.95493+.42*sin(clock*.59)*spinning+r*1.25;
        float seam=smoothstep(.05,.24,fract(blade));
        vec3 blades=steel*(.11+.51*fract(blade))*seam;
        float lens=clamp(.29+.52*pupil,.36,.57);
        float d=r/lens;
        vec3 glass=vec3(.002,.004,.01)+pigment*(.27+.21*cos(3.*theta+1.))*smoothstep(.41,.89,d);
        glass+=pigment*(1.05*band(d,.91,.074)+.44*band(d,.54,.05));
        glass+=vec3(.74,.39,1.)*.76*exp(-130.*dot(v/lens-vec2(.32,-.28),v/lens-vec2(.32,-.28)));
        glass+=vec3(.76,.94,1.)*exp(-48.*dot(v/lens+vec2(.31,-.39),v/lens+vec2(.31,-.39)));
        blades+=vec3(1.,.47,.08)*band(r,.657,.022)*step(.56,cos(12.*theta));return mix(mix(glass,blades,smoothstep(.96,1.04,d)),metal,smoothstep(.68,.71,r));
    }

    float ridgeA=noise(a*27.+vec2(t*2.,t*.56)+offset);
    float ridgeB=noise(a*68.+vec2(t*1.4,t*3.23)+offset);
    float ridgeC=noise(a*139.+2.1*t+offset);
    float primary=noise(a*9.+t*1.16+offset);
    float fiber=.33*ridgeA+.29*ridgeB+.26*ridgeC+.12*primary;
    float lattice=fuzz(v*10.+primary*1.7);
    float collarette=t-.31-.15*(ridgeA-.5)-.29*(primary-.5);
    float inner=1.-smoothstep(.11,.46,t+.18*(primary-.5));
    float ciliary=exp(-30.*abs(collarette))*(.32+.68*ridgeB);
    float radial=.20+.26*lattice+.87*smoothstep(.27,.78,fiber)+.30*ridgeB;
    float ripple=.89+.11*sin(88.*t+7.*lattice+4.*primary);
    vec3 iris=pigment;
    vec3 innerTone=vec3(1.,.585,.198);
    if(design==1)innerTone=vec3(.79,1.,.29);
    if(design==2)innerTone=vec3(.73,1.,1.);
    if(design==9)innerTone=vec3(.97,.57,.04);
    if(design==11)innerTone=vec3(1.,.155,.1);
    if(design==12)innerTone=vec3(.85);
    vec3 fiberColor=mix(iris,innerTone,inner*(.52+.42*ridgeA));
    float edge=1.-smoothstep(.785,.997,r+.038*(ridgeB-.5));
    vec3 c=fiberColor*radial*(.60+.51*edge)*ripple;
    c+=vec3(.96,.94,.84)*(.56*ciliary+.27*smoothstep(.68,.84,fiber));
    c*=.51+.61*smoothstep(-.04,.33,t);
    c*=.19+.81*edge;
    float mask=1.-smoothstep(pupil-.012,pupil+.018,r);
    if(design==2) {
        float pockets=noise(a*17.+lattice*2.);
        c=mix(pigment,vec3(.20,.99,1.),.24-.17*a.y)*(.42+fiber*1.36);
        c+=vec3(.56,.97,1.)*smoothstep(.57,.90,pockets)*(.37+ridgeB*.94);
        c+=vec3(.47,.66,1.)*band(r,.735,.013);
        c*=.19+.87*edge;
        c*=.30+.97*smoothstep(-.64,.44,-q.y+.23*(ridgeB-.5));
        c+=vec3(.42,.62,.90)*exp(-sq((r-.491)/.045))*(.41+.59*pockets);
        mask=1.-smoothstep(pupil*.83,pupil*.83+.02,r);
    }
    if(design==3) {
        c=pigment*(.74+.41*fiber+.18*max(0.,-v.y));
        c*=1.-.66*band(r,.635,.016);
        c*=1.-.88*smoothstep(.86,.98,r);
        mask=max(1.-smoothstep(pupil*.74,pupil*.74+.021,r),hook(q,.635,angle*2.+.42,1.24));
    }
    if(design==4||design==5){
        c=pigment*(.82+.115*ridgeA+.076*r)+vec3(.15,.105,.17);
        float rings=max(band(r,.34,.021),max(band(r,.594,.023),band(r,.851,.022)));
        mask=max(rings,1.-smoothstep(pupil*.48,pupil*.48+.016,r));
        if(design==5){
            float ph=angle*1.65;
            mask=max(mask,hook(q,.34,ph+.39,.71));
            mask=max(mask,hook(q,.594,ph+1.48,.81));
        }
    }
    if(design==6){
        c=pigment*(.81+.12*fiber)+vec3(.13,.119,.085);
        float rings=max(band(r,.452,.048),band(r,.775,.058));
        c*=1.-.69*rings;
        mask=1.-smoothstep(pupil*.51,pupil*.51+.014,r);
    }
    if(design==7) {
        c=pigment*(.66+.4*radial)+vec3(.19,.105,0.);
        vec2 b=vec2(max(0.,abs(v.x)-.278),v.y);
        mask=disk(b,.102+.145*pupil,.017);
    }
    if(design==8){
        c=pigment*(.70+.41*radial)+vec3(.11,.04,0.);
        vec2 m=vec2(v.x,-v.y)/1.67+.5;
        mask=textureLod(emblem,clamp(m,0.,1.),0.).r;
    }
    if(design==9){
        mask=1.-smoothstep(.011,.034,abs(v.x)-pupil*.67*(1.-sq(v.y/.865)));
        mask*=1.-smoothstep(.82,.9,abs(v.y));
    }
    if(design==10) {c*=.17; mask=1.-smoothstep(.77,.815,r);}
    if(design==11) {c*=.59+.74*ridgeA;c+=pigment*.21*band(r,.78,.017);}
    if(design==13){
        // A brilliant inner annulus seen through a deep red, glassy outer iris.
        float pulse=spinning*.021*sin(1.83*clock);
        float rim=.553+.34*(pupil-.326)+pulse+.021*(primary-.5);
        float glow=exp(-sq((r-rim)/.145));
        float spark=exp(-sq((r-rim)/.048));
        float lower=smoothstep(-.65,.79,-q.y);
        vec3 ember=mix(pigment,vec3(1.,.48,.64),.46);
        c=pigment*(.19+.22*lower+.08*ridgeB);
        c+=ember*(glow*(.36+.67*fiber)+.39*spark)*(.75+.42*lower);
        c+=pigment*(.42+.23*ridgeA)*exp(-sq((r-.852)/.084))*lower;
        c*=.44+.56*smoothstep(.19,rim,r);
        c*=1.-.71*smoothstep(.82,.995,r);
        mask=1.-smoothstep(.70*pupil,1.27*pupil,r);
    }
    if(design==14||design==15){
        float ang=atan(v.y,v.x+.00001);
        float split=ang*6.+.34*sin(r*12.+3.*ang)+.31*(lattice-.5);
        float cracks=line(sin(split),.063,.039)*smoothstep(.32,.68,r);
        float rays=cos(ang*12.+.34*sin(4.*ang));
        c=mix(pigment,vec3(1.,.984,.78),.10+.44*ridgeA);
        c*=.855+.29*fiber+.24*ridgeC+.11*rays;
        if(mainDesign==16)c*=mix(vec3(1.,1.06,1.13),vec3(1.,.82,.55),smoothstep(.48,1.,r));
        c=mix(c,pigment*(.54+.52*ridgeB),smoothstep(.62,.97,r));
        c+=vec3(.22,.106,.02)*band(r,.84,.031);
        if(design==14){
            vec2 uv=clamp(vec2(v.x,-v.y)/1.68+.5,0.,1.);
            vec2 seals=textureLod(emblem,uv,1.).gb;
            mask=max(offset>0.?seals.r:seals.g,cracks*smoothstep(.72,1.,r));
        }else{
            float a8=ang*4.+.12*sin(ang*3.)+.28*sin(10.*r+ang*4.);
            float ribs=line(sin(a8),mainDesign==16?.199:.118,.053);
            float center=pupil*.68+.017*sin(ang*8.);
            mask=max(1.-smoothstep(center,center+.032,r),ribs);
            c*=.82+.27*smoothstep(.06,.45,abs(sin(a8)));
        }
    }
    vec3 shadow=vec3(.002,.004,.009);
    if(design==6)shadow=vec3(.23,.008,.018);
    c*=1.-.84*smoothstep(.917,1.,r);
    return mix(c,shadow,sat(mask));
}
void main(){
    // Project all six sockets onto one face. The paired rows tilt in opposite
    // directions while the center lettering and the gaze stay in screen space.
    bool six=mainDesign==16;
    float side=pair?(gl_FragCoord.x<viewport.x*.5?-1.:1.):singleSide;
    bool leftEye=pair&&side<0.;
    design=leftEye?leftDesign:mainDesign;
    vec3 tone=leftEye?otherColor:irisColor;
    vec2 p=gl_FragCoord.xy/viewport-.5;
    p.x*=aspect;
    if(mainDesign>=18&&mainDesign<=20){frag=creature(p,tone);return;}
    vec2 g=lookAt*vec2(side,1.);
    vec2 lamp=lightPos*vec2(side,1.);
    vec2 turn=tilt*vec2(side,1.);
    float incline=0.,opened=opening;
    float row=0.;
    if(six){
        float width=min(.17,.161*aspect);
        float zoom=min(width*scale,min(.188,.168*aspect));
        vec2 face=rot(-tilt.x*.087)*(p/zoom);
        face/=max(.86,1.+dot(tilt,face)*.046);
        face/=max(vec2(.84),cos(tilt*.85));
        face.x*=side;
        vec2 upper=rot(-.723)*(face-vec2(1.46,1.70));
        vec2 middle=rot(-.365)*(face-vec2(1.84,0.))/1.035;
        vec2 lower=rot(.663)*(face-vec2(1.695,-1.76))/.951;
        // Select by elliptical distance to avoid straight cuts across tilted lids.
        vec2 weight=vec2(1.,2.94);
        float a=dot(upper*weight,upper),b=dot(middle*weight,middle),c=dot(lower*weight,lower);
        if(a<b&&a<c){
            row=1.;p=upper;incline=.723;opened=outerOpening.x;design=15;
        }else if(c<b){
            row=-1.;p=lower;incline=-.663;opened=outerOpening.y;design=15;
        }else{
            p=middle;incline=.365;design=14;
        }
        g=rot(-incline)*g;
        lamp=rot(-incline)*lamp;
        turn=rot(-incline)*turn;
    }else{
        float halfSize=pair?min(.56,.197*aspect):min(.708,.373*aspect);
        if(pair)p.x-=side*.247*aspect;
        p/=pair?min(halfSize*scale,.224*aspect):halfSize*scale;
        p.x*=side;
        p=rot(-turn.x*.16)*p;
        p/=max(.62,1.+dot(turn,p)*.25);
        p/=max(vec2(.71),cos(turn));
    }
    if(abs(p.x)>1.41 || abs(p.y)>.99){frag=vec4(0.,0.,0.,1.);return;}
    bool graphic=design==3||design==4||design==5||design==6||design==7||design==8||design>=13;
    bool sharp=form==3||(form==0&&graphic);
    float wide=form==2?1.23:(form==4?.74:(form==0&&design==10?1.07:1.));
    float x=clamp(p.x,-1.,1.);
    float dx=max(0.,abs(p.x)-1.);
    float w=max(0.,1.-x*x);
    float arch=pow(w,sharp?.77:.72);
    float floorArc=pow(w,sharp?.94:.81);
    if(six && form==0){
        arch=pow(w,1.025);
        floorArc=pow(w,.88);
    }
    float slope=sharp?.16:.051;
    if(sharp&&design>=13) slope=design==13?.208:.276;
    if(six) slope=sharp?.026:0.;
    float duct=exp(-sq((x+.87)/.10));
    float stress=condition==2?1.:0.;
    float top=wide*arch*(.423-.04*x-.012*sin(x*4.))+
              arch*(.116*g.y-.027*abs(g.x)-.075*stress);
    float bottom=wide*floorArc*(-.339-.055*x)+floorArc*(.078*g.y+.032*stress)-.042*duct;
    if(sharp){top+=.041*arch*x;bottom-=.03*floorArc;}
    if(form==0 && design>=13){
        top+=arch*(design==13?.004:.039);
        bottom-=floorArc*(design==13?.009:.06);
    }
    if(six){
        float extra=(row==0.?.056:.081)*wide;
        top+=extra*arch;
        bottom-=extra*floorArc;
    }
    if(design==21){top=.422*arch-.044*x*arch;bottom=-.191*floorArc-.046*x*floorArc;}
    if(design==6){top*=.80;bottom*=.92;}
    float seam=-.122*floorArc-.015*duct;
    float y=p.y-slope*x;
    float upper=mix(seam,top,opened),lower=mix(seam,bottom,opened);
    float above=y-upper,below=lower-y;
    float inside=min(-above,-below);
    float outer=length(vec2(dx,max(0.,-inside)));
    float grainy=fuzz(27.*p+side);
    float skintex=noise(122.*p);
    float fadeX=1.-smoothstep(.76,1.22,abs(p.x));
    float crease=above-(.072+.104*arch)*(.63+.37*opened);
    float edgeU=abs(above);
    float edgeL=abs(below);
    float val=.032+.025*grainy+.021*skintex;
    val+=.244*exp(-sq((above-.060)/.077))*(.44+.56*arch);
    val+=.134*exp(-sq((below-.079)/.117))*(.56+.44*arch);
    val+=.128*exp(-sq((crease-.061)/.088));
    val*=1.-.91*exp(-sq(crease/.021));
    val*=1.-.55*exp(-sq((below-.15-.034*arch)/.027));
    val+=.346*line(edgeL-.019,.007,.006)*opened;
    val+=.19*line(edgeU-.033,.006,.005)*(1.-opened);
    val*=1.-.96*exp(-sq(edgeU/.032));
    val*=1.-.75*exp(-sq(edgeL/.012));
    val*=fadeX*exp(-sq(outer/.366))*(.55+.46*grainy+.24*skintex);
    vec3 skinColor=mix(vec3(.49,.573,.714),vec3(.83,.70,.627),.20+.21*noise(8.*p));
    if(design==12)skinColor=vec3(.79);
    if(graphic)skinColor=mix(skinColor,design>=14&&design<=15?vec3(.78,.128,.1):tone,.26);
    if(condition==2)skinColor=mix(skinColor,vec3(.79,.24,.275),.29);
    if(complexion.a>.5){
        skinColor=complexion.rgb;
        val=.78*val+(.21+.16*grainy)*fadeX*exp(-sq(outer/.42));
    }else if(design==21)val*=.018;
    float zone=.95;vec3 color=skinColor*val*lidAmount*(graphic?1.11:1.71);
    // Hair textures are parameterized by their attachment along the moving lid.
    vec2 hairUV=vec2(p.x*.5+.5,above/(.275+.046*opened));
    vec2 smallUV=vec2(hairUV.x,below/.249);
    float hair=0.,base=0.;
    if(hairUV.y>=0.&&hairUV.y<1.&&abs(p.x)<1.){
        hair=textureLod(hairs,hairUV,.43).r;
        base=textureLod(hairs,hairUV+vec2(.003,.006),.65).r;
    }
    if(smallUV.y>=0.&&smallUV.y<1.&&abs(p.x)<1.){
        hair=max(hair,textureLod(hairs,smallUV,.52).g*.75);
        base=max(base,textureLod(hairs,smallUV+vec2(.003,.006),.7).g*.65);
    }
    color+=skinColor*(.42+.70*skintex)*lashAmount*base*.62;
    color=mix(color,max(vec3(.004),skinColor*pow(outer*2.,1.3)*1.1),sat(hair*lashAmount));
    if(design==10)color*=.19;
    if(six){
        // Fade the shadow and lashes at the socket edge, leaving the aperture intact.
        float distanceToRim=length(p*vec2(1.,1.72));
        color*=1.-smoothstep(.91,1.27,distanceToRim);
        color*=vec3(1.51,.71,.57);
    }
    float aperture=(1.-smoothstep(.994,1.004,abs(p.x)))*smoothstep(-.004,.004,inside)*smoothstep(.002,.038,opened);
    if(aperture>0.){
        // Solve the front hit on the sclera, then express it in the rotating iris frame.
        vec2 hit=vec2(p.x,p.y-.012);
        const float R=1.035;
        vec3 n=vec3(hit,sqrt(max(0.,R*R-dot(hit,hit))))/R;
        vec2 shift=vec2(.439*g.x,.247*g.y)+.11*turn;
        if(six)shift=vec2(.266,.195)*g+.053*turn+rot(-incline)*vec2(-.014,-row*.018);
        else if(pair)shift.x-=.027;
        float irisRadius=.399*irisSize;
        if(design==4||design==5)irisRadius*=1.41;
        if(design==21)irisRadius*=1.21;
        if(design==17)irisRadius*=1.14;
        if(design==13)irisRadius*=1.125;
        if(design==14||design==15)irisRadius*=.947;
        if(design==10)irisRadius*=.94;
        if(six)irisRadius=irisSize*(row==0.?.489:.471);
        vec3 forward=normalize(vec3(shift,1.));
        vec3 right=normalize(cross(vec3(0.,1.,0.),forward));
        vec3 up=cross(forward,right);
        vec2 xy=vec2(dot(n,right),dot(n,up))*R;
        vec2 q=xy/irisRadius;
        // Refraction near the dome of the cornea offsets the recessed iris.
        q+=shift*.114*(1.-smoothstep(.55,1.05,length(q)));
        float r=length(q);
        float irisMask=(1.-smoothstep(.976,1.013,r))*smoothstep(.1,.5,dot(n,forward));
        float irisFuzz=fuzz(xy*7.);
        float pink=smoothstep(.37,.965,abs(p.x));
        float redness=condition==1?1.:condition==2?.59:condition==5?.70:.11;
        if(design==11)redness=max(redness,.79);
        vec2 veinUV=xy*vec2(.458,-.458)+.5;
        float vein=textureLod(vessels,clamp(veinUV,.002,.998),.42).r;
        vein*=veinAmount*(.33+.67*smoothstep(.61,1.52,r));
        
        vec3 sclera=mix(vec3(.83,.886,.97),vec3(.94,.676,.654),pink*.74);
        if(condition==3)sclera=mix(vec3(.99,.848,.398),vec3(.815,.584,.245),pink);
        if(condition==5)sclera=vec3(.021,.029,.05)+.025*irisFuzz;
        if(design==10&&condition==0)sclera=vec3(.482,.49,.54);
        sclera=mix(sclera,vec3(.908,.188,.19),redness*(.045+.29*pink+.11*irisFuzz));
        if(condition==5)sclera*=.25;
        vec3 vessel=condition==5?vec3(.72,.045,.061):vec3(.57,.013,.033);
        sclera=mix(sclera,vessel,sat(vein*(.195+redness*2.17)));
        float tear=(1.-smoothstep(-.936,-.782,p.x-.043*sin(y*26.)))*smoothstep(.035,.11,opened);
        sclera=mix(sclera,vec3(.72,.29,.28)*(.39+.9*irisFuzz),tear);
        vec3 illumination=normalize(vec3(-.42*side+.49*lamp.x,.52+.33*lamp.y,1.18));
        float bevel=max(0.,dot(n,illumination));
        float body=.228+.527*bevel+.205*n.z;
        body*=1.-.28*pink;
        body*=.94+.082*irisFuzz;
        sclera*=body;
        sclera.r+=.265*redness*sat(vein*1.75);
        sclera*=1.-.27*exp(-sq((r-1.)/.081));
        float pupil=clamp(.326*pupilSize*dilation,.123,.754);
        if(design==13 && condition!=5){
            float heat=exp(-2.55*abs(r-1.));
            sclera=mix(sclera,vec3(.37,.35,.63),.30);
            sclera+=tone*(.31*heat+.115*exp(-sq((r-1.1)/.45)));
            sclera.gb*=1.-.22*heat;
        }
        if((design==14||design==15)&&condition!=5){
            // Warped radial fractures break the crimson sclera into glowing facets.
            float angle=atan(xy.y,xy.x+.00001);
            float a=angle*10.+1.31*irisFuzz+.69*sin(5.*r+4.*angle);
            float ribs=line(sin(a),six?.216:.162,.078);
            float splinters=line(sin(a*1.9+1.8*sin(r*4.)),.142,.09);
            float fracture=max(ribs,.69*splinters)*smoothstep(.955,1.24,r);
            float flare=smoothstep(-.15,.48,-p.y)*.51+.77;
            vec3 red=mix(vec3(.405,.008,.018),vec3(1.31,.163,.067),sat(irisFuzz+.23*sin(a*2.)+.12));
            red*=flare*(1.-(six?.32:.82)*smoothstep(.51,1.,abs(p.x)));
            red*=1.-.935*sat(fracture*veinAmount+.57*vein);
            sclera=mix(red,sclera,condition==0?.018:.28);
        }
        if(six){
            q=rot(incline)*q;
            if(condition==0)sclera*=vec3(1.35,1.64,1.52);
        }
        if(design==8||design==14) q.x*=side;
        vec3 ir=pattern(q,tone,pupil,(side<0.?17.:0.)+row*2.25);
        if(design==12 && condition==0)sclera=vec3(dot(sclera,vec3(.30,.55,.15)));
        if(design==11)ir=mix(ir,vec3(.17,.011,.026),sat(vein*1.2));
        if(condition==4)ir=mix(ir,vec3(.704,.774,.814),.31+.49*(1.-smoothstep(.04,.84,r))+.18*irisFuzz);
        ir*=.81+.196*bevel+.155*max(0.,-q.y);
        color=mix(color,mix(sclera,ir,irisMask),aperture);if(aperture>.5)zone=r<pupil?.55:irisMask>.5?.35:.75;
        float upperShade=smoothstep(.0,.164,-above);
        float lowerShade=smoothstep(.0,.103,-below);
        color*=mix(1.,(.41+.59*upperShade)*(.69+.31*lowerShade),aperture);
        color*=1.-.21*(1.-smoothstep(.0,.07,inside));
        if(six && condition==0){
            // A narrow rim of red light helps the long tips read at lower ASCII densities.
            float rim=exp(-sq((inside-.047)/.044))*aperture;
            color+=vec3(.29,.034,.013)*rim*(1.-irisMask)*(.41+.59*grainy);
        }
        // Light reflecting off the corneal dome and lower tear film.
        vec2 center=forward.xy*R;
        vec2 light=vec2(-.131*side,.162)+lamp*.074;
        vec2 h=rot(.32*side)*((hit-.84*center-light)/max(.79,irisSize));
        float hot=disk(h*vec2(.83,1.12),.038,.012);
        hot+=.90*disk(h+vec2(.064*side,-.018),.014,.007);
        hot+=.56*disk(h-vec2(.059*side,-.019),.011,.006);
        float windowPane=1.-smoothstep(.0,.016,max(abs(h.x)-.082,abs(h.y)-.047));
        windowPane*=.93-.66*line(h.x+.041,.003,.001)-.38*line(h.y-.012,.002,.001);
        float gleam=.14*exp(-22.*length(h))+.213*windowPane;
        gleam+=.21*line(length(q)-.929,.012,.01)*smoothstep(.20,.91,-q.y)*irisMask;
        gleam+=.48*line(-below-.015,.0028,.0045)*(.24+.76*fuzz(vec2(23.*x,3.)));
        gleam+=.41*disk(vec2(p.x+.864,y+.048),.019,.007);
        if(design==10){gleam*=.18;hot=disk(h,.022,.008);}
        if(design==13){
            vec2 hf=(hit-.89*center-vec2(.113*side,.159)-lamp*.059)/max(.8,irisSize);
            float flare=disk(hf,.053,.016)+.73*exp(-sq(length(hf)/.109));
            color+=vec3(1.,.47,.58)*flare*aperture;
            hot=0.;gleam*=.21;
        }
        if(design==14||design==15){
            // Keep glare off the lettering.
            hot*=.22;gleam*=.17;
        }
        if(design==6||design==21){
            vec3 iris;
            if(design==6){
                float stripe=max(band(r,.414,.061),band(r,.752,.067));
                iris=mix(tone,vec3(.42,.004,.002),max(stripe,1.-smoothstep(.085*pupilSize,.126*pupilSize,r)));
                iris*=1.-.98*smoothstep(.888,.93,r);
            }else{
                iris=mix(vec3(.015,.002,.011),tone*.28,band(r,.705,.123));
                iris=mix(iris,tone*1.4,band(r,.334,.121));
                iris*=smoothstep(.17*pupilSize,.22*pupilSize,r);
            }
            vec3 white=condition==0?vec3(.56,.54,.58):sclera;
            color=mix(color,mix(white,iris,irisMask),aperture);
            hot=0.;gleam*=.045;
        }
        if(graphic)hot*=.66;
        color+=vec3(.84,.936,1.)*(hot+1.15*gleam)*aperture;
    }
    float cap=1.-smoothstep(1.06,1.37,length(p*vec2(1.,1.23)));
    if(six)cap*=smoothstep(.0,.08,opened);
    frag=vec4(max(vec3(0.),color*cap*intro),zone);
}`,
fieldVertex:`#version 300 es
uniform vec4 places[33];uniform highp vec3 pointer;
uniform float aspect;
out vec2 local;
flat out vec4 position;
flat out float seed;
void main(){
    position=places[gl_InstanceID];
    seed=pointer.z>.5 ? (gl_InstanceID==0 ? 33. : float(gl_InstanceID)) : float(gl_InstanceID+1);
    local=(vec2(gl_VertexID&1,(gl_VertexID>>1)&1)*2.-1.)*vec2(1.14,.79);
    vec2 offset=local*position.z/vec2(aspect,1.);
    gl_Position=vec4((position.xy+offset)*2.-1.,0.,1.);
}`,
field:`#version 300 es
precision highp float;
uniform sampler2D grain;
uniform float clock,age,beat,closure;
uniform vec4 flags;uniform vec3 pointer;
uniform vec2 lookAt,lightPos,tilt;
in vec2 local;
flat in vec4 position;
flat in float seed;
out vec4 frag;
float sq(float x){return x*x;}
mat2 rot(float t){float a=cos(t),b=sin(t);return mat2(a,b,-b,a);}
float n(vec2 v){return textureLod(grain,(v+seed*11.3)/256.,0.).r;}
float blink(float t){return 1.-smoothstep(0.,.092,t)+smoothstep(.119,.305,t);}
void main(){
    float k=fract(.618034*seed);
    float side=k<.5?-1.:1.;
    float j=fract(.43891*seed);
    float angle=position.w+tilt.x*.12;
    vec2 p=rot(-angle)*local;
    p.x*=side;
    p/=max(.79,1.+dot(tilt,local)*.21);
    float x=p.x;
    if(abs(x)>1.04)discard;
    float arch=pow(max(0.,1.-x*x),.59+.32*k);
    float fade=smoothstep(0.,.21,arch);
    // A staggered opening, independent blinks, and a wave after each click.
    float delay=.12+.86*distance(position.xy,vec2(.5))+1.65*j;
    float t=age-delay;
    float open=smoothstep(0.,.67+.27*k,t)*(1.+.048*exp(-sq((t-.84)/.19)));
    float moment=mod(beat+2.4*k,4.1+4.3*j);
    if(beat>=0. && age>3.3)open*=blink(moment);
    open*=blink(closure-.45*distance(position.xy,vec2(.5))-.146*j);
    
    if(flags.y>.5)open*=smoothstep(.04,.25,distance(pointer.xy,position.xy));
    if(flags.z>.5)open*=smoothstep(-.96,-.34,sin(clock*.56+seed*35.));
    if(flags.w>.5)open*=blink(mod(clock+17.,34.));
    if(pointer.z>.5&&seed>32.5)open*=smoothstep(-.45,.4,sin(clock*.20-1.1));
    if(open<.002)discard;
    vec2 gaze=rot(-angle)*(lookAt*.84+tilt*.42);
    gaze.x*=side;
    gaze*=.89+.20*j;
    float y=p.y-.046*x+.021*sin(4.*x+j);
    float seam=-.10*arch;
    float top=mix(seam,(.326+.151*k+.087*gaze.y-.045*x)*arch,open);
    float bot=mix(seam,-(.338+.091*j-.055*gaze.y+.046*x)*arch,open);
    float edge=min(top-y,y-bot);
    if(edge<-.102) discard;
    float textureY=.48*n(p*37.)+.29*n(p*114.)+.23*n(p*9.);
    float intensity=(.77+.42*j)*(.72+.63*textureY);
    float aperture=smoothstep(-.015,.018,edge);
    float falloff=1.-smoothstep(.63,1.,abs(x));
    float globe=sqrt(max(0.,1.-dot(p,p)));
    float light=.49+.38*globe-.164*x*side-.15*y;
    float sclera=(.61+.14*k)*intensity*light*falloff;
    sclera*=.16+.84*smoothstep(.0,.22,edge);
    vec2 center=vec2(.298,.167)*gaze+vec2((j-.5)*.078,.051+.053*k);
    float radius=.334+.103*k+.022*sin(clock*.86+seed);
    vec2 q=(p-center)/radius;
    q+=.082*gaze*dot(q,gaze);
    float r=length(q);
    float iris=mix(.002,.062*textureY,smoothstep(.76,.97,r));
    float value=mix(iris,sclera,smoothstep(.946,1.041,r));
    // Two catchlights and a much fainter secondary reflection on the wet cornea.
    vec2 h=p-.92*center-vec2(-.045*side,.092)-rot(-angle)*lightPos*vec2(.048*side,.042);
    float glint=1.72*exp(-dot(h,h)/.00145);
    h.x-=.114*side;h.y+=.005;
    glint+=1.28*exp(-dot(h,h)/.00086);
    h.x-=.111*side;h.y-=.002;
    glint+=.44*exp(-dot(h,h)/.00048);
    value+=glint*smoothstep(.018,.089,edge);
    float tear=.43*exp(-sq((y-bot-.016)/.021))*(.28+.72*n(p*43.));
    value=value*aperture+tear+.111*intensity*exp(-sq((y-bot+.035)/.036));
    value*=fade*smoothstep(0.,.19,open)*(1.-smoothstep(.658,.781,abs(local.y)));
    // Dark iris pixels occlude the rear eye. Only discard outside the open lids.
    if(value<.004 && edge<0.)discard;
    if(value<.004)value=0.;
    vec3 tint=1.45*mix(vec3(1.),.64+.36*cos(seed*4.12+vec3(0.,2.1,4.2)),flags.x);
    frag=vec4(tint*value,aperture<.5?.95:r<.51?.55:r<1.?.35:.75);
}`,
blur:`#version 300 es
precision highp float;
uniform sampler2D source;
uniform vec2 delta,resolution;
out vec4 frag;
void main(){
    vec2 uv=gl_FragCoord.xy/resolution;
    vec3 g=texture(source,uv).rgb*.227027;
    g+=(texture(source,uv+delta*1.384615).rgb+texture(source,uv-delta*1.384615).rgb)*.316216;
    g+=(texture(source,uv+delta*3.230769).rgb+texture(source,uv-delta*3.230769).rgb)*.07027;
    frag=vec4(g,1.);
}`,
ink:`#version 300 es
precision highp float;
uniform sampler2D scene,atlas,glow,labels;uniform float labelMode;
uniform vec2 resolution,cells;
uniform vec4 fx;uniform float lengths[6];uniform float brightness,clock,bloom,crt,glitch,sealDetail;
out vec4 frag;
float hash(vec2 p){
    vec3 h=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    h+=dot(h,h.yzx+33.33);
    return fract((h.x+h.y)*h.z);
}
void main(){
    vec2 uv=gl_FragCoord.xy/resolution;
    float burst=0.;
    if(glitch>.5){
        float tick=floor(clock*8.);
        if(hash(vec2(tick,10.))>.935){
            burst=step(.85,hash(vec2(floor(uv.y*31.),tick)));
            uv.x+=burst*(hash(vec2(floor(uv.y*17.),tick))-.5)*.033;
        }
    }
    vec2 a=uv*cells,cell=floor(a),st=fract(a);
    vec2 center=(cell+.5)/cells;
    vec4 sampleEye=texture(scene,center);
    vec3 raw=sampleEye.rgb;
    float lum=dot(raw,vec3(.26,.56,.18));
    int zone=int(clamp(floor(sampleEye.a*5.)+1.,2.,5.));
    int bank=lengths[zone]>0.?zone:(fx.w>.5&&center.x<.5&&lengths[1]>0.?1:0);
    float count=lengths[bank];
    float trail=fract(hash(vec2(cell.x,4.))+center.y*.88+clock*.17);
    float change=max(fx.x,fx.y*step(.82,trail));
    float value=clamp(.98*sqrt(lum)+(hash(cell)-.5)*.105,0.,.999);
    float index=floor(count*mix(value,hash(cell+floor(clock*6.)),change));
    vec2 tile=vec2(mod(index,8.),floor(index/8.)+8.*float(bank));
    vec2 dim=vec2(8.,48.);
    float ink=textureGrad(atlas,(tile+vec2(st.x,1.-st.y))/dim,vec2(cells.x/resolution.x/8.,0.),vec2(0.,-cells.y/resolution.y/48.)).r;
    ink=smoothstep(.082,.68,ink);
    vec3 col=raw*(1.75+.52*(1.-lum)+.45*sealDetail);
    if(bloom>.5)col+=texture(glow,center).rgb*.36;
    col*=1.+fx.z*.36*pow(max(0.,cos(clock*7.5)),16.)+fx.y*.76*pow(trail,7.);
    if(crt>.5)col*=.83+.17*cos(3.14159265*gl_FragCoord.y);
    if(burst>.5)col.r+=.4*lum;
    vec3 result=clamp(col*brightness,0.,1.)*ink*smoothstep(.001,.014,lum);
    if(labelMode>.5){
        vec2 screen=gl_FragCoord.xy/resolution;
        vec4 letters=texture(labels,vec2(screen.x,1.-screen.y));
        float visible=labelMode>1.5?1.:1.-smoothstep(.77,.85,texture(scene,screen).a);
        result=mix(result,letters.rgb,visible*letters.a);
    }
    frag=vec4(result,1.);

}`
};
