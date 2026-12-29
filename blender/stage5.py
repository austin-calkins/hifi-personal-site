"""Builds the stage 5 model: the valley and mountains outside the window.

Run from the repository root:

    blender --background --factory-startup --python blender/stage5.py

It writes public/models/terrain.glb and blender/stage5.blend, replacing both.
Stage 6 replaced this view, so running this puts the low-polygon one back.
If you edit the .blend by hand, export from Blender and stop rerunning this.

Things to look at in the .blend:

- Vertex colors: there are no textures or lamps. The moonlight and the haze of
  distance are painted into each face (see paint()). Set the viewport shading to
  Material Preview, or Solid with Color set to Attribute, to see them.
- Unlit material: the one "painted" material shows those colors exactly, so the
  room's lights do not change the view.
- Ridge layers: each ridge is a separate object. Move one along Y in edit mode
  to see how the layers overlap, keeping the camera near the room.

Units are metres and Z is up. The window wall is at Y 2, the visitor looks
along +Y from about Y -1.2, Z 1.55, and the valley floor is at Z -3.
"""

import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector, noise

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from stage2 import ROOT  # noqa: E402

GROUND = -3.0

# Toward the moon, for painting only: high, to the left and a little behind.
MOON = Vector((-0.75, -0.25, 0.6)).normalized()
# The sky's color at the horizon. Matches HORIZON in src/scene/outdoors.ts.
HAZE = "#5b6f99"


def rgb(hex_color):
    return Vector([int(hex_color[i:i + 2], 16) / 255 for i in (1, 3, 5)])


def fractal(x, y, seed):
    return noise.fractal((x, y, seed * 7.31), 0.8, 2.0, 5)


def smoothstep(low, high, value):
    t = min(1.0, max(0.0, (value - low) / (high - low)))
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------ materials

def painted():
    """Unlit vertex colors. The exporter writes this as KHR_materials_unlit."""
    mat = bpy.data.materials.new("painted")
    mat.use_backface_culling = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    color = nodes.new("ShaderNodeVertexColor")
    color.layer_name = "Color"
    emission = nodes.new("ShaderNodeEmission")
    path = nodes.new("ShaderNodeLightPath")
    transparent = nodes.new("ShaderNodeBsdfTransparent")
    mix = nodes.new("ShaderNodeMixShader")
    output = nodes.new("ShaderNodeOutputMaterial")
    links.new(color.outputs["Color"], emission.inputs["Color"])
    links.new(path.outputs["Is Camera Ray"], mix.inputs["Fac"])
    links.new(transparent.outputs[0], mix.inputs[1])
    links.new(emission.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], output.inputs["Surface"])
    return mat


def paint(name, bm, mat, color_of, haze):
    """Turns a bmesh into an object, with one color per face.

    `color_of(face)` gives the sRGB color in full view; `haze` is how far it then
    fades toward the sky, either a number or a function of the face.
    """
    bm.normal_update()
    layer = bm.loops.layers.color.new("Color")
    sky = rgb(HAZE)
    for face in bm.faces:
        amount = haze(face) if callable(haze) else haze
        color = color_of(face).lerp(sky, amount)
        for loop in face.loops:
            loop[layer] = (*color, 1.0)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def moonlit(face, shadow, light):
    return rgb(shadow).lerp(rgb(light), max(0.0, face.normal.dot(MOON)) ** 0.8)


def grid(columns, rows, point):
    """A mesh of triangles through point(u, v), with u and v from 0 to 1."""
    bm = bmesh.new()
    verts = [[bm.verts.new(point(i / columns, j / rows)) for i in range(columns + 1)]
             for j in range(rows + 1)]
    for j in range(rows):
        for i in range(columns):
            a, b = verts[j][i], verts[j][i + 1]
            c, d = verts[j + 1][i + 1], verts[j + 1][i]
            # Alternating diagonals, so the facets do not line up in stripes.
            if (i + j) % 2:
                bm.faces.new((a, b, c))
                bm.faces.new((a, c, d))
            else:
                bm.faces.new((a, b, d))
                bm.faces.new((b, c, d))
    return bm


# --------------------------------------------------------------------- ridges

