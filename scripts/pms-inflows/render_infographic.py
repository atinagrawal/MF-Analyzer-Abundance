#!/usr/bin/env python3
"""
render_infographic.py — PMS net-inflows infographic (Abundance Financial Services branding)

Usage:
    python3 render_infographic.py metrics.json out.png [--svg out.svg]

metrics.json is produced by pms_inflows_analyze.py (or written by hand for a draft).
Renders a 1080x1350 portrait (4:5, Instagram/LinkedIn) SVG and converts it to PNG
with cairosvg. Fonts: Inter (falls back to any sans-serif).
"""
import json
import sys
from html import escape

from PIL import ImageFont

W, H = 1080, 1350
M = 56  # side margin

C = {
    "forest": "#2C6630",
    "mid": "#3F8340",
    "leaf": "#96B939",
    "gold": "#C9A227",
    "ink": "#1D261E",
    "muted": "#5C665D",
    "faint": "#8A928A",
    "line": "#E4E0D3",
    "bg": "#FBF8F1",
    "card": "#FFFFFF",
    "goldbg": "#FBF3DC",
    "red": "#B4442E",
    "redbg": "#F8E6E1",
    "grey": "#C9CCC4",
}

FONT_FILES = {
    400: "/usr/share/fonts/opentype/inter/Inter-Regular.otf",
    500: "/usr/share/fonts/opentype/inter/Inter-Medium.otf",
    600: "/usr/share/fonts/opentype/inter/Inter-SemiBold.otf",
    700: "/usr/share/fonts/opentype/inter/Inter-Bold.otf",
    800: "/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf",
}
_font_cache = {}


def text_w(s, size, weight=400):
    key = (size, weight)
    if key not in _font_cache:
        try:
            _font_cache[key] = ImageFont.truetype(FONT_FILES[weight], size)
        except Exception:
            _font_cache[key] = None
    f = _font_cache[key]
    if f is None:
        return len(s) * size * 0.55
    return f.getlength(s)


def wrap(s, size, weight, max_w):
    words, lines, cur = s.split(), [], ""
    for w_ in words:
        t = (cur + " " + w_).strip()
        if text_w(t, size, weight) <= max_w:
            cur = t
        else:
            lines.append(cur)
            cur = w_
    if cur:
        lines.append(cur)
    return lines


def fmt_in(n):
    """Indian digit grouping: 124720 -> 1,24,720"""
    neg = n < 0
    s = str(int(round(abs(n))))
    if len(s) > 3:
        head, tail = s[:-3], s[-3:]
        parts = []
        while len(head) > 2:
            parts.insert(0, head[-2:])
            head = head[:-2]
        if head:
            parts.insert(0, head)
        s = ",".join(parts + [tail])
    return ("−" if neg else "") + s


class Svg:
    def __init__(self):
        self.el = []

    def rect(self, x, y, w, h, fill, rx=0, stroke=None, sw=1, opacity=None):
        st = f' stroke="{stroke}" stroke-width="{sw}"' if stroke else ""
        op = f' fill-opacity="{opacity}"' if opacity is not None else ""
        self.el.append(f'<rect x="{x:.1f}" y="{y:.1f}" width="{max(w,0):.1f}" height="{h:.1f}" rx="{rx}" fill="{fill}"{op}{st}/>')

    def line(self, x1, y1, x2, y2, stroke, sw=1, dash=None):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        self.el.append(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{stroke}" stroke-width="{sw}"{d}/>')

    def text(self, x, y, s, size=16, weight=400, fill=C["ink"], anchor="start", ls=None):
        lsa = f' letter-spacing="{ls}"' if ls is not None else ""
        self.el.append(
            f'<text x="{x:.1f}" y="{y:.1f}" font-family="Inter, Helvetica, Arial, sans-serif" font-size="{size}" '
            f'font-weight="{weight}" fill="{fill}" text-anchor="{anchor}"{lsa}>{s}</text>')

    def rich(self, x, y, parts, size=16, anchor="start"):
        """parts: list of (text, weight, fill)."""
        spans = "".join(f'<tspan font-weight="{w}" fill="{f}">{escape(t)}</tspan>' for t, w, f in parts)
        self.el.append(
            f'<text x="{x:.1f}" y="{y:.1f}" font-family="Inter, Helvetica, Arial, sans-serif" font-size="{size}" '
            f'text-anchor="{anchor}" xml:space="preserve">{spans}</text>')

    def svg(self):
        return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">'
                + "".join(self.el) + "</svg>")


