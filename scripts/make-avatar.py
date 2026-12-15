"""Draw the Test Impact app avatar (developer console and install page).

The picture is a small test report: three rows with a pass check, a fail cross
and a flaky dot, the three states the issue panel shows. Drawn at 4x size and
scaled down for smooth edges. Kept inside a centred circle, because some
Atlassian screens crop avatars to a circle.

Usage: python scripts/make-avatar.py [output.png]  (default assets/avatar-simple.png)
"""
import math
import sys
from PIL import Image, ImageDraw

SIZE = 512          # final size in pixels
SCALE = 4           # supersampling factor
S = SIZE * SCALE

BLUE_TOP = (12, 102, 228)     # Atlassian blue (#0C66E4)
BLUE_BOTTOM = (9, 50, 108)    # darker blue (#09326C)
WHITE = (255, 255, 255)
GREEN = (34, 160, 107)        # pass (#22A06B)
RED = (201, 55, 44)           # fail (#C9372C)
AMBER = (226, 154, 0)         # flaky (#E29A00)
BAR = (198, 213, 236)         # light grey-blue row text


def px(v):
    """Convert a 512-grid value to supersampled pixels."""
    return int(v * SCALE)


def main(out):
    img = Image.new("RGB", (S, S))
    draw = ImageDraw.Draw(img)

    # Background: vertical gradient, full bleed (the console rounds the corners).
    for y in range(S):
        t = y / (S - 1)
        c = tuple(int(a + (b - a) * t) for a, b in zip(BLUE_TOP, BLUE_BOTTOM))
        draw.line([(0, y), (S, y)], fill=c)

    # White report card in the middle.
    draw.rounded_rectangle([px(92), px(96), px(420), px(416)], radius=px(44), fill=WHITE)

    # Three rows: status mark on the left, a "test name" bar on the right.
    rows = [(166, "pass", 160), (256, "fail", 120), (346, "flaky", 142)]
    for cy, kind, bar_len in rows:
        cx, r = 160, 34
        colour = {"pass": GREEN, "fail": RED, "flaky": AMBER}[kind]
        draw.ellipse([px(cx - r), px(cy - r), px(cx + r), px(cy + r)], fill=colour)
        w = px(10)
        if kind == "pass":
            draw.line([(px(cx - 15), px(cy + 1)), (px(cx - 4), px(cy + 12)), (px(cx + 16), px(cy - 11))],
                      fill=WHITE, width=w, joint="curve")
        elif kind == "fail":
            d = 12
            draw.line([(px(cx - d), px(cy - d)), (px(cx + d), px(cy + d))], fill=WHITE, width=w)
            draw.line([(px(cx - d), px(cy + d)), (px(cx + d), px(cy - d))], fill=WHITE, width=w)
        else:
            # Flaky: a smooth "~" wave (one sine period), drawn as round-capped dots.
            pts = [(cx - 17 + i * 34 / 40, cy - 8 * math.sin(i / 40 * 2 * math.pi)) for i in range(41)]
            rr = 5
            for x, y in pts:
                draw.ellipse([px(x - rr), px(y - rr), px(x + rr), px(y + rr)], fill=WHITE)
        draw.rounded_rectangle([px(214), px(cy - 13), px(214 + bar_len), px(cy + 13)],
                               radius=px(13), fill=BAR)

    img = img.resize((SIZE, SIZE), Image.LANCZOS)
    img.save(out, "PNG", optimize=True)
    print("wrote", out)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "assets/avatar-simple.png")
