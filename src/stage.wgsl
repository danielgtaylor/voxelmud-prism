// Every pass receives an aligned slice of the frame arena in renderer.ts.
struct Frame {
  screen:vec4f,  // stage center in pixels, pixels/unit, units/pixel
  clock:vec4f,   // accumulated phase, elapsed seconds, generator, seed
  touch:vec4f,   // stage position, pressure, history step in seconds
  echo:vec4f,    // complex echo transform, decay, number of active rings
  shape:vec4f,   // scale, scan travel, reserved, detail
  look:vec4f,    // bend, drift, glow, bloom
  coat:vec4f,    // opacity, width, spread, overlay kind
  turn:vec4f,    // mirrors, feedback angular velocity, log zoom velocity, blend mode
  before:vec4f,  // three reverse-ordered operations and a flag for sampling history
  after:vec4f, // three reverse-ordered operations and speed
  colors:array<vec4f,5>,
  bodies:array<vec4f,10>,
  bins:array<vec4f,16>,
  scope:array<vec4f,32>,
  ripples:array<vec4f,4>,
  side:array<vec4f,32>,
  a:vec4f, b:vec4f, c:vec4f, // per-instance knobs
  op:vec4f, // id, mode, input, reset
  bounds:vec4f, // dimensions, half extents
  area:vec4f, // mode, level, feather and center x
  offset:vec4f, // center y
  stencil:array<vec4u,6>, // 32 x 24 paint cells

}

