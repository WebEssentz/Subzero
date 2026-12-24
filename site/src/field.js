// The moving light behind everything, shared by the landing page and Kelvin's window in the game
export const VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
// Out-of-focus glacial light, dragged sideways like a long exposure.
export const FIELD = `precision highp float; varying vec2 vUv; uniform sampler2D uN; uniform float uT,uAsp,uVel,uScroll,uPad;
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return texture2D(uN,(i+f+.5)/256.).r; }
void main(){
  float V=vUv.y*(1.+2.*uPad)-uPad; vec2 p=vec2(vUv.x*uAsp,V-uScroll); // the light belongs to the page, so it scrolls with it
  float line=n(vec2(uT*.35,p.y*210.))-.5, line2=n(vec2(7.+uT*.2,p.y*62.))-.5;
  p.x+=(line*.13+line2*.09)*(1.+uVel*2.5); p.x+=uT*.012;
  float a=n(vec2(p.x*2.5,p.y*5.6)+11.), b=n(vec2(p.x*5.2+uT*.03,p.y*11.)+47.), c=n(vec2(p.x*1.2-uT*.01,p.y*2.4)+91.);
  float l=a*.46+b*.24+c*.42;
  float top=smoothstep(.25,1.05,V);
  l+=top*.10-smoothstep(.55,.0,distance(vec2(vUv.x,V),vec2(.5,.60))*vec2(1.).x)*.17;
  vec3 col=mix(vec3(.030,.165,.450),vec3(.045,.270,.670),smoothstep(.30,.52,l));
  col=mix(col,vec3(.120,.480,.890),smoothstep(.48,.66,l));
  col=mix(col,vec3(.460,.735,.930),smoothstep(.62,.79,l));
  col=mix(col,vec3(.910,.960,.985),smoothstep(.76,.92,l));
  gl_FragColor=vec4(col,1.);
}`;
