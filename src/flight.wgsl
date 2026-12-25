// Flight. Station zero is three steps behind the eye. All geometry,
// fog and the volume share a perspective and a moving frame of reference.
fn station(z:f32)->vec4f{
 let u=clamp(z+3.+f.bodies[0].z,0.,30.999);
 let i=u32(u);
 return mix(f.side[i],f.side[i+1u],fract(u));
}
fn travelRay(uv:vec2f)->vec3f{
 let p=(uv-vec2f(f.b.w,f.c.x))*f.bounds.zw*2.;
 let roll=vec2f(f.bodies[1].w,f.bodies[2].w);
 let xy=mat2x2f(roll,vec2f(-roll.y,roll.x))*p;
 return normalize(xy.x*f.bodies[1].xyz+xy.y*f.bodies[2].xyz+f.bodies[3].xyz*f.bodies[3].w);
}
fn flightClip(v:vec3f)->vec4f{
 let roll=vec2f(f.bodies[1].w,-f.bodies[2].w);
 let p=mat2x2f(roll,vec2f(-roll.y,roll.x))*vec2f(dot(v,f.bodies[1].xyz),dot(v,f.bodies[2].xyz));
 let d=dot(v,f.bodies[3].xyz);
 let xy=p*f.bodies[3].w/f.bounds.zw+(vec2f(f.b.w,f.c.x)-.5)*2.*d;
 return vec4f(xy.x,-xy.y,d-.045,d);
}
fn flightMist(dir:vec3f)->vec3f{
 let height=fade(.48+.61*dir.y);
 let glowSky=pow(max(0.,dot(dir,normalize(vec3f(-.5,-.38,1.)))),9.);
 if(f.op.y==2.){
   return mix(tint(.01)*.21,tint(.86),smoothstep(.0,.59,height))+
     tint(.55)*glowSky*.64+vec3f(.84,.65,.37)*glow((dir.y+.08)*8.);
 }
 return tint(.23)*(.24+.24*height)+.038*tint(.7)+.16*glowSky*tint(.96);
}
@fragment fn flightSky(@builtin(position) pos:vec4f)->@location(0) vec4f{
 let ray=travelRay(pos.xy/f.bounds.xy);
 return vec4f(flightMist(ray),1.);
}