const TAU=6.2831853;
// A pipeline made for one effect or source fixes these, so the compiler drops
// the code of all others. Below zero the frame decides.
override onlyId:i32=-1;
override onlyMode:i32=-1;
@group(0) @binding(0) var<uniform> f:Frame;
@group(0) @binding(1) var last:texture_2d<f32>;
@group(0) @binding(2) var linearClamp:sampler;
@group(1) @binding(0) var auxiliary:texture_2d<f32>;
@group(1) @binding(1) var nextInk:texture_storage_2d<rgba16float,write>;
@vertex fn vertex(@builtin(vertex_index) id:u32)->@builtin(position) vec4f{
  return vec4f(vec2f(f32((id<<1u)&2u),f32(id&2u))*2.-1.,0.,1.);
}
fn rot(a:f32)->mat2x2f {
  return mat2x2f(cos(a),sin(a),-sin(a),cos(a));
}
fn sq(x:f32)->f32{return x*x;}
fn fade(x:f32)->f32{return clamp(x,0.,1.);}
fn hash(p:vec2f)->f32{
  let s=fract(vec3f(p.xyx)*vec3f(.1031,.103,.0973));
  let q=s+dot(s,s.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
fn tint(x:f32)->vec3f{
  let n=fade(x)*3.999;
  let i=u32(n);
  return mix(f.colors[i].rgb,f.colors[i+1u].rgb,smoothstep(0.,1.,fract(n)));
}

fn peak(c:vec3f)->f32{return max(c.r,max(c.g,c.b));}
fn glow(x:f32)->f32{return 1./(1.+x*x);}
fn band(index:u32)->f32{return f.bins[index>>2u][index & 3u];}
fn wave(index:u32)->f32{return f.scope[index>>2u][index & 3u];}
fn spectrum(x:f32)->f32{
  let u=fade(x)*62.999;
  let i=u32(u);
  return mix(band(i),band(i+1u),fract(u));
}
fn trace(x:f32)->f32{
  let u=fade(x)*126.999;
  let i=u32(u);
  return mix(wave(i),wave(i+1u),fract(u));
}

fn fold(a:f32,n:f32)->f32{return abs(fract(a*n/TAU+.5)-.5)*TAU/n;}
fn join(a:f32,b:f32,k:f32)->f32{
  let h=fade(.5+.5*(b-a)/k);
  return mix(b,a,h)-k*h*(1.-h);
}

fn distanceTo(p:vec3f,i:u32)->f32{
  let node=f.bodies[i];
  return length(p-node.xyz)-node.w;
}
fn wobble()->f32{return .012+.037*f.look.x+.02*f.shape.w;}
fn jelly(v:vec3f,t:f32)->f32{
  let frequency=3.5+4.4*f.shape.w;
  return beads(v+wobble()*sin(v.yzx*frequency+
    vec3f(t*.92,-t,t*.68)+.66*sin(4.3*v.zxy+t)));
}
fn beads(p:vec3f)->f32{
  var d=distanceTo(p,0u);
  d=join(d,distanceTo(p,1u),.31);
  d=join(d,distanceTo(p,2u),.28);
  d=join(d,distanceTo(p,3u),.25);
  d=join(d,distanceTo(p,4u),.255);
  d=join(d,distanceTo(p,5u),.16);
  d=join(d,distanceTo(p,6u),.14);
  d=join(d,distanceTo(p,7u),.09);
  d=join(d,distanceTo(p,8u),.09);
  d=join(d,distanceTo(p,9u),.06);
  return d;
}
fn chrome(p:vec3f,n:vec3f,t:f32)->vec3f{
  // Studio ribbons reflected in a shifting, thin-film surface.
  let v=vec3f(0.,0.,1.);
  let r=reflect(-v,n);
  let rim=1.-fade(n.z);
  let flow=3.3*p.y-1.9*p.x+1.3*n.y+1.4*sin(2.6*p.x+n.z+t*.66)+.62*sin(p.y*4.4-.7*t+n.x);
  let film=.49+.29*sin(flow-.6)+.17*sin(2.7*r.x+3.7*r.y+t*.56)+.09*sin(5.*flow+t);
  let a=tint(film);
  let b=tint(.5+.49*cos(4.7*r.z+2.8*r.x+t*.51));
  let stripe=r.y+.35*sin(r.x*4.5+.7*t)-.3*r.x+.32*r.z;
  let bright=smoothstep(-.4,.5,stripe);
  let light=.14+.66*bright+.26*sq(sin(flow*1.5))+.16*rim;
  var col=mix(a,b,.10+.35*rim)*light;
  col+=.39*tint(1.-film)*pow(fade(.55-r.y*.54),4.);
  col=pow(col,vec3f(1.29));
  col+=vec3f(.86,.98,1.)*(.58*exp(-sq((stripe-.62)*12.))+.33*exp(-sq((stripe+.72)*21.)));
  col+=vec3f(1.,.94,.92)*(.88*pow(fade(dot(r,normalize(vec3f(-.52,-.69,.52)))),21.)+
         .62*pow(fade(dot(r,normalize(vec3f(.67,-.16,.75)))),52.));
  col+=.36*vec3f(1.,.9,1.)*pow(fade(.5+.5*sin(flow*4.+r.z*5.)),22.)*fade(r.y+.46);
  col+=1.14*pow(rim,3.)*(.36+b);
  return min(col,vec3f(.83))+.17*(1.-exp(-max(col-.83,vec3f(0.))*6.));
}

fn blob(uv:vec2f,t:f32,pixel:f32)->vec3f{
  if(dot(uv,uv)>10.){return vec3f(0.);}
  // Rays run straight down z. March only from the front of the first
  // swollen bead on the way to just past the middle of the last one. A ray
  // that misses them all needs a single distance for its halo.
  var z=-1.;
  var back=1.;
  var near=-100.;
  var level=0.;
  for(var i=0u;i<10u;i++){
    let bead=f.bodies[i];
    let v=uv-bead.xy;
    let inside=sq(bead.w+.2)-dot(v,v);
    if(inside>near){near=inside;level=bead.z;}
    if(inside>0.){z=max(z,bead.z+sqrt(inside));back=min(back,bead.z-2.*wobble());}
  }
  if(near<=0.){z=level;back=level;}
  // Most of the wobble does not change along the ray.
  let frequency=3.5+4.4*f.shape.w;
  let sway=wobble();
  let fixed=vec3f(uv.y*frequency+t*.92,.66*sin(4.3*uv.x+t)-t,
    sway*sin(uv.x*frequency+t*.68+.66*sin(4.3*uv.y+t)));
  var d=1.;
  var closest=2.;
  for(var i=0;i<24;i++){
    d=beads(vec3f(uv+sway*sin(vec2f(fixed.x+.66*sin(4.3*z+t),fixed.y+z*frequency)),z+fixed.z));
    closest=min(closest,d);
    // A step can land just below the surface. The next one backs out.
    if(abs(d)<pixel*.8 || z<=back){break;}
    z-=d;
  }
  if(d>pixel*.9){return tint(.22)*.32*exp(-closest*7.);}
  let p=vec3f(uv,z);
  let e=vec2f(.0018,0.);
  let n=vec3f(jelly(p+e.xyy,t),jelly(p+e.yxy,t),jelly(p+e.yyx,t))-d;
  return chrome(p-vec3f(0.,0.,d),n*inverseSqrt(max(1e-15,dot(n,n))),t);
}
fn silk(p:vec2f,t:f32)->vec3f{
  if(dot(p,p)>7.03){return vec3f(0.);}
  var col=vec3f(0.);
  let bend=f.look.x;
  let drift=.35+f.look.y*1.44;
  let detail=f.shape.w;
  let v=filtered((.5+p.x*.27)*(.05+.95*f.c.z),f.op.z,f.c.w);
  for(var i=0;i<3;i++){
    let fi=f32(i);
    let x=p.x*.95+.4*fi;
    let center=sin(x*(1.9+2.*bend)+t*.84+fi*2.1)*.32
              +cos(4.7*x-t*drift+fi)*(.05+.2*bend)+v*(.04+.05*bend);
    let span=.31*sin(3.1*x+.54*t+fi*1.3)+.164*cos(4.6*x-t*.64*drift);
    let y=(p.y-center)/(.025+abs(span));
    let resolution=fade((.025+abs(span))/(f.screen.w*(10.+detail*25.)));
    let lines=mix(.22,pow(fade(.5+.5*cos(y*(12.+detail*64.)+sin(p.x+t)*6.)),5.),resolution);
    let sheen=.45+.55*sq(sin(x*2.8+.77*y+t+fi));
    let c=tint(.5+.48*cos(1.34*x+t*.47+fi*1.9+.48*y));
    let edge=exp(-abs(abs(y)-1.)*22.);
    col+=c*(.14+lines*.54)*sheen*(1.-smoothstep(.84,1.,abs(y)))+
      c*.15*exp(-y*y)+(.3+c)*edge*.55+c*.11*exp(-abs(p.y-center)*3.);
  }
  return col*1.45*(1.-smoothstep(1.1,2.65,length(p)));
}
fn prism(p:vec2f,t:f32)->vec3f{
  let r=length(p);
  if(r>1.44){return vec3f(0.);}
  let n=5.+floor(f.clock.w%5.);
  let a=atan2(p.y,p.x+.000001)+t*(.045+.26*f.look.y);
  let angle=fold(a,n);
  var uv=vec2f(cos(angle),sin(angle))*r;
  var c=vec3f(0.);
  for(var i=0;i<5;i++){
    let k=f32(i);
    let shown=fade(2.+f.shape.w*4.-k);
    if(shown<=0.){break;}
    uv=abs(uv)-vec2f(.54+.125*cos(t*.71+k),.115);
    uv=rot(.5+.67*sin(t*(.12+.45*f.look.y)+k)+f.look.x*1.4)*uv*1.41;
    let d=abs(length(uv)-.265-.064*sin(k*2.+t));
    let light=.016/(d+.014);
    c+=tint(.5+.47*cos(k*1.2+2.*r-.62*t))*light*(1.1+.34*sin(k+t))*shown;
  }
  return c*(1.-smoothstep(.63,1.4,r));
}

// A moving radial oscilloscope. Its corona reads spectrum bins, the two
// braided outlines read the signed waveform. Neither is a loudness proxy.
fn halo(p:vec2f,t:f32)->vec3f{
  let r=length(p);
  if(r>1.7){return vec3f(0.);}
  let a=atan2(p.y,p.x+.000001);
  let drift=f.look.y;
  let bend=f.look.x;
  let detail=f.shape.w;
  let angle=a+t*(.08+.24*drift)+(.05+.16*bend)*sin(a*3.-t*.61);
  let x=abs(fract(angle/TAU+.5)-.5)*2.;
  let at=x*(.05+.95*f.c.z);
  let s=spectrum(at);
  let w=filtered(at,f.op.z,f.c.w);
  let fringe=.04*sin(5.*angle+t)+.025*sin(7.*angle-.51*t);
  let base=.595+(.31+1.8*bend)*fringe+.052*s+.045*sin(angle*2.-t);
  let d=r-base;
  let strands=70.+124.*detail;
  let c=tint(.51+.36*sin(angle*2.+t*.56)+.13*sin(7.*angle-.45*t));
  let n=tint(.48+.45*cos(angle*2.-t*.45));
  let fog=glow(d*8.);
  let line=d-(.07+.09*bend)*w;
  var col=c*(.27*fog+.07*glow((d-.1)*4.));
  // Concentric threads move around the surface. The center stays open.
  for(var i=0;i<3;i++){
    let j=f32(i);
    let h=.063*sin(a*4.-t*.84+j*2.)+.03*cos(a*9.+t*1.2+j);
    let mark=d-h-.035*sin(angle*3.+t+j)*w;
    col+=mix(c,n,j*.5)*(.58*glow(mark*126.)+.09*glow(mark*38.));
  }
  col+=(c+.46)*(.68*glow(line*129.)+.28*glow(line*34.));
  let spoke=x*strands*.5;
  let channel=hash(vec2f(floor(spoke),f.clock.w));
  let flanks=fract(spoke)-.5;
  let start=.04+.043*cos(angle*5.+t);
  let extent=.07+.13*channel+.4*s+(.068+.035*drift)*sin(angle*8.+t*2.+channel);
  let u=(d-start)/max(.025,extent);
  let beam=smoothstep(0.,.08,u)*(1.-smoothstep(.96,1.02,u));
  col+=mix(c,n,fade(u))*beam*(1.-smoothstep(.07,.27,abs(flanks)))*(.1+.52*max(u,0.)+.45*s);
  let jewel=vec2f((d-start-extent)*117.,flanks*5.4);
  col+=(n+.35)*exp(-dot(jewel,jewel))*(.6+channel+.3*s);
  let arc=abs(d+.13+.036*cos(angle*6.+t*.6));
  col+=n*.43*glow(arc*147.)*smoothstep(.08,.6,sin(angle*7.+.4*t));
  return col;
}

// Project a twisting grid into cylindrical depth. Each band occupies a
// spoke. Short luminous running lights show the direction of travel.
fn tunnel(v:vec2f,t:f32)->vec3f{
  let detail=f.shape.w;
  let twist=f.look.x;
  let drift=f.look.y;
  let bend=.035+.18*drift;
  let p=v-bend*vec2f(1.43*sin(t*.46),.91*cos(t*.59));
  let r=max(.005,length(p));
  let depth=1.14/r;
  let a=atan2(p.y,p.x+.00001);
  let phase=a/TAU+t*.039+sin(min(7.,depth)*.48-t*.34)*(.025+.14*twist)
             +(.065+.084*drift)*sin(r*1.2+t*.46);
  let channel=abs(fract(phase+.5)-.5)*2.;
  let energy=spectrum(channel);
  let spokeCount=12.+floor(f.clock.w%6.)*2.;
  let x=phase*spokeCount;
  let z=depth+t*1.72;
  let cell=floor(vec2f(x,z));
  let uv=fract(vec2f(x,z))-.5;
  let lane=hash(cell+f.clock.w);
  let c=tint(.45+.28*cos(a*2.-t*.52)+.19*sin(depth*1.81+t*1.04));
  let n=tint(.49+.48*cos(a-t*.28+2.6));
  let edge=.5-abs(uv.x);
  let gap=.5-abs(uv.y);
  let aa=min(.08,f.screen.w*3./r);
  let line=glow(edge/(.012+aa));
  let bandLight=glow(gap/(.014+.45*aa*depth));
  let stripe=(.14+.76*detail)*glow((abs(uv.x)-.415)/(.006+aa*.5));
  let lights=1.-smoothstep(.22,.23+aa,abs(uv.y));
  let rail=glow((abs(uv.x)-.31)/(.012+aa));
  let dash=lights*rail*smoothstep(.27,.72,lane);
  let gate=smoothstep(.6,1.,sin(cell.y*1.39+.82));
  let panel=(1.-smoothstep(.2,.415,abs(uv.x)))*lights*lane*lane;
  let bevel=glow((abs(uv.y)-.354)/(.012+.22*aa*depth));
  var col=c*(line*.74+bandLight*.47+stripe*.38+bevel*.21*detail+
             .18*glow(edge*11.)+.10*glow(gap*13.)+panel*(.045+.46*energy));
  col+=n*(.81*dash+.088*glow(edge*4.)+.20*glow(gap*9.)*gate);
  col+=(.4+c)*(.48*gate*bandLight+.28*line)*(.44+energy);
  let fog=.58*exp(-sq(r*3.1));
  // Fade the subpixel horizon before the texture aliases on distant rings.
  return col*smoothstep(.18,.53,r)*(1.-smoothstep(1.18,2.78,r))+
         .8*fog*tint(.44)*(1.-exp(-sq(8.4*r)));
}

fn hills(x:f32)->f32{
  return .085*sin(3.86*x+.7)+.038*cos(8.61*x+.3)+.012*sin(22.*x)+.009*cos(42.*x-2.)+
         .0045*sin(85.*x+1.7)+.003*cos(158.*x);
}
fn aurora(p:vec2f,t:f32)->vec3f{
  let detail=f.shape.w;
  let bend=f.look.x;
  let drift=f.look.y;
  let sea=.51;
  let below=max(p.y-sea,0.);
  let ripple=sin(p.y*118.+t*1.75)+.54*cos(p.y*256.-t*1.2)+.42*cos(p.y*481.+p.x*7.8);
  let shimmer=min(1.,below*7.)*ripple;
  let q=vec2f(p.x+.028*shimmer,p.y-below*2.+.025*shimmer);
  let distant=hills(q.x*.78+1.1)-.115;
  let land=hills(q.x)-.025;
  let haze=tint(.43)*(.34*exp(-sq((q.y-.26)*2.84)));
  var color=haze*.46+tint(.08)*.12;
  // Both outlines fade over two pixels, because large pictures draw this
  // small and enlarge it. A hard edge would turn into stairs.
  let px=f.screen.w/f.shape.x;
  let far=smoothstep(-px,px,q.y-sea-distant);
  if(far<1.){
    let energy=spectrum(fade(.5+q.x*.28));
    // Thin bright curtains, viewed almost edge-on. Vertical streaks
    // stretch up from their irregular lower edges and taper into the sky.
    for(var i=0;i<5;i++){
      let k=f32(i);
      let x=q.x+.092*k+(.1+.58*drift)*sin(t*.54+k*.52)+.19*q.y;
      let y=.052-.065*k+(.09+.19*bend)*sin(x*2.6+t*.63+k*.65)
              +(.02+.06*bend)*sin(x*6.4+t+k*.85)+.062*cos(2.3*x+t*1.07)
              +.086*energy;
      let h=y-q.y;
      let folds=x*(51.+89.*detail)+5.3*sin(x*13.+.9*t)+4.*sin(x*8.+t*1.65);
      let strands=.5+.5*sin(folds);
      let stream=.53+.47*cos(x*19.7+k*.86-t);
      let feather=(.44+.4*stream+.42*strands*strands);
      let lengthScale=.42+.21*stream+.19*energy;
      let vertical=smoothstep(-.126,.06,h)*exp(-max(h,0.)*3.3/lengthScale);
      let c=tint(.39+.22*sin(x*2.48+k*.49+.63*t)+.54*fade(1.65*h));
      let leaf=.56+.44*sin(x*5.1+k+t*.71);
      color+=c*leaf*(.54*feather*vertical+.39*glow(h*54.)+.1*glow(h*10.));
    }
    color+=haze;
  }
  color=mix(color,tint(.1)*.2*(1.-smoothstep(sea+distant,sea+.08,q.y)),far);
  color*=1.-.88*smoothstep(-px,px,q.y-sea-land);
  if(p.y>sea){
    color*=.59+.13*shimmer;
    color+=.08*tint(.71)*exp(-below*4.)*glow(ripple*3.);
  }
  return color*(1.-smoothstep(.9,1.47,abs(p.y)))*(1.-smoothstep(1.34,2.42,abs(p.x)));
}

// The fourth Ink component is pigment coordinate * mass, so a diluted
// plume keeps its hue. Velocity is a 2D field in local units per second.
// This is semi-Lagrangian dye advection with a curl field and a local
// stirred velocity. No pressure projection or incompressibility is assumed.
const fieldSize=vec2f(3.84,2.4);
@compute @workgroup_size(8,8)
fn advect(@builtin(global_invocation_id) id:vec3u){
  if(f.op.y==15.){paintPaper(id.xy);return;}
  let uv=(vec2f(id.xy)+.5)/vec2f(textureDimensions(last,0));
  let p=(uv-.5)*fieldSize;
  let t=f.clock.x;
  let bend=f.look.x;
  let drift=f.look.y;
  let grab=f.bodies[0];
  let contact=p-grab.xy;
  let splash=exp(-dot(contact,contact)*21.)*f.touch.z;
  let eddy=vec2f(-contact.y,contact.x);
  let speed=f.after.w;
  let dt=clamp(f.clock.y,0.,.05);
  // Independent x(y), y(x) waves and a radial swirl give the unstirred
  // velocity field a divergence-free base.
  let flow=vec2f(sin(3.9*p.y+.42*t)+.5*cos(7.5*p.y-t),
                 cos(3.6*p.x-.47*t)-.5*sin(8.1*p.x+t));
  let whirl=vec2f(p.y,-p.x)*(.32+.6*bend)*exp(-dot(p,p)*.8);
  let base=speed*(whirl+flow*(.06+.33*drift));
  // A mantle of pigment continually replenishes the gaps between the four jets.
  // The sound field is sampled by location so a bass surge and a hiss tear
  // different parts of the sheet. Use the same local field for the initial fill.
  let pool=p+vec2f(.21*sin(5.*p.y+t),.23*cos(4.*p.x-.7*t));
  let swirl=sin(4.1*pool.x+2.2*pool.y+.7*t)+.56*cos(6.4*pool.y-.47*t);
  let stripes=vec2f(cos(6.6*pool.y-.8*t),sin(5.5*pool.x+.6*t));
  let freq=.5+.46*sin(2.4*pool.x-2.7*pool.y-.3*t);
  let push=f.c.w*(.28+1.12*spectrum(freq));
  let wash=vec2f(1.,freq)*(.13+.31*smoothstep(-1.2,1.,swirl));
  var v=base;
  var dye=vec2f(0.);
  if(f.bodies[1].x>.5){
    let q=p+(.12+.15*bend)*sin(p.yx*4.2+vec2f(t,-.47*t));
    let r=length(q*vec2f(.87,1.05));
    let d=r-.56-.14*sin(q.x*6.+q.y*4.+t)-.15*cos(q.y*5.+t);
    let mass=exp(-sq(d/.28))*(.68+.2*sin(d*15.));
    dye=vec2f(mass,mass*(.5+.37*sin(2.*q.x+t+q.y*3.1)+.1*sin(d*12.)));
  }else{
    let prev=textureSampleLevel(last,linearClamp,uv,0.);
    if(speed==0. && f.touch.z<.001){
      textureStore(nextInk,id.xy,prev);
      return;
    }
    let origin=uv-dt*prev.xy/fieldSize;
    let carried=textureSampleLevel(last,linearClamp,origin,0.);
    v=mix(carried.xy,base,1.-exp(-3.2*dt));
    dye=carried.zw*exp(-dt*(.17*min(1.,speed*4.)+.36*speed));
  }
  let gain=f.c.z*select(1.-exp(-dt*speed*(1.65+push*5.)),1.,f.bodies[1].x>.5);
  dye=mix(dye,wash,gain*.84);
  v+=stripes*(dt*speed*push*6.);
  // Moving color jets. A different band of the same mix feeds each.
  for(var i=0;i<4;i++){
    let j=f32(i);
    let angle=j*1.570796+.55*t;
    let pos=vec2f(.76*cos(angle),.48*sin(angle*1.63+.38*t));
    let q=p-pos;
    let energy=spectrum(.07+.26*j);
    let jet=exp(-dot(q,q)/( .016+.016*bend+.023*energy));
    let amount=jet*(.09+.28*energy)*speed*dt*60.;
    let hue=.5+.4*sin(j*1.8+t*.35);
    dye=mix(dye,vec2f(1.,hue),fade(amount));
    v+=dt*60.*jet*(.025+.07*energy)*vec2f(-sin(angle),cos(angle*1.63+.38*t))*speed;
    v+=dt*60.*vec2f(-q.y,q.x)*jet*(.43+.68*bend)*speed;
  }
  let hue=.5+.45*sin(2.7*grab.x-1.7*grab.y+t);
  dye=mix(dye,vec2f(1.,hue),splash*.69);
  v+=splash*(.23*grab.zw+2.9*eddy);
  // A smooth sink prevents stretched edge texels feeding back into the center.
  let edge=abs(uv-.5);
  let mask=1.-smoothstep(.41,.5,max(edge.x,edge.y));
  textureStore(nextInk,id.xy,vec4f(v/max(1.,length(v)/2.7),dye*mask));
}

fn inkPlume(p:vec2f)->vec3f{
  let uv=p/fieldSize+.5;
  let dx=1./vec2f(textureDimensions(auxiliary,0));
  let state=textureSampleLevel(auxiliary,linearClamp,uv,0.);
  let mass=state.z;
  let pigment=state.w/max(.05,mass);
  let x=textureSampleLevel(auxiliary,linearClamp,uv+vec2f(dx.x,0.),0.).z-
        textureSampleLevel(auxiliary,linearClamp,uv-vec2f(dx.x,0.),0.).z;
  let y=textureSampleLevel(auxiliary,linearClamp,uv+vec2f(0.,dx.y),0.).z-
        textureSampleLevel(auxiliary,linearClamp,uv-vec2f(0.,dx.y),0.).z;
  let ridges=mass*(14.+43.*f.shape.w)+pigment*5.8;
  let thread=pow(fade(.5+.5*sin(ridges)),8.);
  let coarse=length(vec2f(x,y))*max(1.,f.screen.w*120.);
  let contrast=1.-smoothstep(.062,.28,coarse);
  let brightness=.635+contrast*(.31*sin(ridges+.74)+.35*thread-.055);
  let slope=dot(vec2f(x,y),vec2f(-.54,-.84));
  let c=tint(.05+.89*pigment+.10*sin(11.*mass));
  let highlight=tint(.83-.75*pigment)*fade(4.*slope)+vec3f(.86,1.,1.)*sq(fade(2.8*slope));
  return (c*brightness+highlight)*smoothstep(.0,.32,mass)+c*mass*.21;
}

fn stereo(i:u32)->f32{return f.side[i>>2u][i&3u];}
fn signalAt(x:f32,feed:f32)->f32{
 if(feed==1.){return spectrum(x);}
 let u=fade(x)*126.999;
 let i=u32(u);
 let d=mix(stereo(i),stereo(i+1u),fract(u));
 return trace(x)+select(select(0.,d,feed==2.),-d,feed==3.);
}
fn filtered(x:f32,feed:f32,soft:f32)->f32{
 let span=soft*.034;
 return signalAt(x,feed)*.5+.25*(signalAt(x-span,feed)+signalAt(x+span,feed));
}
fn noise2(p:vec2f)->f32{
 let u=fract(p);let v=u*u*(3.-2.*u);let i=floor(p);
 return mix(mix(hash(i),hash(i+vec2f(1.,0.)),v.x),mix(hash(i+vec2f(0.,1.)),hash(i+1.),v.x),v.y);
}
fn mist(p:vec2f)->f32{
 var v=p;var n=0.;var w=.54;
 for(var i=0;i<5;i++){n+=noise2(v)*w;v=rot(.77)*v*2.07+7.34;w*=.49;}
 return n;
}
// A folded inversion fractal. Keep track of local magnification so fine
// orbit traps soften as their projected width falls below a pixel.
fn geode(p:vec2f,t:f32)->vec3f{
 let detail=f.a.z;
 let bend=f.a.w;
 let shift=f.b.x;
 var q=rot(.21*t)*p*(.64+detail*.76);
 let turn=rot(.21+.68*bend+.19*sin(t*.52));
 let split=vec2f(.54+.16*sin(.3*t)+.26*shift,.65+.22*cos(.29*t));
 var scale=1.;
 var col=vec3f(.009,.012,.035);
 for(var j=0;j<8;j++){
   let i=f32(j);
   let shown=fade(2.+6.*detail-i);
   if(shown<=0.){break;}
   let k=1.31/clamp(dot(q,q),.18,1.86);
   q=turn*(abs(q)*k-split);
   scale*=k;
   let aa=scale*f.screen.w;
   let r=length(q);
   let d=abs(r-(.44+.11*bend));
   let line=.008+.013*detail;
   let light=glow(d/(line+aa))*line/(line+aa)+.23*glow(d*7.);
   let gem=glow(abs(q.x*q.y)*41.);
   let dye=tint(.48+.46*sin(i*1.67+t*.5+1.65*r+.52*p.x));
   col+=(dye*(.88*light+.21*gem)+.21*light*light)*shown*(.86-.069*i);
 }
 return col*1.72;
}
fn field(p:vec2f,t:f32,kind:i32)->vec3f{
 if(kind==15){return watercolor(p);}
 if(kind==11){return ridgelines(p,t);}
 if(kind==12){return tracks(p,t);}
 if(kind==13){return mosaic(p,t);}
 if(kind==14){return arc(p,t);}
 if(kind==5){return geode(p,t);}
 if(kind==2){return inkPlume(p);}
 if(kind==3){return aurora(p,t);}
 let d=f.a.z;let bend=f.a.w;
 var q=p*(.65+1.2*d);
 if(kind==4){
 let n=mist(q+vec2f(t*.15,sin(t*.23))+f.b.x*vec2f(sin(t*.47),cos(t*.38)));
 let v=mist(q*.8+(1.+4.*bend)*n+vec2f(0.,t*.3));
 return tint(.22+.73*v)*(.15+1.38*smoothstep(.21,.87,v))*smoothstep(.04,.62,n);
 }
 // Domain warping with a smoothly changing frequency and several scales
 // of filaments. The broad bands carry light into the corners.
 for(var j=1;j<=5;j++){
 let k=f32(j);
 q+= (.38+1.32*bend)/k*sin(q.yx*(1.7+.53*k)+vec2f(.63,-.52)*t+sin(t*.35+k*1.32+q.xy*.83)*(.36+f.b.x));
 q=rot(.48)*q;
 }
 let v=q.x+.42*q.y+.34*sin(t*.39+q.y*2.)+.11*cos(q.x*6.-t);
 let hue=.5+.44*sin(v*1.5+t*.34)+.065*cos(q.y*4.3-t);
 let ridges=v*(5.+d*13.)+.42*sin(v*18.+t);
 let shine=.5+.5*cos(ridges);
 if(kind==1){
 let fine=.5+.5*cos(ridges*3.6+.6*sin(q.y*7.));
 let ink=.05+.65*pow(shine,1.45)+.31*pow(fine,6.)*shine;
 return tint(hue)*ink+(.23+tint(1.-hue))*pow(shine,29.)*.55;
 }
 let light=pow(.5+.5*cos(v*3.3+.36*sin(q.y*5.)-t*.28),1.65);
 return tint(hue)*(.09+.97*light+.12*shine)+(.27+tint(1.-hue))*.4*pow(shine,16.)*light;
}
fn geometry(p:vec2f,t:f32,kind:i32)->vec3f{
 if(kind==0){return tunnel(p,t);}
 if(kind==2){return prism(p,t);}
 if(kind==3){return blob(p,t,f.screen.w/f.shape.x);}
 if(kind==4){
 let drift=f.b.x*.38*vec2f(sin(t*.57),cos(t*.43));
 let a=atan2(p.y-drift.y,p.x-drift.x+.00001);
 let r=length(p-drift);
 let h=r*(2.+5.*f.a.z)-t*.55+sin(a*3.+t)*.31*f.a.w+trace(.5+.49*sin(a))*.22;
 let k=abs(fract(h)-.5);
 return tint(.5+.49*sin(r*4.+t*.36))*(glow(k*37.)+.26*glow(k*7.))*smoothstep(0.,.24,r);
 }
 var c=vec3f(0.);
 for(var i=0;i<4;i++){
 let z=fract(f32(i)*.25+t*.077);
 let scale=(1.4+f.a.z*9.)*(1.5-z);
 let v=rot(.12*f.a.w*t)*p*scale+f32(i)*13.5+vec2f(sin(t*.36),t*.19)*f.b.x;
 let id=floor(v);let h=hash(id);
 let uv=fract(v)-.2-.6*vec2f(hash(id+.7),hash(id+5.13));
 let r=length(uv);
 var star=glow(r*(89.-67.*h))+.27*glow(r*13.);
 if(kind==5){
 let q=rot(h*8.+t*.38)*uv;
 let d=abs(abs(q.x)*.75+abs(q.y)*1.84-(.07+.21*h));
 star=.7*glow(d*76.)+.24*glow(d*17.);
 }
 let power=.3+.7*h+1.5*spectrum(h);
 c+=(tint(h)+.21)*star*power*sq(sin(z*3.14159))*smoothstep(.13,.7,h);
 }
 return c;
}
// Progress along the drawing is independent of the waveform value.
// Work in stage coordinates so that long strokes reach both edges.
fn pen(u:f32)->vec2f{
 let t=f.clock.x;
 let a=u*TAU;
 let bend=f.b.x*2.;
 var v=vec2f(0.);
 if(f.op.y==10.){
   let r=.69+.265*bend*cos(3.*a+.8*t);
   v=vec2f(r*cos(2.*a+t),r*sin(2.*a+t)*.87+.17*bend*sin(3.*a-1.24*t));
 }else if(f.op.y==11.){
   let k=t*1.21-7.6*u+.34;
   v=vec2f(.56*sin(k),.55*cos(k))+bend*vec2f(.29*cos(3.13*k+.34*t)+.11*sin(7.7*k),.34*sin(3.13*k+.34*t)+.11*cos(7.7*k));
 }else{
   v=vec2f(.96*(2.*u-1.)+.16*bend*sin(5.*a+t),.55*sin(2.*a-1.43*t)+bend*(.27*sin(5.*a+t)+.11*cos(12.*a-t)));
 }
 return v*vec2f(.91,.79)*f.bounds.zw;
}
fn inkPoint(u:f32)->vec2f{
 let p=pen(u);
 let diff=pen(u+.005)-pen(u-.005);
 let normal=vec2f(-diff.y,diff.x)/max(.001,length(diff));
 let height=filtered(u,f.op.z,f.c.w)*.58*f.a.w;
 let pos=rot((f.c.y-.5)*TAU)*(p+normal*height)*f.shape.x+(vec2f(f.b.w,f.c.x)-.5)*2.*f.bounds.zw;
 return pos+f.touch.z*.54*(f.touch.xy-pos)*exp(-dot(f.touch.xy-pos,f.touch.xy-pos)*.9);
}

// A brush is one instanced draw. Each child keeps its phase, color and
// frequency band as its siblings appear and disappear.
struct Mark {
 @builtin(position) position:vec4f,
 @location(0) local:vec2f,
 @location(1) paint:vec4f,
}
@vertex fn brush(@builtin(vertex_index) vertexID:u32,@builtin(instance_index) instance:u32)->Mark{
 let corner=array<vec2f,6>(vec2f(-1.,-1.),vec2f(1.,-1.),vec2f(1.,1.),vec2f(-1.,-1.),vec2f(1.,1.),vec2f(-1.,1.))[vertexID];
 let j=f32(instance);
 let count=8.+184.*f.a.z;
 let seed=f.clock.w;
 let p=vec2f(j,seed)+.53;
 let depth=fract(j*.618034+.23);
 let lane=fract(j*.41421356+.013*seed);
 let freq=fract(j*.302776+.017*seed);
 let pulse=spectrum(freq)*f.c.z;
 let t=f.clock.x;
 let angle=j*2.39996+t*(.46+.73*depth)+.5*f.b.x*sin(t*1.8+j*.33);
 let scatter=vec2f(hash(p),hash(p.yx+.34))*2.-1.;
 let radius=.14+1.04*sqrt(fract(.37+j*.75488));
 var center=radius*vec2f(cos(angle),sin(angle));
 if(f.op.y==6.){
   let h=fract(depth-t*.09*(.4+.8*lane));
   center=vec2f(2.*lane-1.+.23*f.b.x*sin(4.*t+depth*16.),2.6*(h-.5));
 }else if(f.op.y==7.){
   let a=angle+2.*sin(5.*angle+t)*f.b.x;
   center=vec2f(cos(a),sin(a))*(radius*.82+.12*cos(7.*a-2.*t));
 }else{
   center*=fract(depth+t*.26)*1.42;
 }
 center=mix(center,scatter+.22*f.b.x*sin(vec2f(t,-t*1.37)+6.*scatter),f.c.w);
 let offset=rot((f.c.y-.5)*TAU)*center*(.25+1.62*f.a.w)*f.bounds.zw;
 var pos=offset+(vec2f(f.b.w,f.c.x)-.5)*2.*f.bounds.zw;
 pos+=f.touch.z*.62*(f.touch.xy-pos)*exp(-dot(f.touch.xy-pos,f.touch.xy-pos)*.58);
 let size=f.shape.x*(.026+.102*sq(depth))*(.64+1.45*pulse);
 let extent=select(vec2f(1.),vec2f(1.75,.55),f.op.y==7.);
 let q=pos+rot(angle+.55*t)*(corner*extent*size*1.62);
 let paint=vec4f((.055+tint(freq))*(.57+.78*pulse),fade(count-j));
 return Mark(vec4f(q*vec2f(1.,-1.)/f.bounds.zw,0.,1.),corner*1.62,paint);
}
@fragment fn stamp(mark:Mark)->@location(0) vec4f{
 let p=mark.local;
 let r=length(p);
 let edge=1.-smoothstep(1.,1.6,r);
 var ink=mark.paint.rgb;
 if(f.op.y==6.){
  let rim=glow((r-.83)*15.);
  let spot=glow(length(p+vec2f(.37,.49))*8.);
  ink=ink*(rim+.22*glow((r-.69)*3.)+.14*glow(r*2.))+vec3f(1.,.91,.8)*(1.4*spot+.17*rim);
 }else if(f.op.y==7.){
  ink=ink*(.17*glow(r)+.98*glow((r-.67)*8.)+.7*glow(p.y*11.)*glow(p.x*2.))+.35*glow(length(p+vec2f(.4,0.))*7.);
 }else{
  let star=glow(42.*p.x)*glow(2.9*p.y)+glow(42.*p.y)*glow(2.9*p.x);
  ink=ink*(.42*glow(3.*r)+1.2*star)+.84*glow(12.*r);
 }
 return vec4f(ink*edge*mark.paint.w,1.);
}

// XY traces are 127 instanced, round-ended segments. Each instance
// shades only its strip, regardless of the size of the output texture.
struct Line {
 @builtin(position) position:vec4f,
 @location(0) local:vec2f,
 @location(1) extent:vec3f,
}
fn scopePoint(u:f32)->vec2f{
 if(f.op.y>=10.){return inkPoint(u);}
 let k=u*(.02+.98*f.c.z);
 let feed=f.op.z;
 let delayed=vec2f(signalAt(k,feed),signalAt(fract(k+.06+.16*f.c.w),feed));
 let channels=vec2f(filtered(k,2.,f.c.w),filtered(k,3.,f.c.w));
 let xy=select(delayed,select(channels,channels.yx,feed==3.),feed>=2.);
 let v=rot((f.c.y-.5)*TAU)*xy*(.06+f.a.w*1.34)*f.shape.x+(vec2f(f.b.w,f.c.x)-.5)*2.*f.bounds.zw;
 return v+f.touch.z*.36*(f.touch.xy-v)*exp(-dot(f.touch.xy-v,f.touch.xy-v)*.9);
}
@vertex fn segment(@builtin(vertex_index) index:u32,@builtin(instance_index) j:u32)->Line{
 let u=f32(j)/127.;
 let p=scopePoint(u);let q=scopePoint(f32(j+1u)/127.);
 let len=length(q-p);
 let dir=select((q-p)/max(len,.00001),vec2f(1.,0.),len<.00001);
 let width=(.003+sq(f.a.z)*.058)*f.shape.x+f.screen.w;
 let corner=array<vec2f,6>(vec2f(0.,-1.),vec2f(1.,-1.),vec2f(1.,1.),vec2f(0.,-1.),vec2f(1.,1.),vec2f(0.,1.))[index];
 let pt=vec2f(corner.x*len+(2.*corner.x-1.)*width*7.,corner.y*width*7.);
 let pos=p+dir*pt.x+vec2f(-dir.y,dir.x)*pt.y;
 return Line(vec4f(pos*vec2f(1.,-1.)/f.bounds.zw,0.,1.),pt,vec3f(len,width,u));
}
@fragment fn xyTrace(line:Line)->@location(0) vec4f{
 let d=length(line.local-vec2f(clamp(line.local.x,0.,line.extent.x),0.))/line.extent.y;
 let repeats=select(1.+f.b.x*4.,1.28,f.op.y>=10.);
 let col=tint(.5+.49*sin(line.extent.z*TAU*repeats-f.clock.x*.5));
 return vec4f((col+.13)*(glow(d)+.31*glow(.28*d))*(1.-smoothstep(5.,7.,d)),1.);
}
fn scopeDrawing(p:vec2f,t:f32,kind:i32)->vec3f{
 if(kind==8){return silk(p,t);}
 if(kind==9){return halo(p,t);}
 let feed=f.op.z;
 let width=.003+sq(f.a.z)*.058+f.screen.w;
 let gain=.06+f.a.w*1.34;
 let repeats=1.+floor(f.b.x*7.99);
 let r=length(p);
 let angle=atan2(p.y,p.x+.00001)/TAU+.5;
 let radial=kind==1||kind==6;
 var x=select(p.x*.28+.5,angle,radial)*repeats;
 var y=select(p.y,r-.63,radial);
 if(kind==6){y=fract(r*1.6-angle+t*.15)-.5;x+=r*.16;}
 let cells=24.+floor(f.c.z*66.);
 let at=select(x,(floor(x*cells)+.5)/cells,kind==3||kind==4);
 let u=abs(fract(at*.5)*2.-1.)*(.05+.95*f.c.z);
 let h=filtered(u,feed,f.c.w)*gain;
 let edge=y-h;
 let gap=abs(fract(x*cells)-.5);
 var energy=glow(edge/width)+.25*glow(.27*edge/width);
 if(kind==2){
 let thick=width+.057+.12*abs(h);
 let v=edge/thick;
 energy+=.58*glow(v)*(.82+.38*sin(v*16.+x*17.-t*3.))+.54*glow((abs(edge)-thick)/width);
 }else if(kind==3){
 energy=glow(length(vec2f(gap*4.,edge/width)));
 }else if(kind==4||kind==5){
 let fill=1.-smoothstep(0.,width,max(min(0.,h)-y,y-max(0.,h)));
 energy=(energy+.72*fill)*select(1.,1.-smoothstep(.31,.44,gap),kind==4);
 }
 return (.13+tint(.5+.48*cos(x*TAU-t*.44+y*1.2)))*energy;
}

@fragment fn generate(@builtin(position) pos:vec4f)->@location(0) vec4f{
 var p=(pos.xy-f.screen.xy)*f.screen.w;
 for(var i=0u;i<u32(f.echo.w);i++){
 let r=f.ripples[i];let v=p-r.xy;
 p-=v*.22*r.w*exp(-sq((length(v)-r.z)*8.));
 }
 let t=f.clock.x;
 let id=select(onlyId,i32(f.op.x),onlyId<0);
 let mode=select(onlyMode,i32(f.op.y),onlyMode<0);
 let gel=id==1&&mode==3;
 let ink=id==0&&(mode==2||mode==15);
 if(!gel&&!ink){
 let v=p-f.touch.xy;p-=v*f.touch.z*.73*exp(-dot(v,v)*1.75);
 }
 p=rot((.5-f.c.y)*TAU)*(p-vec2f(f.b.w-.5,f.c.x-.5)*f.bounds.zw*2.)/f.shape.x;
 var c=vec3f(0.);
 if(id==0){c=field(p,t,mode);}
 else if(id==1){c=geometry(p,t,mode);}
 else if(mode>=14){c=typeset(p,t,mode==14);}
 else{c=scopeDrawing(p,t,mode);}
 return vec4f(clamp(c,vec3f(0.),vec3f(4.)),1.);
}
fn readAt(uv:vec2f)->vec3f{return textureSampleLevel(last,linearClamp,uv,0.).rgb;}
fn other(uv:vec2f)->vec3f{return textureSampleLevel(auxiliary,linearClamp,uv,0.).rgb;}
fn reflected(uv:vec2f)->vec2f{return 1.-abs(fract(uv*.5)*2.-1.);}
fn imageAt(p:vec2f)->vec3f{return readAt(reflected(p/(2.*f.bounds.zw)+.5));}
fn luma(c:vec3f)->f32{return dot(c,vec3f(.24,.62,.14));}
fn turnHue(c:vec3f,h:f32)->vec3f{
 let v=vec3f(.57735027);let a=h*TAU;
 return c*cos(a)+cross(v,c)*sin(a)+v*dot(v,c)*(1.-cos(a));
}
// Radius on a unit wavefront. Fold into one regular sector, then
// intersect the ray with its edge. Star valleys sit at half tip radius.
fn waveRadius(v:vec2f)->f32{
 let shape=i32(f.op.y);
 if(shape==0){return length(v);}
 if(shape==1){return abs(v.y);}
 if(shape==2){return abs(v.x);}
 if(shape==3){return max(abs(v.x),abs(v.y));}
 let n=select(select(5.,6.,shape==7),3.,shape==6);
 let phi=fold(atan2(v.x,-v.y+.000001),n);
 let slope=select(tan(TAU/(2.*n)),1.98,shape==5);
 return length(v)*(cos(phi)+slope*sin(phi));
}
fn processPixel(uv:vec2f,p:vec2f)->vec3f{
 let id=select(onlyId,i32(f.op.x),onlyId<0);
 let a=f.a;let b=f.b;let t=f.clock.x;
 let center=(a.zw-.5)*2.*f.bounds.zw;
 let radius=length(p);
 let angle=atan2(p.y,p.x+.000001);
 if(id==3){return imageAt(rot((a.y-.5)*TAU)*(p-center)/exp2(4.*(a.x-.5)));}
 if(id==4||id==5){
   let pivot=(vec2f(a.w,b.x)-.5)*2.*f.bounds.zw;
   let local=p-pivot;
   let r=length(local);
   if(id==4){return imageAt(pivot+rot((a.x-.5)*9.*exp(-r/(.12+2.*a.y))+t)*local);}
   let n=2.+floor(14.99*a.x);
   let phi=fold(atan2(local.y,local.x+.000001)+t,n)+(a.y-.5)*TAU;
   return imageAt(pivot+r*vec2f(cos(phi),sin(phi)));
 }
 if(id==6){
 let q=(uv-.5)*(1.+floor(a.xy*10.))+.5+vec2f(a.z*2.*floor(uv.y*(1.+floor(a.y*10.))),0.);
 return readAt(select(reflected(q),fract(q),f.op.y==1.));
 }
 if(id==7){
 // Every layer can become the wall. In logarithmic depth each octave
 // covers one doubling of radius, so the rings stay legible down the bore.
 let dive=f.op.y==3.;
 let drift=f.shape.yz*f.bounds.zw;
 let start=p-(vec2f(a.w,b.x)-.5)*2.*f.bounds.zw-drift;
 let bank=select(0.,.36*smoothstep(0.,1.8,length(start)),dive);
 let q=rot(f.shape.x)*(start+bank*drift);
 let radius0=length(q);
 let arc=b.z*min(1.,radius0)*.37;
 let v=q+arc*vec2f(sin(t*.87+1.91*radius0),cos(t*.69-2.17*radius0));
 let hall=f.op.y==2.;
 let r=max(.003,select(length(v),max(abs(v.x),abs(v.y)),hall));
 let z=select(-log2(r)*(.39+1.98*a.x),(.13+1.54*a.x)/r,f.op.y==0.);
 let around=atan2(v.y,v.x+.00001)/TAU;
 // Mirror an integer number of complete tiles across the angle seam.
 let wraps=2.+2.*floor(7.99*b.y);
 let tumble=select(0.,f.shape.w*(wraps*.25)*(.49*sin(.58*t)+.22*cos(.91*t+1.4))*(1.-.55*smoothstep(0.,1.5,r)),dive);
 let stripe=around*wraps+(a.z-.5)*z*2.6+t*select(.14,0.,hall)+tumble;
 var wall=readAt(reflected(vec2f(stripe,z+t)));
 if(dive){
   // Recesses between passing ribs and streaks at the edges of the lanes.
   let rib=abs(fract((z+t)*.5)-.5);
   let edge=abs(fract(stripe)-.5);
   wall=wall*(.53+.56*smoothstep(.0,.28,rib))+
     (.07+wall)*(.48*glow(38.*rib)+.21*glow(64.*edge));
 }
 let fadeIn=select(.12+.12*a.x,.20+.4*a.x,f.op.y==0.);
 let depthLight=.62+.38*smoothstep(.04,.95,r);
 return wall*depthLight*smoothstep(.012,fadeIn,r);
 }
 if(id==8){
 let angle0=(b.w-.5)*TAU;
 var v=rot(-angle0)*(p-(vec2f(a.w,b.x)-.5)*2.*f.bounds.zw);
 if(f.op.y==1.){v.x=0.;}
 if(f.op.y==2.){v.y=0.;}
 let r=waveRadius(v);
 let distance=r-b.z;
 let strength=exp(-2.32*sq(b.y)*max(0.,distance))*smoothstep(-.14,0.,distance);
 return imageAt(p+rot(angle0)*v*(strength*.21*a.x*sin(distance*(5.+45.*a.y)-t*4.)/(.33+r)));
 }
 if(id==9){
 let q=p*(1.+a.y*6.);
 return imageAt(p+a.x*.21*sin(q.yx*1.77+t+sin(2.14*q-1.2*t)+.5*sin(q.yx*5.+t*.58)));
 }
 if(id==10){
 let v=p-center;return imageAt(p+v*(.5-a.x)*2.5*exp(-dot(v,v)/(.06+2.5*a.y)));
 }
 if(id==11){
 let q=rot((a.z-.5)*TAU)*p;
 let x=abs(fract(q.x*(.19+1.6*a.y))*2.-1.);
 return imageAt(p+rot((.5-a.z)*TAU)*vec2f(0.,a.x*.7*filtered(x,f.op.y,a.w)));
 }
 if(id==28){
 // A moving compression followed by a wider trough. Read the underlying
 // picture once, after combining all active displacements.
 var offset=vec2f(0.);
 var shine=0.;
 let width=.043+.23*a.w;
 for(var i=0u;i<u32(f.echo.w);i++){
   let front=f.ripples[i];
   let turn=(f.c.y-.5)*TAU;
   var v=rot(-turn)*(p-front.xy);
   if(f.op.y==1.){v.x=0.;}
   if(f.op.y==2.){v.y=0.;}
   let r=waveRadius(v);
   let d=(r-front.z-f.shape[i])/width;
   let force=front.w*exp(-2.32*sq(b.w)*front.z)*smoothstep(0.,.14,front.z);
   let crest=exp(-d*d);
   offset+=rot(turn)*v/max(.11,length(v))*force*a.y*(.32*crest-.14*exp(-.7*sq(d+1.44)));
   shine+=force*crest;
 }
 let lit=imageAt(p-offset);
 return lit+(.055+lit)*b.x*min(1.,shine)*1.28;
 }
 let c=readAt(uv);
 if(id==12){
 let dt=f.clock.y;let half=.025*pow(88.,a.x);
 let decay=exp2(-dt/half);
 let q=rot((.5-a.z)*dt*4.)*p*exp((.5-a.y)*dt*4.);
 if(f.op.w>.5){return c;}
 var driftUV=a.w*.45*sin(p.yx*4.+sin(3.*p)+t);
 if(f.op.y==3.){
   // Use only the previous frame to advect the previous frame. A tangent
   // to the local luma gradient makes trails curl around their own edges.
   let d=(.002+.037*sq(f.c.x))/f.bounds.zw;
   let u=vec2f(d.x,0.);let v=vec2f(0.,d.y);
   let g=vec2f(luma(other(uv+v))-luma(other(uv-v)),luma(other(uv-u))-luma(other(uv+u)));
   driftUV=g*(2.7*a.w/(.38+length(g)));
 }
 let at=reflected((q+min(dt,.08)*(driftUV+1.45*(b.yz-.5)))/(2.*f.bounds.zw)+.5);
 var prev=other(at);
 if(b.w>0.){
   // Read only the old surface. Spread along the bright edge and
   // sharpen a wider surround. Keep the peak bounded by nearby pigment.
   let d=(.002+.022*sq(f.c.x))/f.bounds.zw;
   let drift=vec2f(cos(t*.63+p.y),sin(t*.63+p.y));
   let u=d*drift; let v=d*vec2f(-drift.y,drift.x);
   let nearby=(other(at-u)+other(at+u)+other(at-v)+other(at+v))*.25;
   let surround=(other(at+2.*(u+v))+other(at-2.*(u+v))+other(at+2.*(u-v))+other(at-2.*(u-v)))*.25;
   // Drive the reaction with a single intensity so colors travel
   // together. New growth cannot exceed the brightest local input.
   let edge=peak(nearby)-peak(surround);
   let ink=mix(prev,nearby,.31);
   let limit=max(peak(prev),peak(nearby));
   let grown=ink*(clamp(peak(ink)+edge*.94,0.,limit)/max(.001,peak(ink)));
   prev=mix(prev,grown,1.-exp(-min(.08,dt)*b.w*30.));
 }
 if(f.op.y==1.){return mix(c,prev,decay*pow(1.-.09*b.x,dt*60.));}
 if(f.op.y==2.){return min(vec3f(3.),prev*decay+c*(1.-decay)*(.6+3.*b.x));}
 return max(c*b.x,prev*decay);
 }
 if(id==30){
   // A slit scan uses one history surface, like Feedback. Keep a live
   // band at the leading edge and carry the older strips away from it.
   let rings=f.op.y==2.;
   let across=f.op.y==1.;
   let lane=select(uv,uv.yx,across);
   let age=select(lane.y,radius,rings);
   let x=select(lane.x,angle/TAU+.5,rings);
   let travel=f.shape.y;
   let wind=(a.w-.5)*travel;
   let start=.004+b.x*.74;
   let wiggle=a.z*.19*sin(TAU*x*2.+t+sin(TAU*x-t));
   let slice=a.y+wiggle+min(0.,age-start);
   let index=select(x,abs(2.*x-1.),rings);
   let strip=reflected(vec2f(index,slice));
   let now=readAt(select(strip,strip.yx,across));
   if(f.op.w>.5){return mix(now,c,smoothstep(start,start+.46,age));}
   let old=lane-vec2f(wind*sin(lane.x*3.14159),travel);
   let circle=rot(-wind*3.)*p*max(0.,1.-travel/max(radius,.001))/(2.*f.bounds.zw)+.5;
   let carried=other(select(select(old,old.yx,across),circle,rings));
   return select(now,carried,age >= start+travel);
 }
 if(id==38){
   let texel=1./vec2f(textureDimensions(auxiliary));
   let u=vec2f(texel.x,0.);
   let v=vec2f(0.,texel.y);
   let slope=vec2f(other(uv+u).x-other(uv-u).x,other(uv+v).x-other(uv-v).x);
   let n=normalize(vec3f(-slope*(1.+4.5*a.w),1.));
   let ray=reflect(vec3f(0.,0.,-1.),n);
   let bent=imageAt(p-.23*a.w*n.xy);
   let ridge=1.-n.z;
   let soft=exp(-9.*sq(ray.y+.44+.13*ray.x));
   let sparkle=pow(fade(dot(ray,normalize(vec3f(-.45,-.56,.81)))),39.);
   let shimmer=b.x*(.6*soft+2.6*sparkle+1.2*ridge)*smoothstep(0.,.12,length(slope));
   var water=bent*(1.+.28*n.y)+shimmer*vec3f(.67,.92,1.);
   if(f.op.y==1.){
     let silver=.13+.65*soft+.48*ray.y+.16*sin(9.*ray.y+4.*ray.x);
     water=bent*(1.+n.y)+b.x*vec3f(.75,.86,1.)*max(0.,silver)+shimmer;
   }
   if(f.op.y==2.){
     let film=.52+.48*cos(vec3f(4.3,2.1,0.)+23.*ridge+4.*ray.y+3.*ray.x+.55*t);
     water=bent*(.49+film)+shimmer*(.12+film)+film*fade(2.*length(slope))*b.x;
   }
   return mix(c,water,b.y);
 }
 if(id==37){
   // Projected grain spacing, with antialiased dot and line edges.
   let period=max(3.*f.screen.w,.005+.065*sq(a.x));
   let grain=rot(a.y*TAU)*p/period;
   let uv0=abs(fract(grain)-.5);
   let aa=.61*f.screen.w/period;
   let value=fade(luma(c)+.5-a.z);
   let paper=vec3f(1.,.961,.876);
   let ink=vec3f(.024,.018,.07)+.28*c;
   let coverage=mix(value,1.-value,a.w);
   var dist=length(uv0)*1.74-sqrt(coverage);
   if(f.op.y==1.){dist=2.*uv0.y-coverage;}
   if(f.op.y==2.){dist=min(uv0.x,uv0.y)*2.-(1.-sqrt(1.-coverage));}
   let dots=1.-smoothstep(-aa,aa,dist);
   let print=mix((.12+1.18*c)*dots,mix(paper,ink,dots),a.w);
   return mix(c,print,b.x);
 }
 if(id==34){
   // Two overlapping scales hide the seam between copies as the
   // log-radius passes an integer. One turn travels across each octave.
   let pos=p-(b.xy-.5)*2.*f.bounds.zw;
   let r=max(.002,select(select(length(pos),max(abs(pos.x),abs(pos.y)),f.op.y==1.),abs(pos.x)+abs(pos.y),f.op.y==2.));
   let angle0=atan2(pos.y,pos.x+.000001);
   let gap=.5+2.3*a.x;
   let depth=log2(r)/gap;
   let page=depth-t;
   let u=fract(page);
   let q=rot((a.z-.5)*TAU*depth+a.w*2.6*depth*abs(sin(angle0)))*pos/r;
   let x=imageAt(q*exp2(gap*(u-.76)));
   let y=imageAt(q*exp2(gap*(u-1.76)));
   let edge=smoothstep(.56,1.,u);
   let portal=mix(x,y,edge)+b.z*.49*min(x,y);
   return mix(c,portal*smoothstep(.0,.025,r)*(.37+.63*smoothstep(.0,.93,r)+b.z*.35),b.w);
 }
 if(id==35){
   // Tilt a reflective surface using the soft silhouette. Preserve
   // narrow pigment lines in the base coat under the broad reflection.
   let stepUV=(.002+.025*a.y)/f.bounds.zw;
   let dx=vec2f(stepUV.x,0.);let dy=vec2f(0.,stepUV.y);
   let slope=vec2f(luma(other(uv+dx))-luma(other(uv-dx)),luma(other(uv+dy))-luma(other(uv-dy)));
   let n=normalize(vec3f(slope*(1.+7.*a.x),1.));
   let r=reflect(vec3f(0.,0.,-1.),n);
   let q=rot(TAU*a.z)*r.xy;
   let arc=q.y+.31*q.x*q.x;
   let narrow=glow((arc-.43)*(.3+b.x)*44.)+.5*glow((arc+.68)*29.);
   let gloss=.16*glow((arc-.33)*4.)+narrow*(.54+b.x);
   let sheen=tint(.5+.49*sin(6.7*n.z-2.*q.x+TAU*a.w));
   let rim=1.-n.z;
   var coat=c*(.46+.6*n.z)+sheen*(rim*.9+gloss*.4)+gloss*vec3f(1.,.91,.84);
   if(f.op.y==1.){coat=(.18+c+.51*sheen)*(.08+1.4*glow((arc+.3)*4.)+.75*rim)+gloss;}
   if(f.op.y==2.){coat=mix(c,imageAt(p+.11*q),.6)*(.44+.5*n.z)+.5*rim*sheen+gloss;}
   return mix(c,coat,b.y*smoothstep(.0,.14,peak(c)+length(slope)));
 }
 if(id==36){
   let state=other(uv);
   let mass=state.y;
   let hue=fade(mass*1.39+.12*state.z+a.w*.64);
   let edge=glow((mass-.18)*33.);
   let pattern=tint(hue)*smoothstep(.035,.39,mass)*1.08+(.24+tint(1.-hue))*edge*b.x*1.48;
   return mix(c,pattern+.17*c+state.z*tint(a.w)*.32,b.y);
 }
 if(id==31){
   // Turn the picture into a displacement field. All distances are
   // measured in stage units so resizing doesn't change the distortion.
   let width=.001+.043*sq(a.y);
   let axis=rot((a.z-.5)*TAU);
   var flow=vec2f(0.);
   if(f.op.y==1.){
     // Treat chroma as a local 2D current. Neutral colors stand still.
     let pigment=(c+imageAt(p+vec2f(width,0.))+imageAt(p+vec2f(0.,width)))/3.;
     flow=vec2f(pigment.r-pigment.g,pigment.b-pigment.g);
   }else{
     let u=vec2f(width,0.); let v=vec2f(0.,width);
     flow=vec2f(luma(imageAt(p-u))-luma(imageAt(p+u)),luma(imageAt(p-v))-luma(imageAt(p+v)));
   }
   let bend=axis*flow*(.55*sq(a.x)/(1.+length(flow)));
   var glass=imageAt(p+bend);
   if(f.op.y==2.){
     glass=vec3f(imageAt(p+bend*(1.+a.w)).r,glass.g,imageAt(p+bend*(1.-a.w)).b);
   }else{
     glass=mix(glass,(imageAt(p+bend*(1.+a.w))+imageAt(p+bend*(1.-a.w)))*.5,a.w);
   }
   return mix(c,glass,b.x);
 }
 if(id==32){
   // Transform a complete second copy of the current image. Feedback
   // is a separate pass, so an echo costs no extra history surface.
   let pivot=(b.xy-.5)*2.*f.bounds.zw;
   let q=rot((a.y-.5)*TAU+t)*(p-pivot)*exp2(2.*(.5-a.x));
   let echo=mix(imageAt(pivot+q),imageAt(pivot+vec2f(-q.x,q.y)),a.w);
   var combined=echo;
   if(f.op.y==0.){combined=c+echo-min(c,vec3f(1.))*echo;}
   if(f.op.y==1.){combined=abs(c-echo);}
   if(f.op.y==2.){combined=max(c,echo);}
   return mix(c,combined,b.z);
 }
 if(id==33){
   // Compare the sharp frame with the reduced, blurred image used by
   // Bloom. The outer edge stays visible even against a black surround.
   let soft=other(uv);
   let radius2=vec2f(.006+.057*a.y)/f.bounds.zw;
   let diag=vec2f(radius2.x,-radius2.y);
   let wide=(other(uv+radius2)+other(uv-radius2)+other(uv+diag)+other(uv-diag))*.25;
   let delta=mix(luma(c)-luma(soft),1.55*(luma(soft)-luma(wide)),b.x);
   let edge=min(1.65,abs(delta)*(.5+8.*sq(a.x)));
   let dye=tint(fract(a.z+.3*edge+.35*luma(soft)));
   var lit=vec3f(0.);
   if(f.op.y==0.){lit=.24*c+edge*(dye+.58*c);}
   if(f.op.y==1.){lit=c+max(0.,-delta)*(.5+10.*a.x)*dye;}
   if(f.op.y==2.){lit=.23*c+(.15+1.25*dye)*max(0.,delta)*(.5+9.*a.x);}
   return mix(c,lit,a.w);
 }
 if(id==29){
   // Directional relief is display-only when placed after Feedback.
   let d=(.001+.015*sq(a.y))/f.bounds.zw;
   let u=vec2f(d.x,0.);let v=vec2f(0.,d.y);
   let slope=vec2f(luma(readAt(uv-u))-luma(readAt(uv+u)),luma(readAt(uv-v))-luma(readAt(uv+v)));
   let normal=normalize(vec3f(slope*(2.+10.*a.x),1.));
   let dir=rot(TAU*a.z)*vec2f(1.,0.);
   let light=dot(normal.xy,dir);
   let metal=(.17+c*.83)*(.38+.86*light)+vec3f(.92,.98,1.)*pow(fade(dot(normal,vec3f(.8*dir,.6))),14.);
   return mix(c,metal,a.w*smoothstep(.0,.08,peak(c)+length(slope)));
 }
 if(id==13){let hue=turnHue(c,a.x+t);return mix(vec3f(luma(c)),hue,a.y*2.)*exp2((a.z-.5)*3.);}
 if(id==14){let n=2.+floor(22.*a.x);return mix(c,round(c*n)/n,a.y);}
 if(id==15){return mix(c,1.-c,a.x);}
 if(id==16){return c+other(uv)*a.x*1.76;}
 if(id==17){
 let q=(rot((a.y-.5)*TAU)*vec2f(1.,0.)+p*a.z*2.)*sq(a.x)*.112;
 return vec3f(imageAt(p+q).r,c.g,imageAt(p-q).b);
 }
 if(id==18){return mix(c,other(uv),a.y);}
 if(id==19){return c*(1.-a.x*smoothstep(.24*a.y,1.+1.2*a.y,length(uv-.5)*2.));}
 if(id==20){
 let m=rot((a.x-.5)*TAU);let q=m*p;
 return imageAt(transpose(m)*vec2f(select(-1.,1.,f.op.y==1.)*abs(q.x+2.*(a.y-.5)),select(q.y,abs(q.y),f.op.y==2.)));
 }
 if(id==21){let cell=2.+floor(sq(a.x)*98.);return mix(c,readAt((floor(uv*f.bounds.xy/cell)+.5)*cell/f.bounds.xy),a.y);}
 if(id==22||id==25){
 var z=vec3f(0.);
 let v=select((p-center)*a.y*.67,rot((a.y-.5)*TAU)*vec2f(a.x*.55,0.),id==25);
 for(var i=0;i<12;i++){z+=imageAt(p-v*f32(i)/12.);}
 return select(c+a.x*z*.16,mix(c,z/12.,a.z),id==25);
 }
 if(id==23){return c*mix(1.,smoothstep(a.x-a.y*.5,a.x+.001+a.y*.5,luma(c)),a.z);}
 if(id==24){let lum=luma(c);return mix(c,tint(fract(a.x+lum*(.4+1.2*a.y)))*smoothstep(0.,.12,lum),a.z);}
 if(id==26){
 let v=p*(.65+3.*a.z);
 let offset=vec2f(noise2(v+t*.43),noise2(v.yx-vec2f(.21,.52)*t))-.5;
 return imageAt(p+offset*a.x*.72);
 }
 let d=(.0008+sq(a.x)*.025);
 let edge=abs(c-imageAt(p+vec2f(d,0.)))+abs(c-imageAt(p+vec2f(0.,d)));
 return mix(c,edge*(1.+5.*a.y),a.z);
}
// A mask samples this effect's untouched input, before any coordinate
// changes. Painted bits are shared with the editor, low bit first.
fn brushBit(ij:vec2i)->f32{
 let j=u32(clamp(ij.y,0,23));
 let row=f.stencil[j/4u][j%4u];
 let bit=(row>>u32(clamp(ij.x,0,31)))&1u;
 return select(0.,f32(bit),all(ij>=vec2i(0))&&all(ij<vec2i(32,24)));
}
fn brushWeight(uv:vec2f)->f32{
 let p=uv*vec2f(32.,24.)-.5;
 let cell=vec2i(floor(p));
 let t=fract(p);
 return mix(mix(brushBit(cell),brushBit(cell+vec2i(1,0)),t.x),
            mix(brushBit(cell+vec2i(0,1)),brushBit(cell+vec2i(1,1)),t.x),t.y);
}
fn masked(uv:vec2f,col:vec3f)->vec4f{
 let kind=i32(f.area.x);
 if(kind==0){return vec4f(col,1.);}
 let source=readAt(uv);
 let level=f.area.y;
 let feather=.004+.48*f.area.z;
 let lum=luma(source);
 var d=lum-level;
 if(kind==2){d=-d;}
 if(kind==3){d=.148-abs(d);}
 if(kind==4){
    let x=vec2f(.003/f.bounds.z,0.);
    let y=vec2f(0.,.003/f.bounds.w);
    let slope=vec2f(luma(readAt(uv+x)-readAt(uv-x)),luma(readAt(uv+y)-readAt(uv-y)));
    d=2.6*length(slope)-level;
 }
 if(kind>=5){
   let q=uv-vec2f(f.area.w,f.offset.x);
   d=level*1.86-length(2.*q*f.bounds.zw);
   if(kind>=7){
     let fit=max(vec2f(1.),vec2f(.75*f.bounds.z/f.bounds.w,1.333333*f.bounds.w/f.bounds.z));
     let p=q*fit*exp2(4.*(.5-level))+.5;
     let k=sq(f.area.z)*.058;
     var weight=brushWeight(p);
     if(k>.005){
       weight=(weight*2.+brushWeight(p+vec2f(k,0.))+brushWeight(p-vec2f(k,0.))+
                 brushWeight(p+vec2f(0.,k))+brushWeight(p-vec2f(0.,k)))/6.;
     }
     d=weight-.5;
   }
   if(kind==6||kind==8){d=-d;}
 }
 return vec4f(mix(source,col,smoothstep(-feather,feather,d)),1.);
}
@fragment fn effect(@builtin(position) pos:vec4f)->@location(0) vec4f{
 let uv=pos.xy/f.bounds.xy;
 return masked(uv,clamp(processPixel(uv,(uv-.5)*2.*f.bounds.zw),vec3f(0.),vec3f(4.)));
}
@fragment fn reduce(@builtin(position) pos:vec4f)->@location(0) vec4f{
 let uv=pos.xy/ceil(f.bounds.xy*.25);
 let d=1./f.bounds.xy;
 let a=readAt(uv+d);let b=readAt(uv-d);
 let c=readAt(uv+vec2f(d.x,-d.y));let e=readAt(uv+vec2f(-d.x,d.y));
 let average=(a+b+c+e)*.25;
 if(f.op.x==36.){return vec4f(mix(average,max(max(a,b),max(c,e)),.55),1.);}
 return vec4f(average,1.);
}
@fragment fn blur(@builtin(position) pos:vec4f)->@location(0) vec4f{
 let uv=pos.xy/ceil(f.bounds.xy*.25);
 let radius=select(f.a.y,f.a.x,f.op.x==18.);
 let d=select(vec2f(1.,0.),vec2f(0.,1.),f.op.w>.5)*(.002+radius*.019)/f.bounds.zw;
 var c=vec3f(0.);
 for(var i=-4;i<=4;i++){
  let z=readAt(uv+d*f32(i));
  let weight=select(1.,smoothstep(f.a.z,f.a.z+.26,luma(z)),f.op.x==16.&&f.op.w<.5);
  c+=z*(weight*(5.-abs(f32(i)))/25.);
 }
 return vec4f(c,1.);
}
@fragment fn composite(@builtin(position) pos:vec4f)->@location(0) vec4f{
 let uv=pos.xy/f.bounds.xy;
 let base=readAt(uv);let top=other(uv);let alpha=f.b.z;
 var col=top;
 switch(i32(f.op.y)){
 case 0:{col=base+top-min(vec3f(1.),base)*min(vec3f(1.),top);}
 case 1:{col=base+top;}
 case 2:{col=base*(1.-fade(peak(top)));}
 case 4:{col=base*top;}
 case 5:{col=abs(base-top);}
 case 6:{col=base*fade(luma(top));}
 case 7:{col=max(base,top);}
 case 8:{
   // The top layer is a height field. Opacity scales the distance of
   // the bend, so even a subtle lens can keep the image below in focus.
   let d=.008/f.bounds.zw;
   let x=vec2f(d.x,0.);let y=vec2f(0.,d.y);
   let slope=vec2f(luma(other(uv+x)-other(uv-x)),luma(other(uv+y)-other(uv-y)));
   let warp=.38*alpha*slope/((.44+length(slope))*f.bounds.zw);
   return vec4f(readAt(reflected(uv+warp)),1.);
 }
 default:{}
 }
 return vec4f(min(vec3f(4.),mix(base,col,alpha)),1.);
}
@fragment fn present(@builtin(position) pos:vec4f)->@location(0) vec4f{
 let uv=pos.xy/f.bounds.xy;
 var c=readAt(uv);
 if(f.op.w<1.){c=mix(other(uv),c,smoothstep(0.,1.,f.op.w));}
 // Compress the brightest channel first so saturated highlights keep
 // their hue. Gradually mix white back into genuinely hot cores.
 let light=peak(c);
 let soft=min(light,.65)+.35*(1.-exp(-max(0.,light-.65)/.35));
 let mapped=mix(c*(soft/max(.0001,light)),min(c,vec3f(1.)),.48*smoothstep(.72,2.6,light));
 let grain=(hash(pos.xy)-.5)*.008;
 return vec4f(mapped+vec3f(.009,.008,.022)+grain,1.);
}


// A swept, depth-tested mesh for the Bends variant. Keep ring boundaries
// and material coordinates fixed in the world while the eye moves along it.
struct Flight {
 @builtin(position) clip:vec4f,
 @location(0) wall:vec2f,
 @location(1) distance:f32,
}
fn pathAt(i:u32)->vec3f{
 let lane=i & 3u;
 let bucket=i>>2u;
 return vec3f(f.bins[bucket][lane],f.scope[bucket][lane],f.side[bucket][lane]);
}
fn heading(i:u32)->vec3f{return normalize(pathAt(i+1u)-pathAt(i-1u));}
fn across(axis:vec3f)->vec3f{return normalize(vec3f(axis.z,0.,-axis.x));}
@vertex fn ride(@builtin(vertex_index) vertexId:u32,@builtin(instance_index) span:u32)->Flight {
 // Close the far end with a depth-tested, fully fogged triangle.
 // Unmasked tubes can use the black clear color for the same pixels.
 if(span==0u){
   let xy=vec2f(f32((vertexId<<1u)&2u),f32(vertexId&2u))*2.-1.;
   return Flight(vec4f(xy,.99999,1.),vec2f(0.),20.);
 }
 let i=span+(vertexId&1u);
 let z=f.shape.y+.3*f32(i);
 let t=fract(f.shape.z);
 let u=f32(vertexId>>1u)/80.;
 let tangent=heading(i);
 let right=across(tangent);
 let up=cross(tangent,right);
 let phi=TAU*u;
 let arch=select(1.,.97+.095*cos(phi*8.+sin(z*.96))+.06*cos(3.9*z),f.op.y==5.);
 let world=pathAt(i)+arch*(cos(phi)*right+sin(phi)*up);
 // The camera runs between samples 9 and 10. Hermite interpolation
 // matches each ring's tangent when crossing a sample boundary.
 let eye=mix(pathAt(9u),pathAt(10u),t*t*(3.-2.*t))+
    .3*t*(1.-t)*((1.-t)*heading(9u)-t*heading(10u));
 let look=normalize(mix(heading(10u),heading(11u),t));
 let x=across(look);
 let y=cross(look,x);
 let bank=dot(x,mix(heading(13u)-heading(8u),heading(14u)-heading(9u),t));
 let relative=world-eye;
 let depth=dot(relative,look);
 // Slide the eye inside the bore. Near walls move faster than distant
 // rings, while the vanishing point leads into the turn.
 let steer=f.touch.xy*vec2f(1.,-1.);
 let view=rot(f.shape.x-.49*bank)*vec2f(dot(relative,x),dot(relative,y))-.34*steer;
 let lens=1.02+.62*f.a.x;
 let offset=vec2f(f.a.w-.5,.5-f.b.x)*1.55+.24*steer;
 var v:Flight;
 v.clip=vec4f(view*lens/f.bounds.zw+depth*offset,depth-.025,depth);
 v.wall=vec2f(u,z);
 v.distance=max(length(relative),.3*(f32(i)-f.shape.z));
 return v;
}
@fragment fn passage(v:Flight)->@location(0) vec4f{
 let z=v.wall.y;
 let wraps=2.+2.*floor(7.99*f.b.y);
 let u=v.wall.x+(f.a.z-.5)*z*.12;
 let tex=readAt(reflected(vec2f(u*wraps,.275*z)));
 let angle=TAU*u;
 if(f.op.y==5.){
   let ribs=abs(fract(z*.62+.13*cos(8.*angle))-.5);
   let width=.013+.31*fwidth(z);
   let trim=glow(ribs/width)*.024/width;
   let seamWidth=.0145+1.5*fwidth(angle);
   let seams=glow(sin(4.*angle)/seamWidth)*.0145/seamWidth;
   let enamel=tint(.5+.48*cos(z*.65+angle*3.));
   let wash=tex*(.74+.32*sin(8.*angle+.48*z))+.034*enamel;
   let fog=exp(-.021*v.distance*v.distance);
   let lit=wash+(.28+enamel+.25*tex)*(.66*trim+.46*seams);
   return masked(v.clip.xy/f.bounds.xy,mix(.034*enamel,lit,fog)*(1.-smoothstep(11.,15.,v.distance)));
 }
 let around=abs(fract(8.*u+.5)-.5);
 // The two rails, illuminated sleepers and seals are fixed to the pipe.
 // Keep a stable up direction even when the incoming picture twists.
 let railDist=abs(abs(cos(TAU*v.wall.x))-.54);
 let bottom=smoothstep(.2,.5,-sin(TAU*v.wall.x));
 let width=max(.001,fwidth(z)*.25);
 let ring=abs(fract(z*.63+.5)-.5);
 let dash=abs(fract(z*2.52)-.5);
 let rail=glow(railDist/.013)+.32*glow(railDist/.044);
 let hoop=glow(ring/(.010+width))*.016/(.016+width);
 let panel=smoothstep(.025,.085,ring)*smoothstep(.012,.08,around);
 let lights=mix(vec3f(.05,.55,1.),vec3f(.41,.14,1.),smoothstep(-.6,.8,sin(angle)));
 let tile=.75+.25*smoothstep(.055,.14,dash);
 let emit=(.13+tex*.27+lights)*(.86*hoop+1.12*glow(53.*around)*tile);
 let piping=vec3f(1.,.38,.07)*rail*(.66+bottom)*(.48+.52*smoothstep(.12,.17,dash));
 let shade=.25+.75*panel;
 let wall=(tex*.74+vec3f(.04,.066,.125))*shade+emit+piping;
 let fog=exp(-.018*v.distance*v.distance);
 let color=mix(vec3f(.023,.092,.195),wall,fog);
 return masked(v.clip.xy/f.bounds.xy,color*(1.-smoothstep(11.,15.,v.distance)));
}

// A row is a captured audio trace. The newest one spans the horizon.
// Give the mesh real depth so the back of a hill disappears as we fly.
struct Ridge {
 @builtin(position) position: vec4f,
 @location(0) grid: vec2f,
 @location(1) height: f32,
 @location(2) fog: f32,
}
fn recorded(x:i32,y:i32)->f32{
 return (textureLoad(auxiliary,vec2i(x,y),0).r*255.-128.)/127.;
}
@vertex fn ridge(@builtin(vertex_index) id:u32,@builtin(instance_index) span:u32)->Ridge{
 let k=i32(id>>1u);
 let row=i32(span+(id&1u));
 let age=(f32(row)+f.shape.y)/96.;
 let z=1.02+12.*(1.-age);
 let j=f32(k)/127.;
 let u=j*f.c.z*127.;
 let h=mix(recorded(i32(u),row),recorded(min(127,i32(u)+1),row),fract(u));
 let height=h*(.2+4.4*f.a.w);
 // Widen the far edge to keep the wave in view on wide displays.
 let x=(j-.5)*(9.+z*1.5)/f.shape.x;
 let dip=.16+(.5-f.c.x)*1.8;
 let screen=rot((.5-f.c.y)*TAU)*vec2f((x+(f.b.w-.5)*5.)*1.66*f.bounds.z,(height-1.12)*1.75+dip*z*f.bounds.w);
 let clip=vec4f(screen/f.bounds.zw,z-.1,z);
 return Ridge(clip,vec2f(f32(k),f32(row)),height,1.-age);
}
@fragment fn land(q:Ridge)->@location(0) vec4f{
 let delta=max(fwidth(q.grid),vec2f(.001));
 let distance=abs(fract(q.grid+.5)-.5)/delta;
 let wires=glow(distance.x/(.18+1.4*f.a.z))*f.b.x;
 let ridgeLine=glow(distance.y/(.31+1.8*f.a.z));
 let strand=max(wires,ridgeLine)+.29*glow(distance.y/(1.+3.*f.a.z));
 let color=tint(.33+.4*q.fog+.35*q.height+.1*sin(q.grid.x*.09-f.clock.x));
 let energy=.85+.62*min(abs(q.height),1.5);
 let surface=(color+.035)*((.09+.08*q.fog)+strand*energy);
 let haze=smoothstep(.62,1.03,q.fog);
 return vec4f(mix(surface,tint(.88)*(.48+strand*.4),haze*.69)*(1.-smoothstep(.82,1.,q.fog)),1.);
}

// Six five-bit rows, top first. 0-9 and A-Z, drawn directly in the shader.
const alphabet=array<u32,36>(
 0x1d18c62eu,0x1c421184u,0x3e41062eu,0x3d10983eu,0x5f928c2u,0x1d10fa1fu,0x1d18fa0eu,0x1082083fu,0x1d18ba2eu,0x1c17c62eu,
 0x231fc62eu,0x3d18fa3eu,0x1f08420fu,0x3d18c63eu,0x3f087a1fu,0x21087a1fu,0x1f1bc20fu,0x2318fe31u,0x1c42108eu,
 0x19210847u,0x234c5251u,0x3f084210u,0x2318d771u,0x233ad731u,0x1d18c62eu,0x210f463eu,0x1b2ac62eu,0x232f463eu,
 0x3c10ba0fu,0x842109fu,0x1d18c631u,0x8a8c631u,0x155ac631u,0x22a21151u,0x8422a31u,0x3e82083fu);
fn typeset(p:vec2f,t:f32,rain:bool)->vec3f{
 let grid=p*vec2f(17.,13.)*select(1.-.88*smoothstep(.68,1.,f.a.x),1.,rain)+.5;
 let cell=floor(grid);
 let local=fract(grid);
 let x=abs(2.*fract((cell.x+17.)/68.)-1.);
 let column=hash(vec2f(cell.x,f.clock.w));
 let run=9.+floor(22.*column);
 let speed=(7.+16.*column);
 let age=fract((t*speed-cell.y)/run+hash(vec2f(cell.x,4.1)));
 let tail=age*run;
 let at=i32(floor(x*127.));
 var amp=0.;
 var power=0.;
 var spark=0.;
 if(rain){
   amp=recorded(at,i32(tail));
   let streak=1.-smoothstep(.02,.12+.85*f.a.z,age);
   spark=1.-smoothstep(.25,1.45,tail);
   power=streak*(.26+abs(amp)*2.2+.41*column);
 }else{
   amp=filtered(x,f.op.z,f.c.w);
   let d=abs(cell.y+round(amp*f.a.w*13.*(1.-smoothstep(.68,1.,f.a.x))));
   power=glow(d/(.26+2.*f.a.z))*(.8+abs(amp));
   spark=.48*glow(d);
 }
 let offset=select(.5,0.,f.op.z==1.);
 let value=fade(f.b.x+(amp+offset)*f.a.w);
 let count=select(select(10u,26u,f.c.z>.335),36u,f.c.z>.665);
 let index=min(count-1u,u32(value*f32(count)))+select(0u,10u,count==26u);
 let v=local*vec2f(7.,8.)-1.;
 let ij=vec2u(clamp(floor(v),vec2f(0.),vec2f(4.,5.)));
 let bit=(alphabet[index]>>(ij.y*5u+4u-ij.x))&1u;
 let dist=abs(v-vec2f(ij)-.5);
 let aa=clamp(.43*fwidth(v),vec2f(.05),vec2f(.48));
 let mark=1.-smoothstep(.44-aa,.44+aa,dist);
 let single=!rain&&f.a.x>.995;
 let light=mark.x*mark.y*f32(bit)*select(1.,0.,single&&any(cell!=vec2f(0.)));
 let dye=tint(.28+.41*value+.18*column+.14*sin(.14*cell.x+t));
 return (dye*power+spark*vec3f(.84,1.,.97))*(light+select(.036,0.,single)*glow(length(local-.5)*2.8));
}

// A family of projected ribbons. Each strand keeps a stable phase and
// frequency assignment when Count changes. Only the strips shade pixels.
struct Fiber {
 @builtin(position) pos:vec4f,
 @location(0) local:vec2f,
 @location(1) color:vec3f,
}
fn threadPoint(x:f32,seed:f32,bin:f32,env:f32)->vec3f{
 let a=f.a;let b=f.b;let t=f.clock.x;
 let lengthwise=x*TAU;
 let spread=f.c.w;
 let spin=b.x*2.-1.;
 let phase=TAU*seed;
 var p=vec3f(0.);
 if(f.op.y==9.){
   let orbit=lengthwise+t*.32;
   let twist=3.*lengthwise+phase+t*.84+spin*2.8*sin(2.*lengthwise-t);
   let v=cos(twist);
   let r=.74+(.11+.29*spread+.12*env)*v+.11*cos(5.*orbit+t)+.17*env;
   p=vec3f(r*cos(2.*orbit),r*sin(2.*orbit),(.19+.6*spread)*sin(twist)+.24*cos(orbit*3.+t));
   p=vec3f(p.x,rot(.53*sin(.73*t)+.5*spin)*p.yz);
 }else if(f.op.y==10.){
   let u=t*(.45+.63*bin)+phase-(1.-x)*(.23+2.5*spread);
   let lane=sin(phase*7.+.33*t);
   let r=.82+.46*lane*spread+.25*env+.16*sin(3.*u+phase);
   p=vec3f(r*cos(u),r*sin(u),.4*sin(phase+u*.71));
   p=vec3f(p.x,rot(1.09+.66*lane+spin*sin(u+3.*phase))*p.yz);
   p=vec3f(rot(.42*t+spin*2.2*lane)*p.xy,p.z);
 }else{
   // Stagger the launch times. A finite tail vanishes above the jet.
   let age=fract(seed+t*(.17+.2*bin));
   let q=max(0.,age-(1.-x)*(.09+.57*spread));
   let velocity=2.9+1.64*bin+1.03*env;
   let out=q*(.22+2.4*spread)*(.3+bin);
   let az=24.*phase+spin*5.*q+t*.6;
   p=vec3f(cos(az)*out,.74-q*velocity+q*q*4.,sin(az)*out*.45);
 }
 let projected=p.xy*f.shape.x*2.15/max(1.,2.43-p.z);
 var q=rot((f.c.y-.5)*TAU)*projected+(vec2f(b.w,f.c.x)-.5)*2.*f.bounds.zw;
 let diff=f.touch.xy-q;
 q+=diff*.58*f.touch.z*exp(-dot(diff,diff));
 return vec3f(q,p.z);
}
@vertex fn strand(@builtin(vertex_index) v:u32,@builtin(instance_index) id:u32)->Fiber{
 let j=f32(id);
 let u=f32(v>>1u)/128.;
 let signX=f32(v&1u)*2.-1.;
 let seed=fract(j*.618034+.017*f.clock.w);
 let bin=fract(j*.322917+.19*seed);
 let env=f.c.z*spectrum(bin);
 let p=threadPoint(u,seed,bin,env);
 let tangent=threadPoint(u+.001,seed,bin,env).xy-p.xy;
 let dir=vec2f(-tangent.y,tangent.x)/max(.000001,length(tangent));
 let luminous=select(1.,u*u,f.op.y!=9.);
 let width=(.003+sq(f.a.w)*.07+1.3*f.screen.w)*(.71+.76*env+.25*p.z)*(.33+.67*luminous);
 let center=p.xy+dir*width*signX;
 let count=8.+176.*f.a.z;
 let age=fract(seed+f.clock.x*(.17+.2*bin));
 let life=select(1.,1.-smoothstep(.85,1.,age),f.op.y==11.);
 let gain=life*min(1.,sqrt(78./count));
 let intensity=select(.13+.58*env,.38+1.51*env,f.op.y!=9.)*(.85+.42*p.z)*luminous*fade(count-j)*gain;
 let color=tint(.08+.82*bin+.09*sin(u*TAU+f.clock.x))+.05;
 return Fiber(vec4f(center*vec2f(1.,-1.)/f.bounds.zw,0.,1.),vec2f(signX,u),color*intensity);
}
@fragment fn fiber(v:Fiber)->@location(0) vec4f{
 let d=v.local.x;
 let head=select(0.,exp(75.*(v.local.y-1.)),f.op.y!=9.);
 return vec4f(v.color*(glow(6.*d)+.33*glow(2.5*d)+head*2.2)*(1.-d*d),1.);
}

// Gray-Scott reaction and diffusion. The first two channels are chemical
// concentrations. The third is a slowly fading trace of the incoming paint.
fn chemical(pixel:vec2i)->vec2f{
 let p=clamp(pixel,vec2i(0),vec2i(textureDimensions(last))-1);
 let value=textureLoad(last,p,0);
 return select(vec2f(1.,0.),value.rg,value.a>.5);
}
@fragment fn grow(@builtin(position) pos:vec4f)->@location(0) vec4f{
 let uv=pos.xy/vec2f(textureDimensions(last));
 let i=vec2i(pos.xy);
 let x=vec2i(1,0);let y=x.yx;
 let initial=textureLoad(last,i,0);
 if(f.shape.x<=0.){return initial;}
 if(f.op.x==38.){
   // One damped height field per Water block. Clamp at the shore so a
   // crest reflects. No step moves more than .65 cells per axis.
   let size=vec2i(textureDimensions(last));
   let hi=size-vec2i(1);
   let lap=textureLoad(last,min(i+x,hi),0).r+textureLoad(last,max(i-x,vec2i(0)),0).r+
           textureLoad(last,min(i+y,hi),0).r+textureLoad(last,max(i-y,vec2i(0)),0).r-4.*initial.x;
   let speed=.14+.51*f.a.y;
   let dt=f.shape.x;
   let image=luma(other(uv));
   let light=image/(.28+image);
   let pos=(uv-f.b.zw)*vec2f(size)/(1.9+10.*sq(f.c.x));
   let splash=exp(-dot(pos,pos))*f.a.x;
   // A held note can leave a wake but cannot keep raising the whole pool.
   let pressure=(light-initial.z)*.21*f.c.y+max(0.,splash-initial.w)*.86;
   let v=(initial.y+dt*(speed*speed*lap-.0012*initial.x)+speed*pressure)*
          exp(-dt*(.009+.098*sq(f.a.z)));
   let h=initial.x+dt*v;
   return vec4f(clamp(h,-3.,3.),clamp(v,-1.5,1.5),light,splash);
 }
 let here=chemical(i);
 let lap=.2*(chemical(i+x)+chemical(i-x)+chemical(i+y)+chemical(i-y))+
         .05*(chemical(i+x+y)+chemical(i+x-y)+chemical(i-x+y)+chemical(i-x-y))-here;
 let turn=f.a.z*(uv.yx-.5)*vec2f(1.,-1.);
 let wind=turn*sin(6.*uv.x+4.*uv.y+f.clock.x)*.88;
 let neighbor=readAt(uv+wind/vec2f(textureDimensions(last))).rg;
 let drift=select(vec2f(0.),(neighbor-here)*.53,initial.a>.5);
 let rate=select(select(.033,.048,f.op.y==1.),.029,f.op.y==2.);
 let loss=select(select(.059,.065,f.op.y==1.),.056,f.op.y==2.);
 let work=here.x*here.y*here.y;
 let reaction=vec2f(rate*(1.-here.x)-work,work-(rate+loss)*here.y);
 let source=peak(other(uv));
 let seed=f.a.x*smoothstep(.95-.87*f.a.x,1.12-.79*f.a.x,source);
 let pigment=max(initial.b*(1.-.033*f.shape.x),seed);
 let dust=noise2(pos.xy*.12+f.clock.w);
 let spawn=seed*smoothstep(.28,.72,dust);
 let update=clamp(here+f.shape.x*(vec2f(.83,.41)*lap+reaction+drift),vec2f(0.),vec2f(1.));
 // A fresh stroke also cuts channels through mature growth. Only
 // rising light etches, so sustained notes can't scrub the patch clean.
 let erode=fade(1.5*(seed-initial.b))*(1.-smoothstep(.26,.55,dust));
 let paint=vec2f(min(update.x,1.-.8*spawn),max(update.y,spawn*.68));
 return vec4f(mix(paint,vec2f(1.,0.),erode),pigment,1.);
}

// Velocity-aligned streaks. Only the handful of covered pixels per
// particle pay for the luminous core and the broad, colored halo.
struct Flare {
 @builtin(position) position:vec4f,
 @location(0) xy:vec2f,
 @location(1) dye:vec3f,
 @location(2) tail:f32,
 @location(3) shine:vec3f,
}
@vertex fn sparkVertex(@builtin(vertex_index) id:u32,@location(0) movement:vec4f,
                       @location(1) life:vec4f,@location(2) shade:vec4f)->Flare{
 let corner=array<vec2f,6>(vec2f(-1.,-1.),vec2f(1.,-1.),vec2f(1.,1.),vec2f(-1.,-1.),vec2f(1.,1.),vec2f(-1.,1.))[id];
 let age=fade(life.x*life.y);
 let intensity=sq(1.-age*age);
 let depth=shade.x;
 let pulse=.78+.22*sin(shade.y+life.x*shade.w*11.);
 let radius=max(1.86*f.screen.w,(.009+.095*sq(f.a.x))*life.w*(.6+.5*depth)*(.71+.29*intensity));
 let speed=length(movement.zw);
 let dir=select(movement.zw/max(.0001,speed),vec2f(1.,0.),speed<.0001);
 let tail=select(0.,min(4.8,.045*speed/radius),f.op.z==0.);
 let phase=shade.y+life.x*shade.w*3.;
 let roll=select(dir,vec2f(cos(phase),sin(phase)),f.op.z>=2.);
 let glint=vec3f(sin(phase*2.3),cos(phase*.55),.85*f.screen.w/radius);
 let xy=vec2f(corner.x*(1.+tail*.5)-tail*.5,corner.y);
 let p=movement.xy+movement.zw*f.shape.y+(roll*xy.x+vec2f(-roll.y,roll.x)*xy.y)*radius;
 let hue=.08+.82*life.z+.08*age;
 let color=(.03+tint(hue))*intensity*pulse*shade.z*(.58+.65*depth);
 return Flare(vec4f(p*vec2f(1.,-1.)/f.bounds.zw,0.,1.),xy,color,tail,glint);
}
@fragment fn spark(v:Flare)->@location(0) vec4f{
 let p=v.xy;
 let aa=v.shine.z;
 if(f.op.z==1.){
   // Thin film, with colored interference bands near the silhouette.
   let r=length(p);
   let rim=1.-smoothstep(.017,.04+aa,abs(r-.81));
   let n=sqrt(max(0.,1.-sq(r/.82)));
   let film=vec3f(.61)+.39*cos(vec3f(1.,3.,5.)+9.*n+3.*p.y+.72*v.shine.x);
   let shine=glow(length(p-vec2f(-.31,-.45))*10.)+.31*glow(length(p-vec2f(.44,.15))*7.);
   let edge=pow(1.-n,2.3);
   let cover=1.-smoothstep(.76,.84+aa,r);
   return vec4f((v.dye+.18*v.dye.brg)*((.17+film)*(1.7*rim+.82*cover*edge+.09*cover)+shine*2.4),1.);
 }
 if(f.op.z==2.){
   // Slowly turning diffraction spikes and a soft center.
   let r=length(p);
   let beam=glow(22.*min(abs(p.x),abs(p.y)))*(1.-smoothstep(0.,1.,r));
   return vec4f((v.dye+.13*v.dye.gbr)*(2.17*beam+3.2*glow(8.*r)+.22*glow(2.*r))*(1.-smoothstep(.74,1.,r)),1.);
 }
 if(f.op.z==3.){
   // A foil strip tumbles about its short axis and catches light.
   let q=abs(p)-vec2f(.11+.36*abs(v.shine.x),.8);
   let foil=1.-smoothstep(-aa,aa,max(q.x,q.y));
   let light=.59+.88*sq(v.shine.y)+1.6*glow(11.*(v.shine.x+p.y*.12));
   return vec4f((v.dye+.21*v.dye.brg)*foil*light,1.);
 }
 let d=length(p-vec2f(clamp(p.x,-v.tail,0.),0.));
 let light=(1.-smoothstep(.2,1.,d))*(2.7*glow(10.*d)+.36*glow(3.*d));
 let taper=smoothstep(-1.-v.tail,.08,p.x);
 return vec4f(v.dye*(light*taper+1.3*glow(length(p)*8.)),1.);
}

// Each row of 64 beads sees the same 64 bands as the scopes. All
// positions are in object space until the final perspective projection.
struct Bead {
 @builtin(position) clip:vec4f,
 @location(0) local:vec2f,
 @location(1) color:vec3f,
 @location(2) detail:vec2f,
}
@vertex fn pointField(@builtin(vertex_index) vertexId:u32,@builtin(instance_index) id:u32)->Bead{
 let mode=i32(f.op.y);
 let t=f.clock.x;
 let rows=round(5.+43.*f.a.z);
 let row=f32(id/64u);
 let u=f32(id%64u)/64.;
 let v=(row+.5)/rows;
 let twist=f.b.x;
 let theta=u*TAU;
 let phi=v*TAU;
 let envelope=spectrum(abs(2.*u-1.));
 let signedWave=filtered(v,0.,.36);
 let lift=f.c.z*(.59*envelope+.28*signedWave);
 var xyz=vec3f(0.);
 var hue=v;
 if(mode==6){
   // Latitude rings with a travelling pulse through the meridians.
   let lat=(v-.5)*3.12;
   let lon=theta+sin(3.*lat+t*1.4)*twist*.85;
   xyz=vec3f(cos(lat)*cos(lon),sin(lat),cos(lat)*sin(lon))*(.78+lift);
   hue=.12+.72*v+.13*cos(theta*3.+t);
 }else if(mode==7){
   // Stagger the period of each pendulum. A travelling bend down
   // the thread lets a note pluck different parts of it.
   let along=f32(id%64u)/63.;
   let swing=sin(t*(1.67+1.17*v)+phi*twist*2.3);
   let arm=along*1.48;
   let angle=swing*(.43+.62*twist)+lift;
   xyz=vec3f((v-.5)*2.69,-.76+arm*cos(angle),arm*sin(angle));
   xyz.x+=.19*sin(angle*2.6)*along;
   hue=.77*v+.2*along;
 }else if(mode==8){
   // The ring's cross section curls independently of its orbit.
   let sweep=phi+theta*2.+t;
   let tube=.19+.12*sin(theta*3.+t)*twist+.41*lift;
   let radius=.77+tube*cos(sweep);
   xyz=vec3f(cos(theta)*radius,sin(theta)*radius,tube*sin(sweep)+.45*twist*sin(theta*3.+t));
   hue=.5+.42*cos(sweep-2.*theta)+lift*.21;
 }else{
   // Distribute points down three spiral arms, preserving their
   // identity when Sound changes their distance from the disk.
   let r=sqrt((f32(id)+.5)/(64.*rows));
   let spin=TAU*f32(id%3u)/3.+r*(1.+11.*twist)-t/(.5+r)+hash(vec2f(f32(id),.7))*.86;
   xyz=vec3f(r*cos(spin),r*sin(spin),lift+.18*(hash(vec2f(7.,f32(id)))-.5)) * 1.36;
   hue=r;
 }
 let angle=(f.a.w-.5)*TAU+f.touch.y*1.55;
 let xz=rot(select(t*.69,.45*sin(.67*t),mode==7)+f.touch.x*1.38)*xyz.xz;
 let yz=rot(angle)*vec2f(xyz.y,xz.y);
 let depth=clamp(.49+.32*yz.y,.08,1.);
 let projection=3.2/max(1.4,3.2-yz.y);
 let center=rot((f.c.y-.5)*TAU)*vec2f(xz.x,yz.x)*projection*f.shape.x+(vec2f(f.b.w,f.c.x)-.5)*2.*f.bounds.zw;
 let tip=mode==7&&id%64u==63u;
 let r=max(f.screen.w*1.32,(.006+.052*sq(f.c.w))*projection*f.shape.x*(.87+.62*lift)*select(1.,2.8,tip));
 let corner=array<vec2f,6>(vec2f(-1.,-1.),vec2f(1.,-1.),vec2f(1.,1.),vec2f(-1.,-1.),vec2f(1.,1.),vec2f(-1.,1.))[vertexId];
 let p=center+corner*r;
 let color=(tint(fade(hue))+.016)*(.07+1.33*depth*depth)*(1.+.9*lift);
 return Bead(vec4f(p*vec2f(1.,-1.)/f.bounds.zw,0.,1.),corner,color,vec2f(f.screen.w/r,depth));
}
@fragment fn bead(v:Bead)->@location(0) vec4f{
 let d=length(v.local);
 let edge=.045+.36*v.detail.x;
 let body=1.-smoothstep(.49-edge,.49+edge,d)*(1.-smoothstep(.76,1.,d));
 let gleam=glow(8.*length(v.local+vec2f(.18,.21)));
 let halo=glow(2.65*d);
 let color=v.color*(body*(.86-.67*v.local.y)+.27*halo)+gleam*v.detail.y*(v.color+.65);
 return vec4f(color*(1.-smoothstep(.72,1.,d)),1.);
}
