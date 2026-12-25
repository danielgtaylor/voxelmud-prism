// Field 10, Skyline. Only the roof and the two near faces are visible.
// World-space ids keep a band's address and the windows fixed as the
// grid scrolls. The depth attachment is shared with Terrain and Tunnel.
struct Building {
 @builtin(position) position:vec4f,
 @location(0) uv:vec2f,
 @location(1) @interpolate(flat) data:vec4f, // side, height, address, level
}
@vertex fn tower(@builtin(vertex_index) id:u32,@builtin(instance_index) idx:u32)->Building{
 let quad=array<vec2f,6>(vec2f(0,0),vec2f(1,0),vec2f(0,1),vec2f(0,1),vec2f(1,0),vec2f(1,1));
 let corner=quad[id%6u];
 let face=id/6u;
 let scroll=vec2f(f.clock.x,2.*f.shape.y-f.clock.x)*1.82;
 let address=vec2f(f32(idx%48u),f32(idx/48u))-24.+floor(scroll);
 let key=hash(address+17.3);
 let bandID=fract(dot(address,vec2f(.041,.083))+.085*key);
 let scale=max(.137*f.shape.x,length(f.bounds.zw)/16.);
 let offset=vec2f(f.b.w,f.c.x)*2.-1.;
 let base=address-scroll+.5;
 var level=fade(spectrum(bandID)*1.1*f.c.z);
 if(f.touch.z>0.){
   // Use one projected point per lot so all six corners rise together.
   let lot=rot((f.c.y-.5)*TAU)*vec2f(base.x-base.y,.5*(base.x+base.y))*scale;
   let delta=lot+offset*f.bounds.zw-f.touch.xy;
   level+=f.touch.z*.92*exp(-dot(delta,delta)*5.);
 }
 let h=.07+(.22+2.6*f.a.z)*(key*key*.78+level*(.67+key));
 let width=.96-.54*f.a.w;
 var foot=corner;
 var z=h;
 if(face!=0u){
   foot=select(vec2f(corner.x,1.),vec2f(1.,corner.x),face==1u);
   z*=1.-corner.y;
 }
 let g=address-scroll+.5+width*(foot-.5);
 let screen=rot((f.c.y-.5)*TAU)*vec2f(g.x-g.y,.50*(g.x+g.y)-z+.9)*scale;
 let clip=(screen/f.bounds.zw+offset)*vec2f(1.,-1.);
 return Building(vec4f(clip,.5-(g.x+g.y+z)*.008,1.),corner,vec4f(f32(face),h,key,level));
}
@fragment fn building(v:Building)->@location(0) vec4f{
 let face=v.data.x;
 let key=v.data.z;
 let level=v.data.w;
 let uv=v.uv;
 let border=min(uv,1.-uv)/max(fwidth(uv),vec2f(.0001));
 let edge=1.-smoothstep(.12,1.35,min(border.x,border.y));
 let paint=tint(.20+.54*key+.19*level);
 let lamp=tint(.36+.64*fract(key*7.42));
 let pane=uv*vec2f(5.,v.data.y*5.);
 let aa=min(.49,max(fwidth(pane.x),fwidth(pane.y))*.47);
 if(face==0.){
   let inset=length(uv-.5);
   let helipad=select(0.,glow((inset-.27)*64.),key>.76);
   return vec4f(paint*(.51+.72*level+.29*key+.24*edge)+(.26+lamp)*(.59*helipad+edge*.28),1.);
 }
 let power=hash(floor(pane)+key*43.);
 let cell=abs(fract(pane)-.5);
 let lit=smoothstep(power-.06,power+.06,.58*level+.81*f.c.w-.16);
 let windows=(1.-smoothstep(.225-aa,.225+aa,max(cell.x*.8,cell.y)))*lit*(1.-aa);
 let shade=select(.32,.67,face==1.);
 let wall=mix(tint(.01),paint,shade*(1.-.81*uv.y));
 let trim=glow(uv.y*v.data.y*24.);
 return vec4f(wall*(.63-.21*uv.y)+paint*(trim*.78+edge*.13)+lamp*windows*(1.3-.54*uv.y),1.);
}