struct ObjectVertex{
 @builtin(position) pos:vec4f,
 @location(0) local:vec3f,
 @location(1) normal:vec3f,
 @location(2) info:vec4f,
 @location(3) delta:vec3f,
}
fn objectVertex(v:vec3f,p:vec3f,n:vec3f,style:vec4f)->ObjectVertex{
 return ObjectVertex(flightClip(v),p,n,style,v);
}
fn gridCorner(i:u32)->vec2f{
 let j=i%6u;
 return vec2f(select(0.,1.,j==1u||j==4u||j==5u),select(0.,1.,j==2u||j==3u||j==5u));
}
// Corner order 00 10 01 01 10 11. Each block has all six faces, so
// gaps through a facade reveal other cells and the far side of the block.
fn blockCity(i:u32,n:u32)->ObjectVertex{
 let cell=n%144u;
 let row=n/144u;
 let z=f32(row)-3.-f.bodies[0].z;
 let xy=vec2f(f32(cell%12u),f32(cell/12u))-5.5;
 let dist=max(abs(xy.x),abs(xy.y));
 let key=xy+vec2f(5.31,13.7)*f32((u32(f.bodies[0].w)+row)&4095u);
 let h=hash(key);
 let open=select(f.b.x*.61-.13,f.b.x*.89,dist<2.);
 let growth=smoothstep(open-.1,open+.075,h);
 if(dist<1. || growth<.001){
   return objectVertex(vec3f(0.,0.,-1.),vec3f(0.),vec3f(0.),vec4f(0.));
 }
 let path=f.side[row];
 let tone=spectrum(hash(key+3.));
 let sound=f.coat.y*(.65*tone+.49*path.z);
 // Fixed keeps the lattice rigid. The material still responds to sound.
 let moving=f.op.z==0.;
 let sway=select(0.,sin(6.28*h+f.clock.x*.59),moving);
 let size=growth*clamp(.13+.32*f.a.z+.043*sway+select(0.,sound*.19,moving),.1,.496);
 let center=vec3f(path.xy-f.bodies[0].xy+xy*(1.+f.b.x*.21),z);
 let side=i/6u;
 let uv=gridCorner(i)*2.-1.;
 let signZ=select(-1.,1.,side%2u==0u);
 var p=vec3f(uv,signZ);
 var norm=vec3f(0.,0.,signZ);
 if(side>=2u){p=p.zxy;norm=norm.zxy;}
 if(side>=4u){p=p.zxy;norm=norm.zxy;}
 let tilt=rot((.03+.71*sq(f.b.x))*sway);
 p=vec3f(tilt*p.xy,p.z);
 norm=vec3f(tilt*norm.xy,norm.z);
 return objectVertex(center+p*size,vec3f(uv,0.),norm,vec4f(h,sound,hash(key+8.),z));
}
// A pair of ridgelines, staggered to pack the hexagonal columns.
fn basalt(i:u32,n:u32)->ObjectVertex{
 let row=n/20u;
 let lane=f32(n%20u)-9.5;
 let path=f.side[row];
 let z=f32(row)-3.-f.bodies[0].z;
 let id=vec2f(lane,f32((u32(f.bodies[0].w)+row)&4095u));
 let h=hash(id);
 let tone=spectrum(fract(abs(lane)*.087+.17*h));
 let sound=f.coat.y*(tone*.81+path.z*.43);
 let valley=smoothstep(.75+f.b.x*2.7,4.3+f.b.x*2.7,abs(lane));
 let high=1.63+.28*sin(lane*2.+f.clock.x*.4+z*.47)-
   (1.85+5.4*f.a.z)*valley*(.21+.68*h+.58*sound)-sound*.85;
 let top=i>=36u;
 let c=select(gridCorner(i),vec2f(select(0.,1.,i%3u==2u),select(1.,0.,i%3u==0u)),top);
 let angle=(f32(select(i/6u,i/3u,top)%6u)+c.x)*TAU/6.;
 let r=vec2f(cos(angle),sin(angle));
 let radius=.63-.14*f.a.w;
 var p=vec3f(r.x*radius,0.,r.y*radius);
 let a=(f32((i/6u)%6u)+.5)*TAU/6.;
 var norm=vec3f(cos(a),0.,sin(a));
 if(top){p*=c.y;norm=vec3f(0.,-1.,0.);}
 else {p.y=c.y*12.;}
 let base=vec3f(path.xy-f.bodies[0].xy+vec2f(.98*lane,high),z+select(0.,.5,n%2u==1u));
 return objectVertex(base+p,vec3f(c.x,p.y,c.y),norm,vec4f(h,sound,valley,z));
}

@vertex fn buildFlight(@builtin(vertex_index)i:u32,@builtin(instance_index)n:u32)->ObjectVertex{
 if(f.op.y==0.){return blockCity(i,n);}
 return basalt(i,n);
}
@fragment fn finishFlight(v:ObjectVertex)->@location(0) vec4f{
 let ray=normalize(v.delta);
 let norm=normalize(v.normal);
 let soft=abs(dot(norm,ray));
 let glint=pow(1.-min(1.,soft),3.);
 let lit=fade(dot(norm,normalize(vec3f(-.65,-.83,-.45))));
 let h=v.info.x;
 let sound=v.info.y;
 let lamp=f.coat.z;
 let key=lamp*(.56+1.78*sound);
 let p=v.local;
 let distance=length(v.delta);
 var col=vec3f(0.);
 if(f.op.y==0.){
   // Nested square perforations. Fade the finer cuts before they alias.
   let uv=p.xy*.5+.5;
   var tile=uv;
   var rim=0.;
   var inset=0.;
   let clear=.04+.22*f.a.w;
   for(var j=0;j<3;j++){
     let q=tile-.5;
     let d=max(abs(q.x),abs(q.y));
     let hole=clear*select(1.,.79,j>0);
     let visible=1.-smoothstep(5.,13.,distance*f32(j)*.73);
     if(d<hole&&visible>.55&&f.a.w>.03){discard;}
     rim+=glow((d-hole)*102.)*visible;
     inset+=select(0.,1.,d<hole+.031)*visible;
     tile=fract(tile*3.);
   }
   let edge=glow((1.-max(abs(p.x),abs(p.y)))*46.);
   let mat=tint(.19+.64*v.info.z);
   let pulse=glow((sin(v.info.w*.52+h*2.)-.46)*6.);
   col=mat*(.09+.52*lit+.105*h)*(.49+.6*lamp)*max(.15,1.-.51*inset);
   col+=tint(.04)*(.19+.35*(1.-lit));
   col+=tint(.98)*(rim*.21+edge*.32+glint*.12+pulse*.16)*(.13+key*.91);
   col+=tint(.49)*sound*.16;
   col+=sq(f.b.x)*tint(h)*(.34+key*.76)*(.21+.72*lit+edge+rim+glint);
   col+=tint(.98)*pow(max(0.,-norm.x),4.)*(.14+key*.41);
 }else{
   let top=norm.y<-.5;
   let edge=select(abs(p.x-.5)*2.,p.z,top);
   let cap=select(exp(-p.y*2.2),1.,top);
   let strata=.82+.18*sin(17.*p.y+sin(p.y*5.)+h*9.);
   let crack=glow((p.y-.08-.39*sound)*64.);
   col=tint(.06+.25*h)*(.14+.88*lit)*strata;
   col+=tint(.32+.5*h)*cap*(.21+.65*key);
   col+=tint(.96)*(glow((1.-edge)*37.)*cap+crack*.75)*(.33+1.84*key);
   col+=tint(.64)*exp(-p.y*3.)*(1.-v.info.z)*.34;
 }
 let fog=max(smoothstep(17.,26.,v.info.w),1.-exp(-distance*(.012+.078*f.coat.w)));
 return vec4f(mix(col,flightMist(ray),fog),1.);
}


