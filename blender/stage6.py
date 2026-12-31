"""Builds the stage 6 model: a more natural valley, forest and mountains.

Run from the repository root (it takes a minute or two):

    blender --background --factory-startup --python blender/stage6.py

It writes public/models/terrain.glb and blender/stage6.blend, replacing both.
It replaced the low-polygon view of stage 5, which is in the git history.
If you edit the .blend by hand, export from Blender and stop rerunning this.

Things to look at in the .blend:

- Instancing: every tree of one shape is a linked duplicate (Alt+D) of one mesh.
  Edit one in edit mode and all of them change. The export stores each mesh once.
- Alpha cutout: the boughs are flat strips. Their ragged outline comes from the
  transparency of the "foliage" image, drawn by paint_atlas() below.
- Painted mountains: the gullies, rock, snow and moonlight are in an image for
  each ridge (see Ridge.paint()), so they are sharper than the mesh is.

Set the viewport shading to Material Preview to see the textures.

Units are metres and Z is up. The window wall is at Y 2, the visitor looks
along +Y from about Y -1.2, Z 1.55, and the valley floor is at Z -3.
"""

import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from stage2 import LAYOUT, ROOT  # noqa: E402

GROUND = -3.0

# Toward the moon, for painting only: high, to the left and a little behind.
MOON = np.array((-0.75, -0.25, 0.6)) / np.linalg.norm((-0.75, -0.25, 0.6))
# The sky's color at the horizon, which the site's sky has too.
HAZE = LAYOUT["haze"]