// One row of the noise in noise2.
fn ground(x:f32,row:f32)->f32{
 let u=fract(x);let i=vec2f(floor(x),row);
 return mix(hash(i),hash(i+vec2f(1.,0.)),u*u*(3.-2.*u));
}
// Field 11, Ridgelines. A stack of paper silhouettes, each with its
// own parallax speed and a different window onto the live waveform.
fn ridgelines(p:vec2f,t:f32)->vec3f{
 let grain=hash(floor(p*f.shape.x*f.screen.z));
 let aspect=max(1.,f.bounds.w/1.2);
 let q=vec2f(p.x,p.y/aspect)+vec2f(0.,(.5-f.c.w)*1.65);
 let sun=q-vec2f(.31*sin(.37*t),-.39-.06*sin(t*.54));
 let r=length(sun*vec2f(1.,aspect));
 let radius=(.13+.53*f.a.z)*sqrt(aspect);
 let pixel=f.screen.w/f.shape.x;
 // Nearest ridge first. Stop at the first one that covers this pixel.
 var c=vec3f(0.);
 var seen=1.;
 let tall=.24+.74*f.a.w;
 let valley=glow((q.x-sun.x)*1.85);
 for(var k=5;k>=0;k--){
   let j=f32(k);
   let scroll=(.05*t+f.shape.y*.62)*(.31+j*.32);
   let x=q.x*(1.19-.089*j)+scroll+13.7*j;
   let rise=spectrum(.06+.16*j);
   let base=.065+.153*j+.18*valley-f.c.z*rise*.22;
   // Skip a ridge whose highest possible peak is well below this pixel.
   if(q.y<base-.72*tall-.117*f.c.z-.25){continue;}
   let hill=ground(x,4.)+.37*ground(x*3.,5.)+.088*ground(x*12.,7.)-.72;
   let u=fract(.46+.235*q.x+.127*j);
   let waveY=filtered(abs(u*2.-1.),0.,.5)*.117;
   let line=base+tall*hill-f.c.z*waveY;
   let gap=q.y-line;
   let paper=tint(.57-.112*j+.05*fade(gap*2.6));
   let edge=glow(gap*75.)*(.06+.11*rise);
   let shade=glow(gap*28.)*.21;
   let cover=smoothstep(-pixel,pixel,gap);
   c+=seen*cover*(paper+edge*tint(.94));
   seen*=(1.-cover)*(1.-shade);
   if(cover>=1.){break;}
 }
 if(seen>0.){
   var sky=mix(tint(1.),tint(.67),.78*smoothstep(-.35,1.45,-q.y));
   let distance=r-radius;
   sky+=tint(.81)*glow(distance*5.)*.23;
   let disk=mix(tint(.40),tint(.61),fade(.38-sun.y/sqrt(aspect)/radius*.56));
   let cuts=smoothstep(.0,.2,sun.y)*smoothstep(.38,.47,abs(fract(sun.y*21.)-.5));
   sky=mix(sky,disk,(1.-cuts)*(1.-smoothstep(-pixel,pixel,distance)));
   // Wind-streaks across the face of the sun.
   let wind=noise2(vec2f(q.x*1.8+.55*t,q.y*54.));
   c+=seen*mix(sky,tint(.99),.48*smoothstep(.75,1.,wind));
 }
 return c*(.96+.086*grain);
}

