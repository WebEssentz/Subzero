// The moving light behind everything, shared by the landing page and Kelvin's window in the game
export const VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
// Out-of-focus glacial light, dragged sideways like a long exposure.
export const FIELD = `precision highp float; varying vec2 vUv; uniform sampler2D uN; uniform float uT,uAsp,uVel,uScroll,uPad,uNight;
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
  if(uNight>.001){ // the same moving light after dark: an aurora, green where it burns, violet at its edges
    float e=n(vec2(p.x*.9+uT*.015,p.y*1.7)+133.);
    vec3 q=mix(vec3(.012,.030,.170),vec3(.030,.085,.380),smoothstep(.26,.52,l));
    vec3 hot=mix(vec3(.330,.190,.860),vec3(.020,.560,.720),smoothstep(.34,.56,e));
    q=mix(q,hot,smoothstep(.50,.72,l)*.92); q=mix(q,mix(vec3(.560,.520,1.),vec3(.260,.930,.780),smoothstep(.36,.58,e)),smoothstep(.66,.84,l)); q=mix(q,vec3(.860,1.,.960),smoothstep(.82,.98,l));
    col=mix(col,q,uNight); }
  gl_FragColor=vec4(col,1.);
}`;