class Ridge:
    """A mountain range running along X, with its crest at depth `y`.

    `peaks` are (x, height above the valley floor, half width). The land rises
    from `depth` metres in front of the crest and falls away behind it.
    """

    def __init__(self, y, depth, half_width, base, peaks, rough, seed):
        self.y, self.depth, self.half_width = y, depth, half_width
        self.base, self.peaks, self.rough, self.seed = base, peaks, rough, seed

    def crest(self, x):
        top = self.base
        for centre, height, width in self.peaks:
            # Slightly concave sides, so summits come to a point.
            top = max(top, height * max(0.0, 1 - abs(x - centre) / width) ** 1.25)
        return top + fractal(x * 0.16, 0, self.seed) * self.rough

    def height(self, x, y):
        """Height of the surface at world (x, y)."""
        # 0 at the front foot, 1 at the crest, back to 0 behind.
        d = (y - (self.y - self.depth)) / self.depth
        rise = max(0.0, d if d <= 1 else 1 - (d - 1) * 2)
        # Spurs and gullies running down from the crest.
        spur = 1 - abs(noise.noise((x * 0.22 + y * 0.05, y * 0.05, self.seed * 3.7)))
        crag = fractal(x * 0.2, y * 0.2, self.seed + 1)
        shape = rise ** 1.15
        detail = ((spur - 0.75) * 2.2 + crag * 0.7) * self.rough * min(1.0, rise * 2.5) * (1.15 - rise * 0.6)
        return GROUND - 0.4 + self.crest(x) * shape + detail

    def build(self, name, mat, columns, rows, color_of, haze):
        def point(u, v):
            x = (u - 0.5) * 2 * self.half_width
            # Most rows go up the front face; the back is only there for the crest.
            d = v / 0.82 if v <= 0.82 else 1 + (v - 0.82) / 0.18 * 0.5
            y = self.y - self.depth + d * self.depth
            jitter = noise.noise_vector((x * 1.7, y * 1.7, self.seed)) * (self.half_width / columns * 0.5)
            x, y = x + jitter.x, y + jitter.y
            return (x, y, self.height(x, y))

        return paint(name, grid(columns, rows, point), mat, color_of, haze)


# Heights are chosen for the view from the desk: the monitors hide the land below
# the horizon in the middle, and sky shows above the summits.
FAR = Ridge(y=72, depth=16, half_width=125, base=6.0, rough=1.2, seed=1, peaks=[
    (-88, 11, 24), (-52, 9.5, 18), (-33, 13, 17), (-12, 8.5, 16), (8, 11.5, 19),
    (31, 9, 15), (52, 13, 20), (80, 11, 22), (108, 10, 20)])

MAIN = Ridge(y=48, depth=17, half_width=92, base=2.8, rough=0.85, seed=2, peaks=[
    (-70, 7, 18), (-42, 8.5, 17), (-20, 7.5, 12), (-7, 5, 10), (10, 10.2, 15),
    (23, 6.5, 10), (38, 8.5, 16), (62, 7.5, 18), (84, 7, 16)])

HILLS = Ridge(y=29, depth=10, half_width=66, base=2.3, rough=0.5, seed=3, peaks=[
    (-40, 6.2, 24), (-14, 5.4, 16), (2, 3.3, 14), (17, 4.9, 15), (41, 6.4, 24)])


def snow_and_rock(face):
    center = face.calc_center_median()
    height = center.z - GROUND
    patch = fractal(center.x * 0.35, center.z * 0.5 + center.y * 0.1, 11)
    # Snow lies on gentle ground high up; steep faces and low slopes show rock.
    if face.normal.z + patch * 0.3 > 0.5 and height + patch * 2.5 > 2.6:
        return moonlit(face, "#6f83b0", "#e4ecfb")
    return moonlit(face, "#1c2641", "#59688c")


def forest_slope(face):
    center = face.calc_center_median()
    patch = fractal(center.x * 0.22, center.y * 0.22, 5)
    if patch > 0.12:
        return moonlit(face, "#0d1728", "#1f3044")
    return moonlit(face, "#2c3d64", "#8397c2")


def snowfield(face):
    return moonlit(face, "#56699a", "#c9d6f0")


# ---------------------------------------------------------------- foreground