// Field 12, Tracks. Alternate the direction on adjacent tiles so beads
// cross a shared edge at the same time, whichever way the track turns.
fn tracks(p:vec2f,t:f32)->vec3f{
 let q=p*3.05+f.shape.y*vec2f(.48,-.23);
 let tile=floor(q);
 let point=fract(q)-.5;
 let key=hash(tile);
 let flip=key-f.a.w;
 let turn=select(-1.,1.,flip>0.);
 let pos=point*vec2f(1.,turn);
 let corner=select(vec2f(-.5),vec2f(.5),pos.x+pos.y>0.);
 let delta=abs(pos-corner);
 let dist=length(delta)-.5;
 let along=atan2(delta.x,delta.y+.00001)*4./TAU;
 let parity=fract((tile.x+tile.y)*.5);
 let path=select(along,2.-along,parity>.1);
 let phase=fract(.5+path*.5-t*.83)-.5;
 let level=spectrum(key)*f.c.z;
 let px=3.05*f.screen.w/f.shape.x;
 // Keep both exits connected during a turn.
 let alt=abs(length(pos-select(vec2f(-.5,.5),vec2f(.5,-.5),pos.x>pos.y))-.5);
 let width=min(.183,.036+.145*f.a.z+.078*level*sin(TAU*.5*along));
 let road=min(abs(dist),alt+smoothstep(.0,.035,abs(flip))*.23)-width;
 let shadow=abs(length(pos-corner-vec2f(.018,.044*turn))-.5)-width;
 let paper=tint(.01+.04*key);
 var c=mix(paper*.29,paper,smoothstep(-px,px,shadow));
 let dash=abs(fract(path*5.-t*1.66)-.5);
 let seam=smoothstep(.33,.41,dash)*(1.-smoothstep(.005,.005+px,abs(dist)));
 let trackColor=mix(tint(.99),tint(.59),seam);
 c=mix(c,trackColor,1.-smoothstep(-px,px,road));
 let bead=length(vec2f(phase*1.57,dist));
 let radius=f.c.w*(.18+.071*level);
 let paint=mix(tint(.25),tint(.54),smoothstep(-.18,.18,sin(t*2.1+path*TAU*.5)));
 c=mix(c,tint(.03),1.-smoothstep(radius,radius+px,bead));
 return mix(c,paint,1.-smoothstep(radius*.71,radius*.71+px,bead));
}

// Field 13, Mosaic. Remember both closest moving sites. The distance
// between their bisector and the pixel gives the lead a uniform thickness.
fn mosaic(p:vec2f,t:f32)->vec3f{
 let q=p*4.7+vec2f(f.shape.y*.51,.6*sin(1.66*f.shape.y));
 let cell=floor(q);
 var d1=10.;var d2=10.;
 var v=vec2f(0.);var w=vec2f(0.);var key=0.;
 for(var i=0;i<9;i++){
   let location=cell+vec2f(f32(i%3),f32(i/3))-1.;
   let seed=hash(location);
   let offset=.39*sin(vec2f(13.,37.)*seed+t*vec2f(.83,1.09));
   let samplePos=location+.5+offset-q;
   let dist=dot(samplePos,samplePos);
   if(dist<d1){
     d2=d1;w=v;v=samplePos;d1=dist;key=seed;
   }else if(dist<d2){d2=dist;w=samplePos;}
 }
 let edge=(d2-d1)*.5/max(.0001,length(w-v));
 let normal=normalize(w-v+vec2f(.00001));
 let beam=vec2f(sin(t*.65),cos(t*.53))*.88;
 let back=glow(length((p-beam)*1.72));
 let level=fade(spectrum(key)*f.c.z*1.65);
 let bevel=.029+.15*f.c.w;
 let gap=.005+.066*f.a.z;
 let aa=4.7*f.screen.w/f.shape.x;
 let sheen=glow((edge-gap)/bevel);
 let facet=dot(normal,vec2f(.81,-.59));
 let fleck=noise2(q*9.+v*.87);
 let hue=key*.61+.17+.18*sin((q.x+v.x)*.55+(q.y+v.y)*.28+t*.9);
 let base=tint(hue);
 let grain=.72+.37*fleck;
 let glass=base*grain*(.53+.58*dot(v,vec2f(.9,-.44))+sheen*facet*.48);
 let light=f.a.w*(.42+back*2.35)+level*1.32;
 let glint=sq(max(facet,0.))*glow((edge-gap-.012)/(.016+.27*aa));
 let rim=vec3f(.025,.013,.023)+(.08+tint(.78))*(.15+.64*level)*glint;
 let pane=glass*(.64+light)+(.22+base)*glint*f.c.w*(.86+light);
 return mix(rim,pane,smoothstep(gap-aa*.6,gap+aa*.6,edge));
}