// The RG noise map stores two consecutive slices of a periodic volume.
fn vapor(p:vec3f)->f32{
 let cell=floor(p);
 let w=fract(p);
 let u=w*w*(3.-2.*w);
 let xy=fract((cell.xy+vec2f(37.,17.)*cell.z)/256.)*256.;
 let v=textureSampleLevel(auxiliary,linearClamp,(xy+u.xy+.5)/257.,0.).rg;
 return mix(v.x,v.y,u.z);
}
// Translucent folds hang across the path every four world units.
// Intersect each surface once. The waveform curls its fine edges.
fn veils(ray:vec3f)->vec3f{
 let eye=f.bodies[0];
 let live=f.bodies[4].xy*f.coat.y;
 let step=eye.z+eye.w;
 let dz=4.-4.*fract(.25*step);
 var col=tint(.05)*.038;
 var visibility=1.;
 for(var i=0;i<6;i++){
   let z=dz+4.*f32(i);
   let path=station(z);
   let t=z/max(.04,ray.z);
   let a=f.clock.x+z;
   let xy=rot(.8*sin(.45*a)+.15*f.clock.x)*(eye.xy+ray.xy*t-path.xy);
   let q=vec3f(xy*.21,a*.125);
   let seed=vapor(q);
   let swirl=vapor(q*2.+vec3f(4.,9.,17.)+seed*.8);
   let folds=vapor(q*4.+swirl);
   let fine=vapor(q*8.+folds);
   let ridge=(seed-.5)*1.2+(swirl-.5)*.51+(folds-.5)*.23+(fine-.5)*.06;
   let gate=fade(.49+.31*sin(xy.y*.56)+.17*sin(xy.x*.66+ridge));
   let wave=trace(gate)*f.coat.y;
   let audio=spectrum(gate)*f.coat.y;
   let p=xy*.27+vec2f(ridge,-ridge*.35)*(.32+1.04*f.a.w);
   let r=abs(p.x+.37*sin(.83*p.y+seed*2.+a*.26));
   let edge=r+abs(p.y)*.18-.14-.69*f.b.x+live.x*.21+.075*audio+.031*wave;
   let dye=tint(.5+.48*sin(6.*edge+swirl*2.7+.27*a+audio*.85));
   let silk=glow(edge*(5.9-3.6*f.a.z));
   let thread=glow(edge*35.)+glow((edge-.107)*50.)*.37;
   let cover=smoothstep(.25,3.,z)*exp(-t*(.061+.083*f.coat.w))*visibility;
   col+=cover*(dye*silk*(.36+1.07*f.coat.z+.58*audio+.31*path.z)+
      (.1+dye)*thread*(.54+.72*live.y+f.coat.z));
   visibility*=1.-.86*silk*smoothstep(.2,3.,z);
 }
 return col;
}
@fragment fn cloudPass(@builtin(position)pos:vec4f)->@location(0) vec4f{
 let eye=f.bodies[0];
 let ray=travelRay(pos.xy/f.after.xy);
 if(f.op.y==3.){return vec4f(veils(ray),1.);}
 let sky=tint(.025)*.13+.05*tint(.65);
 let origin=vec3f(eye.xy,eye.z+eye.w);
 let light=f.coat.z;
 let sound=f.coat.y;
 let live=f.bodies[4].xy;
 let drift=vec3f(.077,-.044,.0)*f.clock.x;
 // Neighboring pixels start at evenly spread depths (interleaved gradient
 // noise), so the filter in enlarge averages many more steps than one ray has.
 let jitter=fract(52.9829189*fract(dot(floor(pos.xy),vec2f(.06711056,.00583715))));
 let scatter=.11+.44*f.a.w;
 // Clear a soft opening through the near mist at the cursor. Distant
 // clouds remain visible through it, even when the path bends away.
 let deltaUV=(pos.xy/f.after.xy-.5)*2.*f.bounds.zw-f.touch.xy;
 let opening=f.touch.z*exp(-dot(deltaUV,deltaUV)*3.6);
 var col=vec3f(0.);
 var trans=1.;
 // Short steps near the viewer keep fast wisps from skipping a frame.
 for(var j=0;j<36;j++){
   let u=(f32(j)+jitter)/36.;
   let t=.42+u*(8.+14.*u);
   let delta=ray*t;
   let road=station(delta.z);
   let offset=eye.xy+delta.xy-road.xy;
   let edge=length(offset);
   let q=(origin+delta)*.375+drift;
   let base=vapor(q);
   let b=vapor(q*2.+vec3f(7.,.1,8.)+base*.71);
   let ripple=(.04+.15*f.a.w)*sin(offset.x*1.85+offset.y+4.*b+3.*base);
   let channel=smoothstep(.05,.96,edge/(.48+f.b.x*4.6)+ripple)*
     (1.-opening*(1.-smoothstep(5.,15.,t)));
   if(channel<.004){continue;}
   let note=vec2f(road.zw*.63+live*.58)*sound;
   let hz=fade(.48+.29*sin(offset.x*.87+offset.y*.44)+.17*cos(t*.62));
   let stripe=spectrum(hz)*sound;
   let broad=base*.46+.265*b+ripple*.51+note.x*.084+stripe*.061+f.a.z*.32-.751;
   // The fine noise shapes edges and shading. Leave it at its average in
   // air too thin to become cloud, and drop the finest scale far away.
   var v=.5;
   var w=.5;
   if(broad>-.25){
     v=vapor(q*4.+vec3f(1.,8.,13.)+b*scatter*1.53);
     if(t<13.){w=vapor(q*8.+vec3f(14.,1.,27.)+v*.8);}
   }
   let field=broad+.175*v+.10*w;
   let rayStep=(8.+28.*u)/36.;
   let density=channel*smoothstep(-.036,.125,field)*smoothstep(.4,1.8,t);
   let alpha=1.-exp(-density*rayStep*(.55+1.32*f.coat.w));
   let rim=glow((field-.017)*26.);
   let bands=.5+.48*sin(5.4*base+3.71*b+stripe*1.85+offset.y*.57+.51*offset.x+3.*note.y);
   let color=tint(bands);
   let lit=.16+.83*fade(.47+1.6*(b-v)+1.06*(w-.5));
   let under=color*(.07+.62*lit)*(.32+light+.37*note.x);
   let lining=(.037+color)*rim*(.27+1.17*light+.88*note.y+stripe);
   col+=trans*(alpha*under+lining*channel*rayStep*.245*smoothstep(.4,2.,t));
   trans*=1.-alpha;
   if(trans<.025){break;}
 }
 return vec4f(col+sky*trans,1.);
}
@fragment fn enlarge(@builtin(position)pos:vec4f)->@location(0) vec4f{
 let uv=pos.xy/f.bounds.xy;
 let center=readAt(uv);
 if(f.op.x==0.){return vec4f(center,1.);}
 // Two thirds of a texel makes this an even average of 3 x 3 texels, the
 // reach of the jitter in Clouds. Veils have no jitter and stay sharper.
 let d=.667/f.after.xy;
 let around=readAt(uv+d)+readAt(uv-d)+readAt(uv+vec2f(d.x,-d.y))+readAt(uv+vec2f(-d.x,d.y));
 return vec4f(mix(around*.25,center,select(0.,.4,f.op.y==3.)),1.);
}
