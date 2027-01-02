"""Batch email scenes: small 3D objects on the brand's dotted ridge. numpy + PIL. Run: python3 scenes.py [name...]"""
import os, sys, numpy as np
from PIL import Image
W,H=240,150; PX=4; OUT=os.path.dirname(os.path.abspath(__file__))+'/../public/email/batch/'
hexc=lambda h:np.array([int(h[i:i+2],16) for i in (1,3,5)],np.uint8)
GREY=[hexc(c) for c in('#111214','#2A2C30','#5C5E63','#9A9BA0','#CFCDC6','#F4F3EF')]
YEL=[hexc(c) for c in('#111214','#8A7200','#D9B100','#FFD400','#FFE873')]
Y=hexc('#FFD400'); PAPER=GREY[5]
B=np.array([[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]])/16+1/32
bay=np.tile(B,(H//4+1,W//4+1))[:H,:W]
def ramp(t,pal):
    v=np.clip(t,0,1)*(len(pal)-1); i=np.floor(v).astype(int); i=np.minimum(i+((v-i)>bay),len(pal)-1); return np.array(pal)[i]
def noise1(n,cell,rng):
    k=rng.random(int(n/cell)+3); x=np.arange(n)/cell; i=x.astype(int); f=x-i; f=f*f*(3-2*f); return k[i]*(1-f)+k[i+1]*f
yy,xx=np.mgrid[0:H,0:W]
def ridge(img,crest,tone,pal,rng,gold=0.,fade=40,contrast=.16):
    """Everything below `crest` (y per column), vertical streaks, lit yellow where the slope faces the light."""
    c=np.round(crest).astype(int); m=yy>=c[None,:]
    st=(noise1(W,3,rng)*.6+noise1(W,11,rng)*.4-.5)[None,:]
    t=tone+st*contrast+np.clip((c[None,:]-yy)/fade,-1,0)*.10
    img[m]=ramp(t,pal)[m]
    if gold:
        up=np.zeros(W); up[1:]=c[:-1]-c[1:]; g=np.convolve(np.clip(up,0,9),np.ones(3)/2,'same')+noise1(W,5,rng)*1.1
        d=(g*gold).astype(int); m2=(yy>=c[None,:])&(yy<c[None,:]+d[None,:]); img[m2&~((yy-c[None,:]>1)&(bay>.6))]=Y
def hills(seed,base,amp,cells):
    r=np.random.default_rng(seed); h=sum(noise1(W,c,r)*a for c,a in cells); return base-h*amp
def peak(img,seed,plateau):
    rng=np.random.default_rng(seed); x0,x1,y=plateau; x=np.arange(W); rough=noise1(W,6,rng)*7+noise1(W,2.5,rng)*3
    l=np.clip(x0-x,0,None); r=np.clip(x-x1,0,None); c=y+(l**.86)*1.05+(r**.86)*1.05+np.where((l+r)>0,rough*np.minimum((l+r)/10,1),0)
    ridge(img,np.minimum(c,H+4),.07,GREY,rng,gold=.9,contrast=.22)
def world(seed,sky=None,plateau=(70,170,104),night=False,sun=None):
    """Far to near: pale ridges, then a black summit with a flat top between x0 and x1 at y."""
    rng=np.random.default_rng(seed)
    img=np.tile(PAPER,(H,W,1)) if not night else ramp(np.clip(.02+yy/H*.36,0,1),GREY)
    if sun:
        x,y,r=sun; d=np.hypot(xx-x,yy-y); img[d<r]=Y
    L=[(1,.86,92,34),(2,.72,104,34),(3,.50,118,34)] if not night else [(1,.46,92,34),(2,.36,104,34),(3,.27,118,34)]
    for k,t,b,a in L: ridge(img,hills(seed*7+k,b,a,[(46,.6),(17,.28),(5,.12)]),t,GREY,rng,contrast=.2)
    if plateau:
        x0,x1,y=plateau; x=np.arange(W); rough=noise1(W,6,rng)*7+noise1(W,2.5,rng)*3
        l=np.clip(x0-x,0,None); r=np.clip(x-x1,0,None); c=y+(l**.86)*1.05+(r**.86)*1.05+np.where((l+r)>0,rough*np.minimum((l+r)/10,1),0)
        ridge(img,np.minimum(c,H+4),.07,GREY,rng,gold=.9,contrast=.22)
    return img
# --- 3D: signed distance, orthographic-ish camera
def rot(a): c,s=np.cos(a),np.sin(a); return c,s
def box(p,c,b,r=.0):
    q=np.abs(p-np.array(c))-np.array(b)+r; return np.linalg.norm(np.maximum(q,0),axis=-1)+np.minimum(q.max(-1),0)-r
def cyl(p,c,r,h):
    q=p-np.array(c); d=np.stack([np.hypot(q[...,0],q[...,2])-r,np.abs(q[...,1])-h],-1); return np.minimum(d.max(-1),0)+np.linalg.norm(np.maximum(d,0),axis=-1)
def sph(p,c,r): return np.linalg.norm(p-np.array(c),axis=-1)-r
def render(img,scene,cx,foot,scale,yaw=.55,pitch=.22,light=(-.55,.75,.5),clip=None):
    """scene(p)->(list of (distance, material)). Materials: 'y' yellow, 'w' white, 'k' black, 'g' grey, 'Y' glowing. World y=0 sits on pixel row `foot`."""
    u=(xx-cx)/scale; v=(foot-yy)/scale; cy,sy=rot(yaw); cp,sp=rot(pitch)
    right=np.array([cy,0,-sy]); fwd=np.array([-sy*cp,-sp,-cy*cp]); up=np.cross(right,fwd)
    if up[1]<0: up=-up
    o=u[...,None]*right+(v/up[1])[...,None]*np.array([0,1,0])*up[1]*0+v[...,None]*up-fwd*8
    f=lambda p:np.stack([d for d,_ in scene(p)],-1)
    t=np.zeros((H,W)); 
    for _ in range(90): t=np.minimum(t+f(o+t[...,None]*fwd).min(-1)*.9,20)
    p=o+t[...,None]*fwd; ds=f(p); hit=(ds.min(-1)<.02)&(t<19); mid=ds.argmin(-1); mats=[m for _,m in scene(p[:1,:1])]
    e=.012; n=np.stack([f(p+np.eye(3)[i]*e).min(-1)-f(p-np.eye(3)[i]*e).min(-1) for i in range(3)],-1); n/=np.linalg.norm(n,axis=-1,keepdims=True)+1e-9
    L=np.array(light)/np.linalg.norm(light); dif=np.clip((n*L).sum(-1),0,1)
    sh=np.ones((H,W)); s=np.full((H,W),.06)
    for _ in range(36): d=f(p+n*.03+s[...,None]*L).min(-1); sh=np.minimum(sh,np.clip(9*d/s,0,1)); s=s+np.clip(d,.03,.3)
    ao=np.clip(f(p+n*.16).min(-1)/.16,0,1)
    lit=dif*(.25+.75*sh); base={'y':(.40,.50,YEL),'w':(.42,.60,GREY),'g':(.22,.42,GREY),'k':(.03,.27,GREY),'Y':(.9,.2,YEL)}
    if clip is not None: hit&=clip
    for i,m in enumerate(mats):
        a,b,pal=base[m]; k=hit&(mid==i); tone=(a+b*lit)*(.72+.28*ao) if m!='Y' else np.full((H,W),.76); img[k]=ramp(tone,pal)[k]
    # one-pixel ink outline where the object, depth or facing changes
    dt=np.where(hit,t,30.); ed=np.zeros((H,W),bool)
    for ax in(0,1):
        a=np.abs(np.diff(dt,axis=ax))>.22; nn=(np.diff(n,axis=ax)**2).sum(-1)>.5; mm=np.diff(np.where(hit,mid,-1),axis=ax)!=0
        k=a|nn|mm; pad=[(0,0),(0,0)]; pad[ax]=(0,1); ed|=np.pad(k,pad)
    dark=np.isin(mid,[i for i,m in enumerate(mats) if m=='k'])
    img[ed&hit&~dark]=GREY[0]; img[ed&hit&dark]=GREY[2]
    return hit
def armchair(m='y'):
    def s(p): return [(box(p,(0,.42,.05),(.62,.17,.55),.09),m),(box(p,(0,.95,-.50),(.62,.62,.17),.13),m),(np.minimum(box(p,(-.74,.52,.02),(.15,.34,.62),.11),box(p,(.74,.52,.02),(.15,.34,.62),.11)),m),
        (np.minimum.reduce([cyl(p,(x,.1,z),.06,.14) for x in(-.66,.66) for z in(-.45,.5)]),'k')]
    return s
def chair(m,dx=0):
    def s(p): return [(box(p,(dx,.62,0),(.36,.07,.36),.03),m),(box(p,(dx,1.15,-.32),(.36,.40,.06),.03),m),(np.minimum.reduce([box(p,(dx+x,.3,z),(.045,.32,.045)) for x in(-.3,.3) for z in(-.3,.3)]+[box(p,(dx+x,.8,-.32),(.045,.3,.045)) for x in(-.3,.3)]),m)]
    return s
def both(*ss): return lambda p:[x for s in ss for x in s(p)]
def save(img,n): Image.fromarray(img.astype(np.uint8)).resize((W*PX,H*PX),0).quantize(24).save(OUT+n+'.png',optimize=True)
def door(opened):
    def s(p):
        fr=np.minimum.reduce([box(p,(-.78,1.3,0),(.12,1.32,.16)),box(p,(.78,1.3,0),(.12,1.32,.16)),box(p,(0,2.68,0),(.95,.12,.2))]); r=[(fr,'w'),(box(p,(0,.03,.05),(1.0,.07,.34)),'w')]
        if opened:
            a=1.95; q=p-np.array((-.66,0,.1)); c,ss=np.cos(a),np.sin(a); q=np.stack([c*q[...,0]-ss*q[...,2],q[...,1],ss*q[...,0]+c*q[...,2]],-1)
            r+=[(box(q,(.64,1.33,0),(.62,1.24,.05)),'k'),(box(p,(0,1.33,-.1),(.66,1.24,.02)),'Y')]
        else:
            r+=[(box(p,(0,1.38,.02),(.60,1.18,.06)),'k'),(box(p,(0,1.33,-.1),(.66,1.28,.02)),'Y'),(sph(p,(.42,1.25,.14),.075),'y')]
        return r
    return s
def s_joined(): i=world(3,plateau=(78,162,112)); render(i,door(False),120,113,29,yaw=.5); save(i,'joined')
def s_open():
    i=world(3,plateau=(78,162,112)); 
    render(i,door(True),120,113,29,yaw=.5)
    c=(yy>=113)&(np.abs((xx-118)+(yy-113)*.55)<15+(yy-113)*.75)&(bay>np.clip((yy-113)/34,0,1)); i[c]=Y; save(i,'open')
def s_unfinished():
    """The same chair, painted halfway: the rest is only its outline."""
    i=world(3,plateau=(82,158,106)); bg=i.copy(); hit=render(i,armchair(),120,108,34,yaw=.55); ink=(i==GREY[0]).all(-1)
    un=hit&(xx+((yy//3)*7%5)>122)&(yy<107); edge=hit&~(np.roll(hit,1,0)&np.roll(hit,-1,0)&np.roll(hit,1,1)&np.roll(hit,-1,1)); line=(ink|edge)&((xx+yy)%4<3)
    i[un]=bg[un]; i[un&line]=GREY[0]; save(i,'unfinished')
def s_received():
    i=world(8,plateau=(86,154,112))
    def hg(p):
        yh=np.abs(p[...,1]-1.3); rad=.13+.52*np.clip(yh/1.0,0,1)**.75; r=np.hypot(p[...,0],p[...,2]); g=np.maximum((r-rad)*.6,yh-1.02)
        top=np.maximum(g+.06,np.maximum(p[...,1]-1.92,1.3-p[...,1])); bot=np.maximum(g+.06,p[...,1]-(.72-.45*r)); st=cyl(p,(0,.95,0),.05,.4)
        sand=np.minimum.reduce([top,bot,st]); caps=np.minimum(cyl(p,(0,.14,0),.82,.14),cyl(p,(0,2.46,0),.82,.14)); rods=np.minimum.reduce([cyl(p,(.68*np.cos(a),1.3,.68*np.sin(a)),.05,1.1) for a in(.3,2.4,4.5)])
        return [(caps,'k'),(rods,'k'),(sand*.7,'y')]
    hit=render(i,hg,120,113,30,yaw=.3)
    # glass: a thin ink line around the bulbs
    for y in range(H):
        v=(113-y)/30/np.cos(.22)+.0
        if .3<v<2.3:
            w=(.13+.52*min(abs(v-1.3)/1.0,1)**.75)*30
            for sx in(-1,1):
                X=int(round(120+sx*w)); i[y,X]=GREY[0]
    save(i,'received')
def s_seat(): i=world(3,plateau=(82,158,106)); render(i,armchair(),120,108,34,yaw=.55); save(i,'seat')
def s_reminder(): i=world(6,plateau=(88,176,108),sun=(74,58,25)); render(i,armchair(),134,110,30,yaw=.55,light=(-.8,.5,.35)); save(i,'reminder')
def s_lastday():
    i=world(6,plateau=(88,176,108),night=True,sun=(70,92,25)); rng=np.random.default_rng(4)
    for _ in range(38):
        x,y=rng.integers(0,W),rng.integers(0,52); i[y,x]=PAPER if rng.random()>.3 else GREY[3]
    render(i,armchair(),134,110,30,yaw=.55,light=(-.9,.25,.35)); save(i,'last-day')
def s_full():
    i=world(11,plateau=(14,226,110))
    for k in range(5): render(i,chair('k' if k<4 else 'w'),38+k*41,112,32,yaw=.5,pitch=.2)
    save(i,'full')
def s_released():
    i=world(3,plateau=None); peak(i,21,(168,214,80)); render(i,armchair(),191,82,24,yaw=.55); peak(i,3,(40,112,112)); c=(np.abs(xx-76)<21)&(yy>=112)&(yy<115); i[c]=Y; save(i,'released')
def s_paid():
    i=world(12,plateau=(34,206,112))
    def desk(p):
        q=p-np.array((0,0,-.55)); mon=[box(q,(x,1.72,-.1),(.56,.38,.05),.02) for x in(-.62,.62)]; scr=[]
        return [(box(q,(0,.98,0),(1.55,.06,.55),.02),'w'),(np.minimum.reduce([box(q,(x,.47,z),(.06,.47,.06)) for x in(-1.42,1.42) for z in(-.42,.42)]),'k'),(np.minimum.reduce(mon+[box(q,(x,1.2,-.1),(.06,.2,.05)) for x in(-.62,.62)]),'k'),
         (np.minimum.reduce([box(q,(-1.02+k*.16,1.52+h/2,-.03),(.045,h/2+.04,.03)) for k,h in enumerate((.1,.18,.14,.28,.36,.44))]),'Y'),
         (np.minimum.reduce([box(q,(.22+k*.16,1.56+h,-.03),(.085,.03,.03)) for k,h in enumerate((.02,.1,.06,.2,.26,.36))]),'Y'),(cyl(q,(1.25,1.12,.25),.09,.1),'w')]
    render(i,desk,138,110,33,yaw=.42,pitch=.26)
    render(i,armchair(),62,117,30,yaw=-.75,pitch=.26); save(i,'paid')
# --- what a seat includes: one small object each
N=38
def icon(name,scene,scale,foot=30,**k):
    i=np.tile(PAPER,(H,W,1)); render(i,scene,120,60+foot,scale,**k); c=i[60:60+N,120-N//2:120-N//2+N]
    Image.fromarray(c.astype(np.uint8)).resize((N*6,N*6),0).quantize(16).save(OUT+'get-'+name+'.png',optimize=True)
def turned(s,dx,dz,a,k=1.):
    c,z=np.cos(a),np.sin(a)
    def g(p): q=(p-np.array((dx,0,dz)))*k; return [(d/k,m) for d,m in s(np.stack([c*q[...,0]-z*q[...,2],q[...,1],z*q[...,0]+c*q[...,2]],-1))]
    return g
def s_icons():
    icon('mentoring',both(turned(armchair('y'),-.95,0,.95),turned(armchair('k'),.95,0,-.95)),10.5,foot=28,yaw=0,pitch=.35)
    icon('library',lambda p:[(box(p,(0,.22,0),(1.05,.2,.75),.03),'k'),(box(p,(.06,.66,.03),(.95,.2,.7),.03),'w'),(box(p,(-.05,1.1,0),(1.0,.2,.72),.03),'y')],13,foot=29,yaw=.6,pitch=.5)
    icon('tools',lambda p:[(box(p,(0,1.25,0),(1.25,.85,.08),.03),'k'),(np.minimum(box(p,(0,.25,-.05),(.1,.25,.06)),box(p,(0,.05,0),(.5,.06,.35))),'w'),(np.minimum.reduce([box(p,(-.8+k*.4,.6+h/2,.1),(.12,h/2,.05)) for k,h in enumerate((.4,.7,.55,.95,1.25))]),'Y')],12.5,foot=31,yaw=.35,pitch=.2)
    def chat(p):
        t=np.maximum(np.abs(p[...,2])-.16,np.maximum(np.abs(p[...,0]+.55)-(p[...,1]-.1)*.5,p[...,1]-.8))*.8
        return [(np.minimum(box(p,(0,1.35,0),(1.2,.75,.18),.15),t),'y'),(np.minimum.reduce([sph(p*np.array((1,1,1)),(x,1.35,.16),.16) for x in(-.55,0,.55)]),'k')]
    icon('channels',chat,13,foot=33,yaw=.4,pitch=.18)
    def play(p):
        q=p-np.array((-.05,1.25,.1)); tr=np.maximum(np.maximum(-q[...,0]-.32,q[...,0]*.5+np.abs(q[...,1])*.87-.28),np.abs(q[...,2])-.06)
        return [(box(p,(0,1.25,0),(1.25,.82,.08),.03),'w'),(tr,'Y'),(np.minimum(box(p,(0,.25,-.05),(.1,.25,.06)),box(p,(0,.05,0),(.5,.06,.35))),'k')]
    icon('classes',play,12.5,foot=31,yaw=.35,pitch=.2)
if __name__=='__main__':
    for n in sys.argv[1:] or [k[2:] for k in list(globals()) if k.startswith('s_')]: globals()['s_'+n]()