// Field 14, Arc. The signed scope is common to all branches. Multiply
// displacement by a taper to pin every fork to the two terminals.
fn arc(p:vec2f,t:f32)->vec3f{
 let swing=f.b.x;
 let gap=.33+1.18*f.a.w;
 let left=vec2f(-gap,.53*swing*sin(t*2.2));
 let right=vec2f(gap,.67*swing*cos(t*1.84));
 let u=fade(.5+.5*p.x/gap);
 let between=mix(left,right,u);
 let tip=min(length(p-left),length(p-right));
 let taper=4.*u*(1.-u);
 let voltage=f.a.z;
 let gain=f.c.z;
 let power=.14+voltage+.68*spectrum(u)*gain;
 let y=between.y+taper*(gain*.40*filtered(u,0.,.19)+.34*swing*sin(t*3.+u*TAU));
 var c=tint(.07)*(.12+.29*glow(length(p)));
 let px=f.screen.w/f.shape.x;
 let x=p.x-between.x;
 for(var j=0;j<5;j++){
   let k=f32(j);
   let shown=fade(1.+4.*f.c.w-k);
   if(shown<=0.){break;}
   let z=vec2f(u*7.+39.*k,t*11.+k);
   let fork=k*.21*sin(u*8.+t*3.5+k*4.8);
   var dy=p.y-y;
   if(taper>0.){
     // The fine kinks only show close to the wire.
     let reach=sqrt(taper)*(.17+.39*power);
     dy-=sqrt(taper)*fork*(.17+voltage)+reach*(noise2(z)-.5);
     let kinks=1.-smoothstep(.2,.35,abs(dy));
     if(kinks>0.){dy-=kinks*reach*(.44*(noise2(z*3.)-.5)+.19*(noise2(z*9.)-.5));}
   }
   let d=length(vec2f(x,dy));
   let width=.002+.0035*power;
   let wire=glow(d/(width+px))*width/(width+px);
   let hue=tint(.26+k*.17);
   let lit=shown/(.97+k*1.14);
   c+=lit*power*((hue+.9)*wire*1.95+hue*(.59*glow(d*48.)+.15*glow(d*10.)));
 }
 let rim=glow((tip-.062-.038*voltage)/(.003+px));
 return c+tint(.62)*(.79*glow(tip*4.)+rim*.67)+(.58+tint(.83))*glow(tip*34.)*(1.24+1.8*voltage);
}

// Field 15, Watercolor. Carry red, yellow and blue paint loads with the
// water. Keep gravity pointing down in portrait.
fn paperAxes(v:vec2f)->vec2f{
 return select(v,v.yx,f.bounds.z<f.bounds.w);
}
// Perspective of the sheet as it rocks around its center. Pointer hits
// use the same inverse projection as the displayed paper.
fn sheetAt(p:vec2f)->vec2f{
 let tilt=f.bodies[2].xy;
 let slope=dot(p,tilt);
 return (p+.064*slope*tilt)/max(.62,1.+.103*slope);
}

// Evaluate the band of the curved brush swept since the previous frame.
// The spray occupies the forward, widening part of that arc. Droplets
// keep the same positions and sizes as the tip passes them.
fn strokeAt(i:u32,p:vec2f,rough:f32)->f32{
 let sweep=f.side[3u*i+2u];
 if(sweep.z<=.001||sweep.y<=sweep.x){return 0.;}
 let axis=f.side[3u*i];
 let style=f.side[3u*i+1u];
 let v=p-axis.xy;
 let u=.5+dot(v,axis.zw)/style.x;
 let spray=f.coat.w;
 if(u<sweep.x-.22||u>sweep.y+.12+.46*spray){return 0.;}
 let h=fade(u);
 let arc=style.y*(1.-4.*sq(u-.5)-.49);
 let lateral=dot(v,vec2f(-axis.w,axis.z));
 let wobble=sin(h*11.+style.w)*.038+sin(h*21.+style.w*2.)*.019;
 let y=lateral-arc-wobble;
 let pressure=sweep.z*(.8+.62*sweep.w);
 let bulb=sqrt(max(0.,4.*h*(1.-h)));
 let width=style.z*(.12+.96*bulb)*(.58+.68*pressure)*(1.32-.82*h);
 let seed=style.w;
 let edge=length(vec2f(style.x*(u-clamp(u,sweep.x,sweep.y)),y))/max(.009,width);
 let dist=edge+rough+.16*sin(u*19.+seed);
 let bristle=noise2(vec2f(4.*h+seed,y*104.));
 let wash=(1.-smoothstep(.37,1.2,dist))*(.41+.8*bristle);
 let rim=glow((dist-.94)*16.)*(1.-smoothstep(.94,1.32,dist));
 var dots=0.;
 if(spray>.001&&u>0.&&abs(y)<.91){
   let lead=clamp(u-sweep.y,0.,1.);
   let plume=.034+spray*(.1+.32*h+.48*lead);
   let tail=1.-smoothstep(sweep.y,sweep.y+.53*spray,u);
   let reach=tail*smoothstep(sweep.x-.07,sweep.x+.06,u);
   let scatter=reach*glow(y/plume);
   for(var j=0;j<2;j++){
     let grid=vec2f(u*style.x,y)*select(11.,32.,j==1)+seed;
     let cell=floor(grid);
     let size=hash(cell+5.78);
     if(size>1.-scatter*spray*.88){
       let center=.22+.56*vec2f(hash(cell+9.),hash(cell-7.));
       let d=length((fract(grid)-center)*vec2f(.77,1.23));
       let radius=.078+.195*sq(hash(cell+2.3));
       dots+=1.-smoothstep(radius*.58,radius+.053,d+rough*.12);
     }
   }
 }
 return pressure*(wash+.57*rim+1.35*dots);
}

