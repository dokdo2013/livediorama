"""Photo-derived architectural landmarks. Sources and approximation limits: docs/fidelity/sfo-control-tower.md."""
import math
from ldm import Model


def build():
    m = Model('landmark-sfo-tower', [
        ('aluminium', '#ccd0d6', 'solid'), ('cab', '#2e5753', 'glass'),
        ('waterfall', '#73b5df', 'light'), ('seam', '#929aa4', 'dark'),
        ('roof', '#dfe2e5', 'solid')])
    # +X east/airfield; waterfall on -X west/landside. Heights are metres.
    # 221ft overall is official. Ring widths and cab dimensions are photo estimates.
    levels = [(0,5.3,5.1),(8,5.4,5.2),(20,5.8,5.6),(32,6.5,6.2),
              (43,7.8,7.2),(51,9.3,8.3),(57,11.2,9.5),(60,12.0,10.1)]
    n = 40
    def ring(z, rx, ry):
        return [(rx*math.cos(i*2*math.pi/n), ry*math.sin(i*2*math.pi/n), z) for i in range(n)]
    m.loft('aluminium', [ring(*v) for v in levels])
    # Recessed waterfall reads as a blue ribbon cut into the curved west face.
    for a,b in zip(levels, levels[1:]):
        def band(v):
            z,rx,ry=v
            return [(rx*1.002*math.cos(t),ry*1.002*math.sin(t),z) for t in [math.pi-.24, math.pi, math.pi+.24]]
        m.loft('waterfall', [band(a), band(b)], cap_start=False, cap_end=False, close=False)
    # Delicate horizontal panel joints, not a stack of heavy concrete disks.
    for z in range(10,60,5):
        for a,b in zip(levels,levels[1:]):
            if a[0] <= z <= b[0]:
                t=(z-a[0])/(b[0]-a[0]); rx=a[1]+(b[1]-a[1])*t; ry=a[2]+(b[2]-a[2])*t
                m.loft('seam',[ring(z,rx*1.002,ry*1.002),ring(z+.07,rx*1.002,ry*1.002)],False,False)
                break
    # Small setback faceted cab, not the former 42m diameter saucer.
    def cab(z,rx,ry):
        return [(1.8+rx*math.cos(i*math.tau/16),ry*math.sin(i*math.tau/16),z) for i in range(16)]
    m.loft('roof',[cab(60,7.0,6.0),cab(60.7,7.1,6.1)],smooth=False)
    m.loft('cab',[cab(60.7,6.5,5.5),cab(64.3,7.1,6.0)],smooth=False)
    for i in range(16):
        a=i*math.tau/16
        m.cyl('roof',(1.8+6.5*math.cos(a),5.5*math.sin(a),60.7),
               (1.8+7.1*math.cos(a),6.0*math.sin(a),64.3),.10,seg=4)
    m.loft('roof',[cab(64.3,7.7,6.6),cab(65.0,7.5,6.4)],smooth=False)
    for x,y,h in [(1,0,67.36),(4,1,66.7),(-1,2,66.5),(2,-3,66.7)]:
        m.cyl('seam',(x,y,65),(x,y,h),.10,seg=6)
    m.export({'class':'landmark','height':67.36,'sources':['https://www.flysfo.com/ATCT','https://front.global/project/sfo-control-tower/']})