def rgb(hex_color):
    return np.array([int(hex_color[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)


def mix(a, b, t):
    """Blends colors. `t` may be one number or an array of them."""
    t = np.asarray(t, np.float32)[..., None]
    return a * (1 - t) + b * t


def smoothstep(low, high, value):
    t = np.clip((value - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------------- noise

LATTICE = np.random.default_rng(6).random((256, 256)).astype(np.float32)


def noise(x, y):
    """Smooth noise from 0 to 1, for numbers or arrays."""
    x, y = np.asarray(x, np.float64), np.asarray(y, np.float64)
    xi, yi = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    fx, fy = x - xi, y - yi
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    x0, x1, y0, y1 = xi & 255, (xi + 1) & 255, yi & 255, (yi + 1) & 255
    low = LATTICE[y0, x0] * (1 - fx) + LATTICE[y0, x1] * fx
    high = LATTICE[y1, x0] * (1 - fx) + LATTICE[y1, x1] * fx
    return low * (1 - fy) + high * fy


def fbm(x, y, octaves=5):
    """Fractal noise around 0, roughly -1 to 1."""
    total, amplitude = 0.0, 1.0
    for i in range(octaves):
        total = total + (noise(x * 2 ** i + i * 17.3, y * 2 ** i + i * 5.1) - 0.5) * amplitude
        amplitude *= 0.5
    return total


def ridged(x, y, octaves=4):
    """Noise with sharp creases, 0 to 1. The creases read as aretes and gullies."""
    total, amplitude, scale = 0.0, 0.5, 1.0
    for i in range(octaves):
        n = 1 - np.abs(noise(x * scale + i * 31.7, y * scale + i * 11.9) * 2 - 1)
        total = total + n * n * amplitude
        amplitude *= 0.5
        scale *= 2.1
    return total / (1 - 0.5 ** octaves)


# --------------------------------------------------------------------- images

def image(name, pixels):
    """A packed Blender image from a (rows, columns, 3 or 4) array, bottom row first."""
    height, width = pixels.shape[:2]
    if pixels.shape[2] == 3:
        pixels = np.dstack([pixels, np.ones((height, width), np.float32)])
    img = bpy.data.images.new(name, width, height, alpha=True)
    img.pixels.foreach_set(np.clip(pixels, 0, 1).astype(np.float32).ravel())
    img.file_format = "PNG"
    img.pack()
    return img


def material(name, img, vertex_color=False):
    """Unlit, so the painted colors show as they are and the room's lamps do nothing."""
    mat = bpy.data.materials.new(name)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    texture = nodes.new("ShaderNodeTexImage")
    texture.image = img
    texture.extension = "EXTEND"
    color = texture.outputs["Color"]
    if vertex_color:
        attribute = nodes.new("ShaderNodeVertexColor")
        attribute.layer_name = "Color"
        multiply = nodes.new("ShaderNodeMix")
        multiply.data_type = "RGBA"
        multiply.blend_type = "MULTIPLY"
        multiply.inputs["Factor"].default_value = 1
        links.new(color, multiply.inputs[6])
        links.new(attribute.outputs["Color"], multiply.inputs[7])
        color = multiply.outputs[2]
    shader = nodes.new("ShaderNodeBsdfPrincipled")
    shader.inputs["Base Color"].default_value = (0, 0, 0, 1)
    shader.inputs["Specular IOR Level"].default_value = 0
    shader.inputs["Emission Strength"].default_value = 1
    links.new(color, shader.inputs["Base Color"])
    links.new(color, shader.inputs["Emission Color"])
    links.new(texture.outputs["Alpha"], shader.inputs["Alpha"])
    output = nodes.new("ShaderNodeOutputMaterial")
    links.new(shader.outputs[0], output.inputs["Surface"])
    return mat


class Canvas:
    """A transparent picture that brush strokes are stamped on."""

    def __init__(self, width, height):
        self.color = np.zeros((height, width, 3), np.float32)
        self.alpha = np.zeros((height, width), np.float32)

    def stroke(self, start, end, width, color, end_width=None):
        """A soft-edged line from start to end, in pixels, tapering to end_width."""
        (x0, y0), (x1, y1) = start, end
        end_width = width * 0.3 if end_width is None else end_width
        reach = max(width, end_width) + 1
        rows, columns = self.alpha.shape
        left, right = max(0, int(min(x0, x1) - reach)), min(columns, int(max(x0, x1) + reach) + 1)
        low, high = max(0, int(min(y0, y1) - reach)), min(rows, int(max(y0, y1) + reach) + 1)
        if left >= right or low >= high:
            return
        y, x = np.mgrid[low:high, left:right].astype(np.float32)
        dx, dy = x1 - x0, y1 - y0
        t = np.clip(((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy + 1e-6), 0, 1)
        distance = np.hypot(x - x0 - t * dx, y - y0 - t * dy)
        cover = np.clip((width + (end_width - width) * t) / 2 + 0.5 - distance, 0, 1)
        area = (slice(low, high), slice(left, right))
        self.color[area] = mix(self.color[area], color, cover)
        self.alpha[area] = self.alpha[area] + cover * (1 - self.alpha[area])

    def rgba(self, background):
        # Clear pixels take a needle color, so the edges do not darken when shrunk.
        color = np.where(self.alpha[..., None] > 0.02, self.color, background)
        return np.dstack([color, self.alpha])


# -------------------------------------------------------------------- foliage

NEEDLE = [rgb("#0c1a26"), rgb("#14292f"), rgb("#1d3a40"), rgb("#2a4a52")]
SNOW = [rgb("#7f93bd"), rgb("#a9badc"), rgb("#cdd9f1"), rgb("#e9effc")]
BARK = rgb("#1b1b26")


def pick(random, colors):
    return colors[random.integers(len(colors))]


def snow_clump(canvas, random, x, y, size):
    """Snow resting on needles: a bluish underside with a paler top."""
    for _ in range(3):
        px, py = x + random.normal(0, size * 0.45), y + random.normal(0, size * 0.18)
        canvas.stroke((px - size * 0.4, py), (px + size * 0.4, py + random.normal(0, size * 0.2)),
                      size * 0.75, pick(random, SNOW[:2]), size * 0.6)
        canvas.stroke((px - size * 0.25, py + size * 0.18), (px + size * 0.25, py + size * 0.2),
                      size * 0.45, pick(random, SNOW[2:]), size * 0.35)


def bough_from_above(random, width=512, height=256):
    """A branch seen from above: the trunk end at the left, the tip at the right."""
    canvas = Canvas(width, height)
    middle = height / 2
    canvas.stroke((4, middle), (width * 0.93, middle), 9, BARK, 3)
    clumps = []
    for i in range(34):
        along = (i + random.random()) / 34
        x = 10 + along * width * 0.86
        side = 1 if i % 2 else -1
        length = middle * 0.9 * math.sin(math.pi * (0.12 + along * 0.82)) * random.uniform(0.6, 1.0)
        end = (x + length * 0.75, middle + side * length)
        canvas.stroke((x, middle), end, 6, BARK, 2)
        for _ in range(int(length / 2.2) + 4):
            t = random.random()
            px, py = x + (end[0] - x) * t, middle + (end[1] - middle) * t
            angle = math.atan2(end[1] - middle, end[0] - x) + random.choice((-1, 1)) * random.uniform(0.4, 1.2)
            reach = random.uniform(9, 20)
            canvas.stroke((px, py), (px + math.cos(angle) * reach, py + math.sin(angle) * reach),
                          4.5, pick(random, NEEDLE), 1.5)
        if random.random() < 0.75:
            t = random.uniform(0.2, 0.75)
            clumps.append((x + (end[0] - x) * t, middle + (end[1] - middle) * t, random.uniform(16, 34)))
    for along in np.linspace(0.08, 0.85, 14):
        clumps.append((along * width, middle + random.normal(0, 8), random.uniform(24, 40)))
    for x, y, size in clumps:
        snow_clump(canvas, random, x, y, size)
    return canvas.rgba(NEEDLE[1])


def bough_from_side(random, width=512, height=256):
    """The same branch from the side: needles hanging under it, snow on top."""
    canvas = Canvas(width, height)
    spine = height * 0.66
    canvas.stroke((4, spine), (width * 0.95, spine), 9, BARK, 3)
    for _ in range(620):
        along = random.random() ** 0.9
        x = 8 + along * width * 0.9
        hang = height * 0.5 * (math.sin(math.pi * (0.1 + along * 0.86)) ** 0.7) * random.random() ** 0.7
        canvas.stroke((x, spine + random.uniform(-4, 12)), (x + random.uniform(4, 34), spine - hang),
                      random.uniform(4, 8), pick(random, NEEDLE), 1.5)
    for along in np.linspace(0.03, 0.9, 30):
        if random.random() < 0.85:
            snow_clump(canvas, random, along * width + random.normal(0, 8),
                       spine + random.uniform(5, 18), random.uniform(28, 50) * (1.1 - along * 0.45))
    return canvas.rgba(NEEDLE[1])


def tree_picture(random, spread, gaps, bare, width=256, height=512):
    """A whole conifer seen from the side, for the trees too far off to need depth.

    `spread` is how wide it grows, `gaps` how many boughs are missing and `bare`
    how much trunk shows at the bottom.
    """
    canvas = Canvas(width, height)
    middle = width / 2
    canvas.stroke((middle, 2), (middle, height * 0.97), 11, BARK, 2)
    tiers = 38
    for tier in range(tiers):
        up = bare + (tier + random.random() * 0.7) / tiers * (0.96 - bare)
        reach = width * 0.47 * spread * (1 - up) ** 0.75 + 7
        for side in (-1, 1, random.choice((-1, 1))):
            if random.random() < gaps:
                continue
            length = reach * random.uniform(0.55, 1.05)
            y = up * height + random.normal(0, 4)
            tip = (middle + side * length, y - length * random.uniform(0.22, 0.5))
            canvas.stroke((middle, y), tip, 7, pick(random, NEEDLE[:3]), 2)
            for _ in range(int(length / 4) + 3):
                t = random.random()
                x = middle + (tip[0] - middle) * t
                py = y + (tip[1] - y) * t
                canvas.stroke((x, py), (x + side * random.uniform(2, 14), py - random.uniform(3, 17)),
                              random.uniform(3.5, 6), pick(random, NEEDLE), 1.5)
            if random.random() < 0.85:
                # Snow lies on the outer part of the bough, more on the moonlit side.
                start = random.uniform(0.15, 0.55)
                end = start + random.uniform(0.25, 0.45)
                point = lambda t: (middle + (tip[0] - middle) * t, y + (tip[1] - y) * t + 4)
                canvas.stroke(point(start), point(end), random.uniform(8, 14),
                              pick(random, SNOW[1:] if side < 0 else SNOW[:2]), 3)
    canvas.stroke((middle, height * 0.9), (middle, height * 0.985), 8, NEEDLE[2], 1)
    return canvas.rgba(NEEDLE[1])


def snag_picture(random, width=256, height=512):
    """A dead tree: a pale trunk and broken limbs."""
    canvas = Canvas(width, height)
    middle = width / 2
    wood = [rgb("#2b2c3c"), rgb("#40445a"), rgb("#626c8b")]
    canvas.stroke((middle, 2), (middle + 6, height * 0.94), 15, wood[1], 3)
    canvas.stroke((middle - 3, 2), (middle + 3, height * 0.9), 4, wood[2], 1)
    for _ in range(46):
        up = random.uniform(0.18, 0.92)
        side = random.choice((-1, 1))
        start = (middle + 6 * up, up * height)
        length = width * 0.34 * (1 - up * 0.7) * random.uniform(0.3, 1)
        end = (start[0] + side * length, start[1] + length * random.uniform(-0.5, 0.35))
        canvas.stroke(start, end, 5, pick(random, wood[:2]), 1.5)
        if random.random() < 0.35:
            canvas.stroke((end[0] - side * length * 0.4, end[1] + 3), (end[0], end[1] + 4), 4, SNOW[1], 2)
    return canvas.rgba(wood[0])


# Where each picture sits in the atlas, as (left, bottom, width, height) in pixels.
ATLAS = 1024
CARDS = [(256 * i, 512, 256, 512) for i in range(4)]
ABOVE = (0, 256, 512, 256)
SIDE = (512, 256, 512, 256)
WOOD = (0, 0, 512, 256)


def paint_atlas():
    random = np.random.default_rng(12)
    pixels = np.zeros((ATLAS, ATLAS, 4), np.float32)

    def place(picture, area):
        left, bottom, width, height = area
        picture = picture.copy()
        # A clear margin, so neighbours do not bleed into each other.
        picture[:3, :, 3] = picture[-3:, :, 3] = picture[:, :3, 3] = picture[:, -3:, 3] = 0
        pixels[bottom:bottom + height, left:left + width] = picture

    place(tree_picture(random, spread=1.0, gaps=0.05, bare=0.05), CARDS[0])
    place(tree_picture(random, spread=0.68, gaps=0.1, bare=0.08), CARDS[1])
    place(tree_picture(random, spread=0.8, gaps=0.38, bare=0.2), CARDS[2])
    place(snag_picture(random), CARDS[3])
    place(bough_from_above(random), ABOVE)
    place(bough_from_side(random), SIDE)
    # Bark: solid, with upright streaks.
    y, x = np.mgrid[0:256, 0:512]
    streaks = noise(x / 6, y / 60)[..., None].astype(np.float32)
    pixels[0:256, 0:512, :3] = BARK * (0.7 + streaks * 0.9)
    pixels[0:256, 0:512, 3] = 1
    pixels[0:256, 512:, :3] = NEEDLE[1]
    return image("foliage", pixels)


def uv(area, u, v):
    left, bottom, width, height = area
    return ((left + 3 + u * (width - 6)) / ATLAS, (bottom + 3 + v * (height - 6)) / ATLAS)


class Shape:
    """Collects the triangles of one mesh, with UVs and a shade per corner."""

    def __init__(self):
        self.points, self.faces, self.uvs, self.shades = [], [], [], []

    def quad(self, points, uvs, shades=(1, 1, 1, 1)):
        start = len(self.points)
        self.points += [tuple(p) for p in points]
        self.faces.append(tuple(range(start, start + 4)))
        self.uvs += uvs
        self.shades += shades

    def mesh(self, name, mat):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.points, [], self.faces)
        layer = mesh.uv_layers.new()
        layer.data.foreach_set("uv", np.array(self.uvs, np.float32).ravel())
        colors = mesh.color_attributes.new("Color", "BYTE_COLOR", "CORNER")
        values = np.ones((len(self.shades), 4), np.float32)
        values[:, :3] = np.array(self.shades, np.float32)[:, None]
        colors.data.foreach_set("color_srgb", values.ravel())
        mesh.materials.append(mat)
        return mesh


def trunk(shape, height, radius, sides=5):
    for k in range(sides):
        a, b = math.tau * k / sides, math.tau * (k + 1) / sides
        shape.quad(
            [(radius * math.cos(a), radius * math.sin(a), 0), (radius * math.cos(b), radius * math.sin(b), 0),
             (radius * 0.15 * math.cos(b), radius * 0.15 * math.sin(b), height),
             (radius * 0.15 * math.cos(a), radius * 0.15 * math.sin(a), height)],
            [uv(WOOD, k / sides, 0), uv(WOOD, (k + 1) / sides, 0),
             uv(WOOD, (k + 1) / sides, 1), uv(WOOD, k / sides, 1)])


def bough(shape, random, height, angle, length, droop):
    """One branch: a strip seen from above and a hanging strip seen from the side."""
    out = Vector((math.cos(angle), math.sin(angle), 0))
    across = Vector((-out.y, out.x, 0))
    roll = random.uniform(-0.35, 0.35)
    across = across * math.cos(roll) + Vector((0, 0, math.sin(roll)))
    # Falls away from the trunk, then lifts at the tip.
    spine = [Vector((0, 0, height)) + out * (length * t) +
             Vector((0, 0, -length * droop * (t * 1.55 - t * t * 0.95))) for t in (0, 0.55, 1)]
    half = length * random.uniform(0.3, 0.42)
    for i in range(2):
        a, b = spine[i], spine[i + 1]
        u0, u1 = (0, 0.55, 1)[i], (0, 0.55, 1)[i + 1]
        # Darker close to the trunk, where less moonlight reaches.
        s0, s1 = 0.65 + 0.35 * u0, 0.65 + 0.35 * u1
        shape.quad([a - across * half, b - across * half, b + across * half, a + across * half],
                   [uv(ABOVE, u0, 0), uv(ABOVE, u1, 0), uv(ABOVE, u1, 1), uv(ABOVE, u0, 1)],
                   (s0, s1, s1, s0))
        below, above = Vector((0, 0, -half * 0.95)), Vector((0, 0, half * 0.5))
        shape.quad([a + below, b + below, b + above, a + above],
                   [uv(SIDE, u0, 0), uv(SIDE, u1, 0), uv(SIDE, u1, 1), uv(SIDE, u0, 1)],
                   (s0, s1, s1, s0))


def tree_mesh(name, mat, seed, spread, whorls, gaps, bare, droop):
    """A conifer one metre tall, to be scaled by each copy."""
    random = np.random.default_rng(seed)
    shape = Shape()
    trunk(shape, 0.96, 0.028)
    turn = 0.0
    for whorl in range(whorls):
        up = bare + (whorl + random.random() * 0.6) / whorls * (0.93 - bare)
        reach = spread * (1 - up) ** 0.8 + 0.035
        count = 5 if whorl < whorls * 0.6 else 4
        turn += 2.4
        for k in range(count):
            if random.random() < gaps:
                continue
            bough(shape, random, up + random.normal(0, 0.012), turn + math.tau * k / count + random.normal(0, 0.3),
                  reach * random.uniform(0.6, 1.12), droop * random.uniform(0.6, 1.3))
    # The leading shoot.
    for angle in (0, math.pi / 2):
        x, y = math.cos(angle) * 0.04, math.sin(angle) * 0.04
        area = CARDS[0]
        shape.quad([(-x, -y, 0.87), (x, y, 0.87), (x, y, 1.02), (-x, -y, 1.02)],
                   [uv(area, 0.3, 0.84), uv(area, 0.7, 0.84), uv(area, 0.7, 1), uv(area, 0.3, 1)])
    return shape.mesh(name, mat)


def card_mesh(name, mat, area):
    """A flat tree one metre tall, facing -Y."""
    shape = Shape()
    shape.quad([(-0.25, 0, 0), (0.25, 0, 0), (0.25, 0, 1), (-0.25, 0, 1)],
               [uv(area, 0, 0), uv(area, 1, 0), uv(area, 1, 1), uv(area, 0, 1)])
    return shape.mesh(name, mat)


# -------------------------------------------------------------------- terrain

def surface(name, mat, points, uvs):
    """A grid mesh from (rows, columns, 3) points and (rows, columns, 2) UVs."""
    rows, columns = points.shape[:2]
    index = np.arange(rows * columns).reshape(rows, columns)
    faces = np.stack([index[:-1, :-1], index[:-1, 1:], index[1:, 1:], index[1:, :-1]], -1).reshape(-1, 4)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points.reshape(-1, 3).tolist(), [], faces.tolist())
    layer = mesh.uv_layers.new()
    layer.data.foreach_set("uv", uvs.reshape(-1, 2)[faces.ravel()].astype(np.float32).ravel())
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


class Ridge:
    """A mountain range running along X, with its crest at depth `y`.

    `peaks` are (x, height above the valley floor, half width). The land rises
    from `depth` metres in front of the crest and falls away behind it.
    """

    def __init__(self, y, depth, half_width, base, peaks, rough, seed, haze, snowline, skew=0.35, rock=1.0, ragged=0.0):
        self.y, self.depth, self.half_width = y, depth, half_width
        self.base, self.peaks, self.rough, self.seed = base, peaks, rough, seed
        self.haze, self.snowline, self.skew = haze, snowline, skew
        self.rock, self.ragged = rock, ragged

    def crest(self, x):
        top = np.full(np.shape(x), self.base, np.float64)
        for centre, height, width in self.peaks:
            # Concave sides, so summits come to a point.
            top = np.maximum(top, height * np.clip(1 - np.abs(x - centre) / width, 0, 1) ** 1.3)
        teeth = ridged(x * 0.19 + self.seed * 9.1, self.seed * 4.3) - 0.55
        swell = fbm(x * 0.13, self.seed * 6.1, 4) * self.ragged
        return top + swell + (teeth * 1.7 + fbm(x * 0.6, self.seed * 2.2, 3) * 0.45) * self.rough

    def height(self, x, y):
        """Height of the surface at world (x, y), for numbers or arrays."""
        # 0 at the front foot, 1 at the crest, back to 0 behind.
        d = (y - (self.y - self.depth)) / self.depth
        rise = np.clip(np.where(d <= 1, d, 1 - (d - 1) * 2), 0, 1)
        # Buttresses and gullies that wander down from the crest.
        bend = fbm(x * 0.09 + self.seed, y * 0.09) * 5
        buttress = ridged((x + bend + (y - self.y) * self.skew) * 0.17, y * 0.045 + self.seed * 3.7)
        crags = ridged((x + bend) * 0.55, y * 0.3 + self.seed, 3)
        detail = ((buttress - 0.55) * 5.0 + (crags - 0.55) * 1.6) * self.rough
        fade = np.clip(rise * 2.2, 0, 1) * (1.15 - rise * 0.85)
        return GROUND - 0.4 + self.crest(x) * rise ** 1.25 + detail * fade

    def rows(self, v):
        """World y for v from 0 to 1. Most of it is the front face."""
        d = np.where(v <= 0.86, v / 0.86, 1 + (v - 0.86) / 0.14 * 0.5)
        return self.y - self.depth + d * self.depth

    def paint(self, width, height):
        x = np.linspace(-self.half_width, self.half_width, width)[None, :].repeat(height, 0)
        y = self.rows(np.linspace(0, 1, height))[:, None].repeat(width, 1)
        z = self.height(x, y)
        step = 0.12
        slope_x = (self.height(x + step, y) - self.height(x - step, y)) / (2 * step)
        slope_y = (self.height(x, y + step) - self.height(x, y - step)) / (2 * step)
        length = np.sqrt(slope_x ** 2 + slope_y ** 2 + 1)
        lit = np.clip((-slope_x * MOON[0] - slope_y * MOON[1] + MOON[2]) / length, 0, 1)

        # Ground that another spur hides from the moon.
        shade = np.zeros_like(z)
        flat = math.hypot(MOON[0], MOON[1])
        for distance in (0.4, 0.9, 1.6, 2.6, 4.0, 6.0, 8.5):
            over = self.height(x + MOON[0] / flat * distance, y + MOON[1] / flat * distance) - \
                (z + distance * MOON[2] / flat)
            shade = np.maximum(shade, smoothstep(0.0, 0.5, over))
        lit = lit * (1 - shade * 0.8)

        above = z - GROUND
        patch = fbm(x * 0.7, z * 0.9 + y * 0.2)
        fine = fbm(x * 3.1, z * 3.1 + y)
        # Rock shows where it is too steep to hold snow, in bands and streaks.
        steep = np.sqrt(slope_x ** 2 + slope_y ** 2)
        streak = fbm(x * 2.4 + z * 0.5, z * 0.45)
        strata = fbm(x * 0.25, z * 3.2 + x * 0.35)
        rock = smoothstep(1.2, 1.6, steep + patch * 1.0 + streak * 0.8 + strata * 0.5) * self.rock

        snow = mix(rgb("#4f628f"), rgb("#e6edfc"), lit ** 0.8)
        stone = mix(rgb("#161f38"), rgb("#5a688c"), lit) * (1 + (fine * 0.5)[..., None])
        color = mix(snow, stone, rock)

        # Timber on the lower slopes: stands that thin out as they climb.
        stands = fbm(x * 0.16 + self.seed, y * 0.3)
        line = self.snowline + fbm(x * 0.3, self.seed) * 2.5
        timber = smoothstep(line + 1.2, line - 1.8, above + stands * 3) * smoothstep(-0.25, 0.15, stands)
        speck = smoothstep(0.42, 0.62, noise(x * 4.5, (z * 1.6 + y * 0.6)))
        timber = timber * (0.35 + 0.65 * speck) * (1 - rock * 0.7)
        color = mix(color, mix(rgb("#111d30"), rgb("#33465f"), lit), timber)

        # Haze thickens toward the valley floor, where mist collects.
        haze = self.haze + (1 - self.haze) * 0.45 * smoothstep(3.5, 0.0, above)
        return mix(color, rgb(HAZE), haze).astype(np.float32)

    def build(self, name, columns, rows, texture_width, texture_height):
        u, v = np.meshgrid(np.linspace(0, 1, columns + 1), np.linspace(0, 1, rows + 1))
        x = (u - 0.5) * 2 * self.half_width
        y = self.rows(v)
        mat = material(name, image(name, self.paint(texture_width, texture_height)))
        return surface(name, mat, np.dstack([x, y, self.height(x, y)]), np.dstack([u, v]))


# Heights are chosen for the view from the desk: the monitors hide the land below
# the horizon in the middle, and sky shows above the summits.
FAR = Ridge(y=74, depth=18, half_width=130, base=6.0, rough=1.5, seed=1, haze=0.6, snowline=4.0, peaks=[
    (-88, 11, 24), (-52, 10, 18), (-33, 14, 18), (-12, 9, 16), (8, 11.5, 19),
    (31, 9.5, 15), (52, 14, 21), (80, 11.5, 22), (108, 10, 20)])

# A tall, broken massif right of the middle, with lower shoulders around it.
MAIN = Ridge(y=50, depth=18, half_width=96, base=2.6, rough=1.0, seed=2, haze=0.18, snowline=3.6, peaks=[
    (-70, 7.5, 18), (-42, 9, 17), (-22, 8, 13), (-8, 5, 10), (10, 12.2, 15), (6, 9.5, 8),
    (15, 9.8, 7), (25, 6.8, 11), (40, 9, 16), (62, 8, 18), (84, 7, 16)])

HILLS = Ridge(y=31, depth=11, half_width=72, base=1.9, rough=0.17, seed=3, haze=0.2, snowline=9.0, skew=0.1, rock=0.2, ragged=1.8, peaks=[
    (-42, 6.6, 26), (-15, 5.0, 17), (2, 2.7, 14), (18, 4.6, 16), (42, 6.8, 25)])


def ground_height(x, y):
    # Rolls more the further it is from the cabin.
    return GROUND + fbm(x * 0.09, y * 0.09 + 40) * 1.1 * smoothstep(4, 16, y) - 0.1


def depth_haze(y):
    return smoothstep(8, 75, y) * 0.75


GROUND_HALF_WIDTH, GROUND_NEAR, GROUND_DEPTH = 130, 2.4, 92


def ground(trees):
    """The valley floor, with soft shadows painted beside the trees on it."""
    width, height = 4096, 1024
    u = np.linspace(0, 1, width)[None, :].repeat(height, 0)
    v = np.linspace(0, 1, height)[:, None].repeat(width, 1)
    x, y = (u - 0.5) * 2 * GROUND_HALF_WIDTH, GROUND_NEAR + v ** 1.6 * GROUND_DEPTH
    z = ground_height(x, y)
    slope_x = (ground_height(x + 0.3, y) - ground_height(x - 0.3, y)) / 0.6
    slope_y = (ground_height(x, y + 0.3) - ground_height(x, y - 0.3)) / 0.6
    lit = np.clip((-slope_x * MOON[0] - slope_y * MOON[1] + MOON[2]) / np.sqrt(slope_x ** 2 + slope_y ** 2 + 1), 0, 1)
    color = mix(rgb("#56699a"), rgb("#d2ddf4"), lit)
    # Wind drifts and grain.
    color *= (1 + fbm(x * 0.25 + z, y * 0.8, 4) * 0.12 + fbm(x * 4, y * 4, 2) * 0.05)[..., None]

    shadow = np.zeros_like(x, np.float32)
    away = -MOON[:2] / math.hypot(MOON[0], MOON[1])
    for tx, ty, size in trees:
        if ty > 40:
            continue
        reach = size * 0.9
        cx, cy = tx + away[0] * reach * 0.5, ty + away[1] * reach * 0.5
        columns = [int((edge / (2 * GROUND_HALF_WIDTH) + 0.5) * (width - 1))
                   for edge in (cx - reach, cx + reach)]
        rows = [int(max(0.0, (edge - GROUND_NEAR) / GROUND_DEPTH) ** (1 / 1.6) * (height - 1))
                for edge in (cy - reach, cy + reach)]
        area = (slice(max(0, rows[0]), rows[1] + 2), slice(max(0, columns[0]), columns[1] + 2))
        dx, dy = x[area] - cx, y[area] - cy
        along = dx * away[0] + dy * away[1]
        aside = dx * away[1] - dy * away[0]
        spot = np.exp(-((along / (size * 0.5)) ** 2 + (aside / (size * 0.22)) ** 2) * 2)
        shadow[area] = np.maximum(shadow[area], spot)
    color = mix(color, rgb("#33436a"), shadow * 0.75)
    color = mix(color, rgb(HAZE), depth_haze(y)).astype(np.float32)

    columns, rows = 260, 70
    gu, gv = np.meshgrid(np.linspace(0, 1, columns + 1), np.linspace(0, 1, rows + 1))
    gx, gy = (gu - 0.5) * 2 * GROUND_HALF_WIDTH, GROUND_NEAR + gv ** 1.6 * GROUND_DEPTH
    mat = material("ground", image("ground", color))
    return surface("ground", mat, np.dstack([gx, gy, ground_height(gx, gy)]), np.dstack([gu, gv]))


# --------------------------------------------------------------------- forest

# Where the visitor looks out from, which the flat trees turn to face.
VIEWER = (0.0, 1.0)


def place(name, mesh, position, size, turn, lean, width):
    obj = bpy.data.objects.new(name, mesh)
    tilt = Matrix.Rotation(lean, 4, "Y")
    obj.matrix_world = (Matrix.Translation(position) @ tilt @ Matrix.Rotation(turn, 4, "Z")
                        @ Matrix.Diagonal((size * width, size * width, size, 1)))
    bpy.context.collection.objects.link(obj)
    # The exporter only instances copies that share an empty as their parent.
    group = f"{mesh.name}_copies"
    parent = bpy.data.objects.get(group)
    if parent is None:
        parent = bpy.data.objects.new(group, None)
        bpy.context.collection.objects.link(parent)
    obj.parent = parent
    return obj


def scatter(random, count, x_range, y_range, density):
    """Random spots, kept in proportion to density(x, y), which runs from 0 to 1."""
    spots = []
    while len(spots) < count:
        x = random.uniform(*x_range, 4000)
        y = random.uniform(*y_range, 4000)
        keep = random.random(4000) < density(x, y)
        spots += list(zip(x[keep].tolist(), y[keep].tolist()))
    return spots[:count]


def stands(x, y, seed, lone=0.03):
    """Dense clumps with clearings between them, and a few trees on their own."""
    return np.maximum(smoothstep(-0.05, 0.3, fbm(x * 0.13 + seed * 9, y * 0.2 + seed)), lone)


def forests(mat):
    random = np.random.default_rng(21)
    near_shapes = [
        tree_mesh("fir", mat, 1, spread=0.25, whorls=19, gaps=0.08, bare=0.1, droop=0.5),
        tree_mesh("spruce", mat, 2, spread=0.17, whorls=21, gaps=0.1, bare=0.08, droop=0.7),
        tree_mesh("ragged", mat, 3, spread=0.23, whorls=15, gaps=0.34, bare=0.24, droop=0.4),
        tree_mesh("young", mat, 4, spread=0.32, whorls=13, gaps=0.05, bare=0.04, droop=0.3),
    ]
    cards = [card_mesh(f"card_{name}", mat, area)
             for name, area in zip(("fir", "spruce", "ragged", "snag"), CARDS)]
    snag = near_snag(mat)
    spots = []  # (x, y, size) of everything on the valley floor, for shadows

    def add_near(x, y, size, kind):
        mesh = snag if kind == 4 else near_shapes[kind]
        place(mesh.name, mesh, (x, y, ground_height(x, y) - 0.12), size, random.uniform(0, math.tau),
              random.normal(0, 0.025), random.uniform(0.85, 1.2))
        spots.append((x, y, size))

    def add_card(x, y, z, size):
        kind = int(random.choice(4, p=(0.46, 0.32, 0.18, 0.04)))
        face = -math.atan2(x - VIEWER[0], y - VIEWER[1])
        mirrored = random.choice((-1, 1))
        place(cards[kind].name, cards[kind], (x, y, z - size * 0.06), size, face,
              random.normal(0, 0.02), random.uniform(0.85, 1.25) * mirrored)

    # A few big trees close by, framing the view from both sides.
    for x, y, size, kind in [
            (-6.6, 6.8, 5.3, 0), (-8.4, 9.0, 4.3, 1), (-5.4, 9.6, 2.4, 3), (-11.5, 7.0, 3.8, 2),
            (7.4, 7.6, 4.9, 1), (9.6, 9.4, 5.5, 0), (6.0, 10.4, 2.1, 3), (12.5, 7.5, 3.6, 4),
            (-16, 6.0, 4.0, 0), (17, 6.5, 4.4, 2)]:
        add_near(x, y, size, kind)

    # The clearing and its stands. Trees stay low in the middle of the view.
    def near_density(x, y):
        middle = np.where((np.abs(x) < 7) & (y < 14), 0.05, 1.0)
        return stands(x, y, 1) * middle

    for x, y in scatter(random, 150, (-32, 32), (8, 19), near_density):
        size = 0.7 + random.random() ** 1.8 * (1.3 if abs(x) < 9 else 2.3)
        add_near(x, y, size, 4 if random.random() < 0.04 else int(random.integers(4)))

    def floor(x, y):
        return np.maximum(ground_height(x, y), HILLS.height(x, y))

    def meadows(x, y):
        """Open snow winding across the forest, in long bands."""
        band = fbm(x * 0.05 + 3, y * 0.21 + fbm(x * 0.08, 7) * 2, 3)
        return 1 - smoothstep(0.02, 0.14, band) * 0.97

    # Past the clearing, flat trees are enough: a band of forest, then the hills.
    for x, y in scatter(random, 800, (-60, 60), (18, 23), lambda x, y: stands(x, y, 2, 0.05) * meadows(x, y)):
        size = 0.6 + random.random() ** 1.5 * 1.3
        add_card(x, y, float(floor(x, y)), size)
        spots.append((x, y, size))

    def timber(ridge, seed, line, open_snow):
        def density(x, y):
            above = ridge.height(x, y) - GROUND
            thinning = smoothstep(line + 2.0, line - 1.5, above + fbm(x * 0.3, y * 0.3) * 3)
            clear = 1 - open_snow * (1 - meadows(x, y))
            return np.maximum(stands(x, y, seed, 0.1) * clear, 0.01) * np.maximum(thinning, 0.015)
        return density

    for ridge, count, x_reach, y_range, sizes, line, open_snow in [
            (HILLS, 3200, 66, (21, 32), (0.45, 1.25), 7.5, 0.35),
            (MAIN, 1800, 75, (33, 45), (0.45, 0.95), 3.4, 1.0)]:
        for x, y in scatter(random, count, (-x_reach, x_reach), y_range, timber(ridge, ridge.seed + 3, line, open_snow)):
            z = float(ridge.height(x, y))
            if z > ground_height(x, y) - 0.2:
                add_card(x, y, z, sizes[0] + random.random() ** 1.4 * (sizes[1] - sizes[0]))
    return spots


def near_snag(mat):
    """A dead tree with depth: a bare trunk and two crossed pictures of its limbs."""
    shape = Shape()
    trunk(shape, 0.9, 0.025)
    for angle in (0.3, 0.3 + math.pi / 2):
        x, y = math.cos(angle) * 0.24, math.sin(angle) * 0.24
        area = CARDS[3]
        shape.quad([(-x, -y, 0), (x, y, 0), (x, y, 1), (-x, -y, 1)],
                   [uv(area, 0, 0), uv(area, 1, 0), uv(area, 1, 1), uv(area, 0, 1)])
    return shape.mesh("snag", mat)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    foliage = material("foliage", paint_atlas(), vertex_color=True)

    spots = forests(foliage)
    ground(spots)
    FAR.build("ridge_far", 340, 24, 2048, 256)
    MAIN.build("ridge_main", 420, 56, 4096, 768)
    HILLS.build("ridge_hills", 240, 30, 2048, 384)

    bpy.ops.export_scene.gltf(
        filepath=str(ROOT / "public" / "models" / "terrain.glb"),
        export_format="GLB", export_normals=False,
        export_vertex_color="MATERIAL", export_gpu_instances=True,
        export_image_format="WEBP", export_image_quality=82)

    bpy.context.preferences.filepaths.save_version = 0  # no .blend1 backup
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "blender" / "stage6.blend"),
                                compress=True)


main()