// Convert the transported pigment to optical density only at display
// time. Split out the neutral load, then the one remaining pair and the
// excess primary. Pair coefficients describe how much light a mixed wash
// absorbs. Halfway from green to blue is teal, from violet to red is rose.
fn paintDensity(load:vec3f)->vec3f{
 let neutral=min(load.x,min(load.y,load.z));
 let c=load-neutral;
 let overlap=min(c,c.yzx);
 let pair=2.*overlap;
 let extra=c-overlap-overlap.zxy;
 var d=vec3f(2.04*neutral)+vec3f(extra.z,extra.x+extra.z,extra.x+extra.y);
 d+=pair.x*vec3f(.02,.32,1.); // orange
 d+=pair.y*vec3f(.89,.16,.97); // green
 d+=pair.z*vec3f(.42,.98,.14); // violet
 d-=min(pair.y,extra.z)*vec3f(0.,.89,.71);
 d-=min(pair.z,extra.x)*vec3f(.34,0.,.87);
 return d;
}
fn paintLoad(ink:vec3f)->f32{return ink.x+ink.y+ink.z;}

fn paintPaper(id:vec2u){
 let dx=1./vec2f(textureDimensions(last,0));
 let uv=(vec2f(id)+.5)*dx;
 let p=paperAxes((uv-.5)*fieldSize);
 let dt=clamp(f.clock.y,0.,.05);
 let t=f.clock.x;
 let water=f.a.w;
 let tilt=f.bodies[2].xy;
 let gravity=tilt/max(1.,length(tilt));
 let tooth=noise2(p*48.);
 let fibre=noise2(p*7.1);
 let rough=.42*(fibre-.5)+.17*(tooth-.5);
 let contact=sheetAt(f.bodies[0].xy);
 let touching=f.touch.z*(1.-smoothstep(.015,.154,length(p-contact)+.048*rough));
 var ink=vec3f(0.);
 var wet=0.;
 if(f.bodies[1].x<.5){
   // Once the sheet dries, the only remaining movement is Fresh paper.
   let travel=f.c.w*dt;
   let prior=p*(1.+.205*travel)+vec2f(.042*sin(t),.062)*travel;
   let base=paperAxes(prior)/fieldSize+.5;
   let dry=textureSampleLevel(last,linearClamp,base,0.);
   let lane=dot(p,vec2f(gravity.y,-gravity.x))/max(.05,length(gravity));
   let channel=smoothstep(.56,.9,noise2(vec2f(lane*18.,3.28)));
   let drip=f.coat.y*(.12+1.81*channel)*(.63+water);
   let upstream=base-paperAxes(gravity)*drip*dt/fieldSize;
   let flow=textureSampleLevel(last,linearClamp,upstream,0.);
   let softness=.54+water*1.12;
   let x=vec2f(softness*dx.x,0.);
   let y=vec2f(0.,softness*dx.y);
   let near=(textureSampleLevel(last,linearClamp,base+x,0.)+
     textureSampleLevel(last,linearClamp,base-x,0.)+
     textureSampleLevel(last,linearClamp,base+y,0.)+
     textureSampleLevel(last,linearClamp,base-y,0.))*.25;
   let moist=fade(max(dry.a,max(flow.a,near.a)));
   let spread=fade(dt*27.)*moist*(1.-.86*channel);
   let carry=mix(dry,flow,.94*moist);
   let wash=mix(carry,near,spread*.43);
   let edge=max(near.a-dry.a,0.);
   ink=wash.rgb+near.rgb*(edge*spread*.72);
   ink*=exp(-dt*(f.c.w*.59+moist*.16));
   wet=max(0.,wash.a-dt*(.11+f.c.z*1.41)*(.62+.68*tooth));
 }
 // Accumulate the pigments together, independent of brush order. A wet
 // stroke picks up the existing stain instead of replacing its color.
 var pigment=vec3f(0.);
 var amount=0.;
 for(var i=0u;i<5u;i++){
   let dose=strokeAt(i,p,rough);
   pigment+=dose*f.colors[i].rgb;
   amount+=dose;
 }
 // A narrow trail under each falling bead, with a heavier round tip.
 for(var i=0u;i<u32(f.bodies[1].y);i++){
   let path=f.side[15u+2u*i];
   let info=f.side[16u+2u*i];
   let offset=p-path.xy;
   let segment=path.zw-path.xy;
   let d=length(offset-segment*fade(dot(offset,segment)/max(.000001,dot(segment,segment))));
   let width=.009+.026*info.y;
   let bead=(1.-smoothstep(width*.39,width+.004,d))*info.y*2.87;
   amount+=bead;
   pigment+=bead*f.colors[u32(info.x)].rgb;
 }
 pigment+=touching*tint(.5+.45*sin(t*2.1));
 amount+=touching;
 let weight=select(dt*23.,1.64,f.bodies[1].x>.5);
 let deposit=1.-exp(-amount*weight);
 let blend=pigment/max(.001,amount);
 // Add loads before limiting the depth of the film. Scale all three
 // together to keep the mix intact. A pale wash also lifts some stain.
 ink=ink*(1.-deposit*(1.-.59*fade(paintLoad(blend))))+blend*deposit*2.06;
 ink*=3./max(3.,paintLoad(ink));
 wet+=deposit*(.81+water)+dt*water*water*min(1.,paintLoad(ink))*2.1;
 let border=max(abs(uv.x-.5),abs(uv.y-.5));
 textureStore(nextInk,id,vec4f(ink,fade(wet))*(1.-smoothstep(.465,.499,border)));
}
fn watercolor(point:vec2f)->vec3f{
 let p=sheetAt(point);
 let dx=1./vec2f(textureDimensions(auxiliary,0));
 let grain=hash(floor(p*475.))-.5;
 let fibre=noise2(p*82.)-.5;
 let base=paperAxes(p)/fieldSize+.5+dx*(grain+fibre)*.88;
 let wet=textureSampleLevel(auxiliary,linearClamp,base,0.).a;
 // Oscillate the wet film without repeatedly resampling the dry stain.
 let wave=trace(.5+.46*sin(1.9*p.x+.67*p.y));
 let pulse=f.bodies[2].zw;
 let wobble=pulse*sin(p.yx*17.+p*4.)+.55*vec2f(wave,-wave);
 let uv=base+paperAxes(wobble)*(.038*f.coat.z*wet)/fieldSize;
 let state=textureSampleLevel(auxiliary,linearClamp,uv,0.);
 let slope=textureSampleLevel(auxiliary,linearClamp,uv+dx,0.)-textureSampleLevel(auxiliary,linearClamp,uv-dx,0.);
 let bleed=length(slope.rgb);
 let ring=abs(slope.a);
 let paper=vec3f(1.13,1.08,.97)*(.995+.092*grain+.068*fibre);
 let contour=glow((paintLoad(state.rgb)+.04*fibre-.41)*14.)*(1.-state.a);
 let density=paintDensity(state.rgb)*(.96+.82*bleed+.94*ring+.28*fibre-.15*state.a+.48*contour)+bleed*.035;
 let sheen=state.a*(.015+.31*max(0.,slope.a));
 return paper*exp(-density)+sheen;
}
