// Blacked Out: the whole window is packed with small eyes, and every one watches the pointer.
// They are pixel art, drawn in the engine's last pass so the blocks stay crisp.
(() => {
  const shader = window.EYE_SHADERS;
  const end = "frag=vec4(result,1.);";
  shader.ink = shader.ink
    .replace("void main(){", `
uniform vec2 gazeAt;uniform float crowdClock;
vec3 crowd(vec2 frag_){
  // One art pixel is a square block of screen pixels.
  float block=max(2.,floor(resolution.y/240.));
  vec2 grid=floor(frag_/block);
  vec2 px=(grid+.5)*block;
  float checker=mod(grid.x+grid.y,2.);
  vec2 cell=resolution.y*vec2(.168,.099);
  float row=floor(px.y/cell.y);
  vec3 col=vec3(0.);
  float nearest=9.;
  vec2 local=vec2(0.);float open=1.,id=0.;vec2 middle=vec2(0.);float half_=1.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    float r=row+float(j);
    float shift=mod(r,2.)*.5;
    vec2 k=vec2(floor(px.x/cell.x-shift)+float(i),r);
    float h=hash(k+17.);
    vec2 c=(k+vec2(.5+shift,.5))*cell+(vec2(hash(k+3.),hash(k+9.))-.5)*cell*vec2(.22,.2);
    float w=cell.x*(.36+.17*h);
    vec2 p=(px-c)/w;
    p.y-=(hash(k+5.)-.5)*.35*p.x;
    float d=length(p*vec2(1.,1.65));
    if(d<nearest){nearest=d;local=p;id=h;middle=c;half_=w;
      float beat=mod(crowdClock+h*31.,3.5+4.*hash(k+1.));
      open=crowdClock>0.?1.-smoothstep(0.,.09,beat)+smoothstep(.12,.3,beat):1.;
      open=clamp(open,0.,1.);}
  }
  vec2 p=local;
  float arc=max(0.,1.-p.x*p.x);
  float lid=.56*arc*open;
  float edge=abs(p.y)-lid;
  float dot_=block/half_;                 // size of one art pixel in eye units
  // Flowing creases in three flat greys, the middle one dithered.
  float flow=sin(edge*19.+sin(p.x*4.+id*9.)*2.);
  float near=step(edge,.42);
  col=vec3(.015);
  if(flow>.55-.15*checker&&near>.5)col=vec3(.17);
  if(flow>.9&&near>.5)col=vec3(.46);
  if(edge<dot_*2.2)col=vec3(.004);        // bold outline
  if(p.y>0.&&abs(edge-dot_*4.)<dot_*.6&&abs(p.x)<.8)col=vec3(.62);   // upper lid highlight
  if(abs(p.x)<1.&&edge<0.){
    vec2 look=gazeAt-middle;
    float far=length(look);
    vec2 off=look/max(far,1.)*min(far/(resolution.y*.22),1.)*vec2(.36,.14);
    off=floor(off/dot_+.5)*dot_;          // the iris moves in whole pixels
    vec2 q=p-off;
    float r=length(q);
    // White of the eye: two tones joined by a dithered band.
    float shade=-edge+abs(p.x)*-.12;
    col=vec3(.95);
    if(shade<.1||(shade<.17&&checker>.5))col=vec3(.62);
    if(r<.42)col=vec3(.01);
    if(r<.42-dot_*1.1){
      float ray=step(.0,sin(atan(q.y,q.x)*12.+id*40.));
      col=vec3(mix(.24,.5,ray));
      if(q.y>.1&&checker>.5)col*=.45;
    }
    if(r<.19)col=vec3(.004);
    vec2 g=abs(q-vec2(-.13,.13));
    if(max(g.x,g.y)<max(dot_,.07))col=vec3(1.);
    vec2 g2=abs(q-vec2(.12,-.11));
    if(max(g2.x,g2.y)<dot_*.6)col=vec3(.8);
  }
  return col;
}
void main(){`)
    // The crowd is the whole picture; no single eye is drawn around it.
    .replace(end, "frag=vec4(crowd(gl_FragCoord.xy)*.7,1.);");

  // The engine does not know these two values, so hand them over just before each draw.
  let target = null, seen = null;
  addEventListener("mousemove", (event) => (target = { x: event.clientX, y: event.clientY }));
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const found = new Map();
  const draw = WebGL2RenderingContext.prototype.drawArrays;
  WebGL2RenderingContext.prototype.drawArrays = function (...args) {
    const program = this.getParameter(this.CURRENT_PROGRAM);
    if (!found.has(program))
      found.set(program, [this.getUniformLocation(program, "gazeAt"), this.getUniformLocation(program, "crowdClock")]);
    const [gaze, clock] = found.get(program);
    if (gaze) {
      const t = performance.now() / 1000;
      // With no pointer yet, the crowd looks around together.
      const aim = target ?? { x: innerWidth * (0.5 + 0.4 * Math.sin(t * 0.7)), y: innerHeight * (0.5 + 0.3 * Math.sin(t * 1.1)) };
      seen ??= { ...aim };
      seen.x += (aim.x - seen.x) * 0.2;
      seen.y += (aim.y - seen.y) * 0.2;
      const ratio = devicePixelRatio || 1;
      this.uniform2f(gaze, seen.x * ratio, (innerHeight - seen.y) * ratio);
      this.uniform1f(clock, still ? 0 : t);
    }
    return draw.apply(this, args);
  };
})();