def ground_height(x, y):
    # Rolls more the further it is from the cabin.
    return GROUND + fractal(x * 0.09, y * 0.09, 9) * 0.9 * smoothstep(4, 16, y) - 0.1


def depth_haze(face):
    return smoothstep(8, 75, face.calc_center_median().y) * 0.75


def ground(mat):
    def point(u, v):
        x, y = (u - 0.5) * 260, 2.4 + v ** 1.6 * 92
        return (x, y, ground_height(x, y))

    return paint("ground", grid(130, 40, point), mat, snowfield, depth_haze)


def pine(bm, position, height, turn, tiers, sides):
    """Stacked cones. Returns the faces added, all on the moonlit side or not."""
    x, y, z = position
    radius = height * 0.24
    for tier in range(tiers):
        low = z + height * (0.12 + 0.88 * tier / tiers * 0.82)
        high = low + height * (0.88 / tiers) * 1.75
        r = radius * (1 - tier / tiers * 0.68)
        apex = bm.verts.new((x, y, min(high, z + height)))
        ring = []
        for k in range(sides):
            a = turn + math.tau * k / sides + tier * 0.9
            # Uneven boughs.
            reach = r * (1 + 0.22 * noise.noise((x * 3.1 + k, y * 3.1, tier * 1.7)))
            ring.append(bm.verts.new((x + reach * math.cos(a), y + reach * math.sin(a), low)))
        for k in range(sides):
            bm.faces.new((ring[k], ring[(k + 1) % sides], apex))


def needles(face):
    color = moonlit(face, "#0b1726", "#2b4a4c")
    # Snow caught on some of the boughs that face the moon.
    center = face.calc_center_median()
    if face.normal.dot(MOON) > 0.35 and noise.noise(center * 5.0) > -0.05:
        return moonlit(face, "#55699a", "#d3def5")
    return color


def forest(name, mat, count, x_range, y_range, height_of, sizes, tiers, sides, haze, seed):
    """Scatters pines in clumps over whatever height_of(x, y) describes."""
    noise.seed_set(seed)
    bm = bmesh.new()
    placed = 0
    attempt = 0
    while placed < count:
        attempt += 1
        a, b, c, d = (noise.random() for _ in range(4))
        x = x_range[0] + a * (x_range[1] - x_range[0])
        y = y_range[0] + b * (y_range[1] - y_range[0])
        if fractal(x * 0.11, y * 0.11, seed) < -0.05 and attempt < count * 20:
            continue
        size = sizes[0] + c * c * (sizes[1] - sizes[0])
        pine(bm, (x, y, height_of(x, y) - 0.1), size, d * math.tau, tiers, sides)
        placed += 1
    return paint(name, bm, mat, needles, haze)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    noise.seed_set(5)
    mat = painted()

    parts = [
        FAR.build("ridge_far", mat, 190, 12, snow_and_rock, 0.68),
        MAIN.build("ridge_main", mat, 180, 20, snow_and_rock, 0.24),
        HILLS.build("ridge_hills", mat, 120, 12, forest_slope, 0.2),
        ground(mat),
        # The trees nearest the window are kept low and to the sides of the view.
        forest("pines_near", mat, 130, (-30, 30), (8, 19),
               ground_height, (0.8, 2.3), 4, 8, depth_haze, 21),
        forest("pines_mid", mat, 420, (-55, 55), (17, 27),
               lambda x, y: max(ground_height(x, y), HILLS.height(x, y)),
               (0.7, 1.8), 3, 6, depth_haze, 22),
        forest("pines_hills", mat, 650, (-62, 62), (21, 29),
               lambda x, y: max(ground_height(x, y), HILLS.height(x, y)),
               (0.6, 1.4), 2, 5, 0.2, 23),
    ]
    # The room's lamps must not try to cast shadows from the scenery.
    for obj in parts:
        obj["noShadow"] = True

    bpy.ops.object.select_all(action="DESELECT")
    for obj in parts:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(ROOT / "public" / "models" / "terrain.glb"),
        export_format="GLB", use_selection=True, export_extras=True,
        export_normals=False, export_texcoords=False,
        export_vertex_color="MATERIAL")

    bpy.context.preferences.filepaths.save_version = 0  # no .blend1 backup
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "blender" / "stage5.blend"),
                                compress=True)


main()
