"""Changi tower photo-derived massing. Widths are photo estimates; 78m AGL is OSM-tagged, not surveyed.
Official airport states 81m AMSL, not AGL. See docs/fidelity/singapore-changi.md.
"""
import math
from ldm import Model


def build():
    m = Model('landmark-changi-tower', [
        ('shaft', '#d5bda3', 'solid'), ('cab', '#82918f', 'solid'),
        ('glass', '#334f50', 'glass'), ('roof', '#c7c9be', 'solid'),
        ('seams', '#ac9a88', 'dark')])
    # Slender warm concrete shaft and the flared, three-storey upper head.
    def ring(z, r):
        return [(r*math.cos(i*math.tau/32), r*math.sin(i*math.tau/32), z) for i in range(32)]
    m.loft('shaft', [ring(0,4.6),ring(7,3.8),ring(60,3.8),ring(64,5.4)])
    m.loft('cab', [ring(63,5.1),ring(65,8),ring(69,11.2),ring(72,11.2)])
    m.loft('glass', [ring(72,10.8),ring(76,11.6)], smooth=False)
    m.loft('roof', [ring(76,12),ring(77,11.8),ring(78,9.5)])
    for z,r in [(65,8.1),(68,10.5),(71,11.3)]:
        m.loft('seams',[ring(z,r),ring(z+.22,r)])
    for i in range(16):
        a=i*math.tau/16
        m.cyl('roof',(10.8*math.cos(a),10.8*math.sin(a),72),
              (11.6*math.cos(a),11.6*math.sin(a),76),.13,seg=4)
    m.export({'class':'landmark','height':78,'heightApproximate':True,
              'sources':['https://nowboarding.changiairport.com/discover-changi/things-about-changi-control-tower.html',
                         'https://commons.wikimedia.org/wiki/File:Changi_Airport_control_tower.jpg']})