def kicker(s, x, y, color):
    s.text(x, y, escape(color[1]), size=13, weight=700, fill=color[0], ls=1.6)


def build(m):
    s = Svg()
    s.rect(0, 0, W, H, C["bg"])
    # soft brand wash top-right

    # ---------- Header ----------
    win = m["window"]
    pill = f'PMS NET INFLOWS  ·  {win["start"].upper()} → {win["end"].upper()}'
    pw = text_w(pill, 14, 700) + 1.6 * len(pill) + 36
    s.rect(M, 38, pw, 36, C["forest"], rx=18)
    s.text(M + 18, 61.5, escape(pill), size=14, weight=700, fill="#FFFFFF", ls=1.6)
    if m.get("draft"):
        s.rect(W - M - 150, 38, 150, 36, C["goldbg"], rx=18, stroke=C["gold"], sw=1.5)
        s.text(W - M - 75, 61.5, "DRAFT · REVIEW", size=13, weight=700, fill="#8A6D12", anchor="middle", ls=1.2)

    n, share = m["top_n"], m["top_share_pct"]
    total = m["top_inflow_cr"] + m["rest_inflow_cr"]
    others = m["universe_count"] - n
    rest_neg = m["rest_inflow_cr"] < 0
    if rest_neg:
        s.rich(M, 140, [(f"{n} PMS managers took ", 800, C["ink"]), ("more", 800, C["mid"])], size=60)
        s.rich(M, 208, [("than all the new money.", 800, C["ink"])], size=60)
    else:
        s.rich(M, 140, [(f"{n} PMS managers took ", 800, C["ink"]), (f"{share}%", 800, C["mid"])], size=60)
        s.rich(M, 208, [("of the new money.", 800, C["ink"])], size=60)
    s.rich(M, 254, [("Net client money into " + f"{m['universe_count']} PMS managers: ", 400, C["muted"]),
                    (f"₹{fmt_in(round(total, -2))} Cr", 700, C["ink"]), (".", 400, C["muted"])], size=22)
    if rest_neg:
        s.rich(M, 284, [("The other ", 400, C["muted"]), (f"{others}", 700, C["ink"]),
                        (" together saw ", 400, C["muted"]), (f"₹{fmt_in(-m['rest_inflow_cr'])} Cr", 700, C["red"]),
                        (" more leave than come in.", 400, C["muted"])], size=22)
    else:
        s.rich(M, 284, [("The other ", 400, C["muted"]), (f"{others}", 700, C["ink"]),
                        (" together added just ", 400, C["muted"]),
                        (f"{m['rest_aum_add_pct']}%", 700, C["red"]), (" to their AUM.", 400, C["muted"])], size=22)

    # ---------- Concentration bar ----------
    y0 = 318
    s.text(M, y0, f"TOP {n}  ·  ₹{fmt_in(m['top_inflow_cr'])} CR", size=13, weight=700, fill=C["forest"], ls=1.4)
    s.text(W - M, y0, f"OTHER {others}  ·  {'−' if rest_neg else '~'}₹{fmt_in(abs(round(m['rest_inflow_cr'], -2)))} CR{' NET OUT' if rest_neg else ''}",
           size=13, weight=700, fill=C["red"] if rest_neg else C["faint"], anchor="end", ls=1.4)
    bx, bw, by, bh = M, W - 2 * M, y0 + 12, 44
    gross = max(total, m["top_inflow_cr"])  # when the rest is net negative, scale to the top group's inflow
    s.rect(bx, by, bw, bh, C["grey"], rx=8)
    shades = [C["forest"], C["mid"], "#52954A", "#68A447", "#7CAF42", C["leaf"], "#A9C55A", "#BCD27A", "#CEDD9B"]
    x = bx
    for i, t in enumerate(m["top"]):
        w_ = bw * max(t["inflow"], 0) / gross
        s.rect(x, by, w_, bh, shades[i % len(shades)], rx=8 if i == 0 else 0)
        short = t["name"].split()[0]
        if text_w(short, 13, 600) + 10 < w_:
            s.text(x + w_ / 2, by + 27, escape(short), size=13, weight=600,
                   fill="#FFFFFF" if i < 5 else C["ink"], anchor="middle")
        s.line(x + w_, by, x + w_, by + bh, C["bg"], 2)
        x += w_
    s.text(bx, by + bh + 22, "Each block is one manager's net inflow." + (
        " The rest saw net outflows, so the bar shows the top group alone." if rest_neg else " The grey sliver is everyone else."),
        size=13.5, fill=C["faint"])

    # ---------- The nine ----------
    ty = 440
    RH = 46
    s.text(M, ty, f"THE {n} · NET INFLOW (₹ CR)", size=13, weight=700, fill=C["forest"], ls=1.4)
    cols = {"aum": 850, "pct": 950, "cl": W - M}
    s.text(cols["aum"], ty, f"AUM {m['window']['start'][:3].upper()}-{m['window']['start'][-2:]} → {m['window']['end'][:3].upper()}-{m['window']['end'][-2:]}",
           size=11.5, weight=700, fill=C["faint"], anchor="end", ls=0.8)
    s.text(cols["pct"], ty, "% OF START", size=11.5, weight=700, fill=C["faint"], anchor="end", ls=0.8)
    s.text(cols["cl"], ty, "CLIENTS", size=11.5, weight=700, fill=C["faint"], anchor="end", ls=0.8)
    s.rect(M - 16, ty + 12, W - 2 * M + 32, 9 * RH + 10, C["card"], rx=16, stroke=C["line"])
    maxin = max(t["inflow"] for t in m["top"])
    bar_x, bar_max = 292, 250
    for i, t in enumerate(m["top"]):
        ry = ty + 46 + i * RH
        if i:
            s.line(M, ry - 29, W - M, ry - 29, C["line"])
        s.text(M, ry, f"{i+1}", size=15, weight=600, fill=C["faint"])
        s.text(M + 26, ry, escape(t["name"]), size=19, weight=700, fill=C["ink"])
        bl = bar_max * t["inflow"] / maxin
        s.rect(bar_x, ry - 16, bl, 20, C["mid"] if i else C["forest"], rx=4)
        s.text(bar_x + bl + 8, ry, fmt_in(t["inflow"]), size=18, weight=800, fill=C["ink"])
        a1 = fmt_in(t["aum1"])
        s.text(cols["aum"], ry, a1, size=16.5, weight=700, fill=C["ink"], anchor="end")
        s.text(cols["aum"] - text_w(a1, 16.5, 700) - 6, ry, f"{fmt_in(t['aum0'])} →", size=16.5, fill=C["muted"], anchor="end")
        s.text(cols["pct"], ry, f"+{t['inflow_pct']}%", size=17, weight=800, fill=C["mid"], anchor="end")
        cg = t["client_growth"]
        s.text(cols["cl"], ry, ("+" if cg > 0 else "") + f"{cg}%", size=16.5, weight=600,
               fill=C["ink"] if cg else C["faint"], anchor="end")

    # ---------- Two cards ----------
    cy = 898
    cw = (W - 2 * M - 20) / 2
    # left: small bases
    s.rect(M - 16 + 0, cy, cw + 8, 198, C["goldbg"], rx=16)
    sb = m["small_base"]
    s.text(M + 4, cy + 32, "SMALL BASES, FAST GROWTH", size=13, weight=700, fill="#8A6D12", ls=1.4)
    s.text(M + 4, cy + 52, "AUM ₹100–650 Cr a year ago, growth in AUM", size=13, fill=C["muted"])
    for i, t in enumerate(sb):
        ry = cy + 84 + i * 21
        s.text(M + 4, ry, escape(t["name"]), size=15, weight=600, fill=C["ink"])
        s.text(M + cw - 100, ry, f"{fmt_in(t['aum0'])} → {fmt_in(t['aum1'])}", size=13.5, fill=C["muted"], anchor="end")
        s.text(M + cw - 12, ry, f"+{t['growth']}%", size=15, weight=800, fill=C["mid"], anchor="end")

    # right: drawdown
    rx0 = M + cw + 20
    dd = m.get("drawdown") or {"month": "Drawdown", "typical": 0, "items": [], "note": "No drawdown month chosen"}
    s.rect(rx0 - 8, cy, cw + 24, 198, C["redbg"], rx=16)
    s.text(rx0 + 12, cy + 32, f"{dd['month'].upper()} · ONE-MONTH RETURN", size=13, weight=700, fill=C["red"], ls=1.4)
    rows = [("Typical PMS", dd["typical"])] + [(it["name"], it["r"]) for it in dd["items"]]
    mx = max([abs(r) for _, r in rows] + [1])
    for i, (nm, r) in enumerate(rows):
        ry = cy + 66 + i * 28
        s.text(rx0 + 12, ry + 2, escape(nm), size=15, weight=700 if i == 0 else 600, fill=C["ink"])
        bl = 190 * abs(r) / mx
        s.rect(rx0 + 130, ry - 13, bl, 18, C["red"] if i == 0 else "#D9826F", rx=3)
        s.text(rx0 + 130 + bl + 8, ry + 2, f"{r:.1f}%".replace("-", "−"), size=15, weight=800, fill=C["red"])
    s.text(rx0 + 12, cy + 180, escape(dd["note"]) + ".", size=13.5, fill=C["muted"])

    # ---------- Stat strip ----------
    sy = 1116
    tw = (W - 2 * M - 2 * 16) / 3
    tiles = [
        (f"{m['terciles']['best']:.1f}% vs {m['terciles']['worst']:.1f}%",
         f"Median inflow, best vs weakest third on 12-month return ({m['terciles']['reporters']} reporting)"),
        (f"+{fmt_in(m['clients']['top'])} vs {fmt_in(m['clients']['rest'])}",
         f"Net new clients: the top {n} vs the other {others} combined"),
        (f"₹{fmt_in(m['soft_months']['fastest20_inflow'])} Cr",
         f"Into the 20 fastest growers in {m['soft_months']['count']} months when the rest saw ₹{fmt_in(-m['soft_months']['rest_outflow'])} Cr leave"),
    ]
    for i, (big, cap) in enumerate(tiles):
        x0 = M + i * (tw + 16)
        s.rect(x0 - 4, sy, tw + 8, 94, C["card"], rx=14, stroke=C["line"])
        s.text(x0 + 12, sy + 36, escape(big), size=24, weight=800, fill=C["forest"])
        for j, ln in enumerate(wrap(cap, 13, 400, tw - 22)[:3]):
            s.text(x0 + 12, sy + 58 + j * 16, escape(ln), size=13, fill=C["muted"])

    # ---------- Method + disclaimer ----------
    fy = 1250
    method = m.get("method") or (
        "Source: SEBI monthly PMS reports (APMI VISTA). Universe: PMS with AUM above ₹100 Cr at both ends, 50+ clients, "
        "ticket up to ₹25 Cr; PF-heavy and advisory-led houses excluded. Net inflow = "
        "discretionary + non-discretionary + co-investment net flows. Returns as reported to SEBI, not audited. "
        "Past performance may or may not be sustained in future. For information only, not investment advice or a "
        "recommendation of any portfolio manager. Investments in securities are subject to market risks.")
    for j, ln in enumerate(wrap(method, 10.6, 400, W - 2 * M)[:4]):
        s.text(M, fy - 20 + j * 13.5, escape(ln), size=10.6, fill=C["faint"])

    s.rect(0, H - 40, W, 40, C["forest"])
    s.rect(0, H - 40, W, 3, C["gold"])
    s.text(W / 2, H - 14, "Atin Kumar Agrawal  |  Abundance Financial Services  |  APMI Registered PMS Distributor  |  APRN04279",
           size=14, weight=600, fill="#FFFFFF", anchor="middle")
    return s.svg()


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(1)
    m = json.load(open(sys.argv[1]))
    svg = build(m)
    if "--svg" in sys.argv:
        open(sys.argv[sys.argv.index("--svg") + 1], "w").write(svg)
    import cairosvg
    cairosvg.svg2png(bytestring=svg.encode("utf-8"), write_to=sys.argv[2], output_width=W * 2, output_height=H * 2)
    print("wrote", sys.argv[2])


if __name__ == "__main__":
    main()
