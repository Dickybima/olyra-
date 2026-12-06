"""Generates the KLIEO QUANTUM laurel monogram (public/assets/img/logo-klieo.svg) and favicon."""
import math, pathlib

OUT = pathlib.Path(__file__).resolve().parent.parent / "public" / "assets" / "img"
GOLD = "url(#kq-gold)"

def leaf(x, y, rot, L):
    w = L * 0.24
    return (f'<path d="M0,0 C{L*.3:.1f},-{w:.1f} {L*.75:.1f},-{w:.1f} {L:.1f},0 '
            f'C{L*.75:.1f},{w:.1f} {L*.3:.1f},{w:.1f} 0,0Z" transform="translate({x:.1f},{y:.1f}) rotate({rot:.1f})" fill="{GOLD}"/>')

def laurel(side):
    cx, cy, R = 100, 100, 70
    angs = [110 + i * 13 for i in range(9)]
    mirror = (lambda x: 200 - x) if side > 0 else (lambda x: x)
    pts = [(mirror(cx + R * math.cos(math.radians(a))), cy + R * math.sin(math.radians(a))) for a in angs + [angs[-1] + 6]]
    out = ['<path d="M' + " L".join(f"{x:.1f},{y:.1f}" for x, y in pts) + f'" fill="none" stroke="{GOLD}" stroke-width="1.6" stroke-linecap="round"/>']
    for i, a in enumerate(angs):
        x, y = pts[i]
        L = 15 - i * 0.6
        for off in (-38, 38):
            rot = a - 90 + off
            out.append(leaf(x, y, 180 - rot if side > 0 else rot, L))
    a = angs[-1] + 6
    x, y = pts[-1]
    rot = a + 90
    out.append(leaf(x, y, 180 - rot if side > 0 else rot, 12))
    return "\n  ".join(out)

DEFS = '''<defs>
    <linearGradient id="kq-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e6cc8f"/><stop offset=".5" stop-color="#b08a43"/><stop offset="1" stop-color="#7d5f2a"/></linearGradient>
    <linearGradient id="kq-ink" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9a557"/><stop offset="1" stop-color="#8a6728"/></linearGradient>
  </defs>'''

K = '''<g fill="url(#kq-ink)">
    <path d="M80 62h12v76H80z"/><path d="M72 60h28v4H72zM72 136h28v4H72z"/>
    <path d="M90 106 121 64h7L94 111z"/><path d="M97 97l9-7 31 46h-16z"/>
    <path d="M113 60h22v4h-22zM117 136h26v4h-26z"/>
  </g>'''

ORBIT = f'''<ellipse cx="104" cy="100" rx="50" ry="15" fill="none" stroke="{GOLD}" stroke-width="1.5" transform="rotate(-24 104 100)" opacity=".9"/>
  <circle cx="150" cy="80" r="3.4" fill="#d9bd7c"/>'''

TIE = f'<path d="M93 171 Q100 165 107 171 Q100 176 93 171Z" fill="{GOLD}"/>'

logo = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" role="img" aria-label="KLIEO QUANTUM">
  {DEFS}
  <circle cx="100" cy="100" r="95" fill="none" stroke="{GOLD}" stroke-width="3"/>
  <circle cx="100" cy="100" r="88" fill="none" stroke="{GOLD}" stroke-width="1" stroke-dasharray="1.4 3.6"/>
  {laurel(-1)}
  {laurel(1)}
  {TIE}
  {ORBIT}
  {K}
</svg>
'''
favicon = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
  {DEFS}
  <circle cx="100" cy="100" r="96" fill="#f4f1ea" stroke="{GOLD}" stroke-width="8"/>
  <g transform="translate(100 100) scale(1.35) translate(-104 -100)">{K}</g>
</svg>
'''
(OUT / "logo-klieo.svg").write_text(logo)
(OUT / "favicon.svg").write_text(favicon)
print("written", OUT)
