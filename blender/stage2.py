"""Builds the stage 2 models: mug, keyboard, mouse and PC tower.

Run from the repository root:

    blender --background --factory-startup --python blender/stage2.py

It writes public/models/<name>.glb and blender/stage2.blend, replacing both.
If you edit the .blend by hand, export from Blender and stop rerunning this.

Units are metres and Z is up. A scene position (x, y, z) in Three.js is
(x, -z, y) here, so the visitor looks along +Y.
"""

import json
import math
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parent.parent
# Sizes and places shared with the site, in its coordinates: (x, y, z) there is
# (x, -z, y) here.
LAYOUT = json.loads((ROOT / "src" / "scene" / "layout.json").read_text(encoding="utf-8"))
DESK_TOP = LAYOUT["deskTop"]


def material(name, color, roughness=0.6, emission=0.0):
    """A plain material. `color` is an sRGB hex string, as in the TypeScript."""

    def linear(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    rgba = [linear(int(color[i:i + 2], 16) / 255) for i in (1, 3, 5)] + [1.0]
    mat = bpy.data.materials.new(name)
    shader = mat.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = rgba
    shader.inputs["Roughness"].default_value = roughness
    if emission:
        shader.inputs["Emission Color"].default_value = rgba
        shader.inputs["Emission Strength"].default_value = emission
    return mat


def new_object(name, bm, mat):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    # Smooth the curves, but keep edges sharper than 40 degrees crisp.
    mesh.shade_smooth()
    mesh.set_sharp_from_angle(angle=math.radians(40))
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def box(size, center, mat, bevel=0.0, segments=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((*size, 1.0)))
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=segments,
                        profile=0.5, affect="EDGES")
    bmesh.ops.translate(bm, verts=bm.verts, vec=center)
    return new_object("box", bm, mat)


def cylinder(radius, depth, center, mat, axis="Z", segments=32):
    bm = bmesh.new()
    turn = {"X": Matrix.Rotation(math.pi / 2, 4, "Y"),
            "Y": Matrix.Rotation(math.pi / 2, 4, "X"),
            "Z": Matrix.Identity(4)}[axis]
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segments, radius1=radius,
                          radius2=radius, depth=depth,
                          matrix=Matrix.Translation(center) @ turn)
    return new_object("cylinder", bm, mat)


def loft(rings, mat, closed=False):
    """Joins rings of points (all the same length) into a surface."""
    bm = bmesh.new()
    rows = [[bm.verts.new(p) for p in ring] for ring in rings]
    pairs = list(zip(rows, rows[1:])) + ([(rows[-1], rows[0])] if closed else [])
    for a, b in pairs:
        for i in range(len(a)):
            j = (i + 1) % len(a)
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    return new_object("loft", bm, mat)


def join(name, parts, at):
    """Merges parts into one object and moves it to its place on the desk.

    The move is applied to the vertices, so the object's origin stays at the
    world origin, which is what the site expects.
    """
    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = parts[0]
    obj.name = obj.data.name = name
    obj.data.transform(Matrix.Translation(at))
    return obj


def mug():
    glaze = material("mug_glaze", "#9c3b2e", 0.25)
    cream = material("mug_cream", "#d9c9a8", 0.3)
    coffee = material("coffee", "#2b170c", 0.15)

    def revolve(profile, mat, steps=40):
        angles = [2 * math.pi * i / steps for i in range(steps)]
        return loft([[Vector((r * math.cos(a), r * math.sin(a), z)) for a in angles]
                     for r, z in profile], mat)

    # Half a cross-section, from the middle of the base, up the outside,
    # over the rim and back down the inside.
    body = revolve([(0, 0), (0.036, 0), (0.040, 0.004), (0.040, 0.096),
                    (0.0385, 0.100), (0.0362, 0.100), (0.035, 0.096),
                    (0.0345, 0.014), (0.030, 0.011), (0, 0.011)], glaze)
    band = revolve([(0.0398, 0.070), (0.0405, 0.071), (0.0405, 0.081),
                    (0.0398, 0.082)], cream)
    drink = revolve([(0.0347, 0.084), (0, 0.084)], coffee)

    # The handle is a half ring on the +X side.
    rings = []
    for i in range(17):
        a = -math.pi / 2 + math.pi * i / 16
        out = Vector((math.cos(a), 0, math.sin(a)))
        middle = Vector((0.037, 0, 0.050)) + out * 0.027
        rings.append([middle + out * (0.0055 * math.cos(b))
                      + Vector((0, 0.007 * math.sin(b), 0))
                      for b in (2 * math.pi * k / 12 for k in range(12))])
    handle = loft(rings, glaze)

    return join("mug", [body, band, drink, handle], (-0.6, 1.3, DESK_TOP))


def keyboard():
    case = material("keyboard_case", "#1c1c22", 0.45)
    cap = material("keycap", "#34343f", 0.55)
    accent = material("keycap_accent", "#c8763a", 0.55)

    parts = [box((0.42, 0.15, 0.014), (0, 0, 0.007), case, bevel=0.004)]

    # Key widths in units, back row first. Each row adds up to 15.
    rows = [
        [1] * 13 + [2],
        [1.5] + [1] * 12 + [1.5],
        [1.75] + [1] * 11 + [2.25],
        [2.25] + [1] * 10 + [2.75],
        [1.25] * 3 + [6.25] + [1.25] * 4,
    ]
    unit, gap = 0.027, 0.0034
    for r, widths in enumerate(rows):
        x = -unit * 15 / 2
        y = unit * (2 - r)
        for k, width in enumerate(widths):
            highlight = (r, k) == (0, 0) or (r, k) == (2, len(widths) - 1)
            parts.append(box((width * unit - gap, unit - gap, 0.009),
                             (x + width * unit / 2, y, 0.0175),
                             accent if highlight else cap,
                             bevel=0.0016, segments=1))
            x += width * unit

    return join("keyboard", parts, (-0.04, 1.26, DESK_TOP))


def mouse():
    shell = material("mouse_shell", "#22222a", 0.35)
    trim = material("mouse_trim", "#0c0c0f", 0.6)
    light = material("mouse_light", "#3fd0ff", 0.4, emission=1.5)

    def top(x, y):
        """Height of the shell, highest a little behind the middle."""
        u, v = x / 0.0325, y / 0.055
        dome = max(0.0, 1 - u * u - v * v) ** 0.45
        return 0.004 + dome * (0.030 - 0.009 * v)

    def outline(scale, z):
        angles = [2 * math.pi * i / 40 for i in range(40)]
        points = [(0.0325 * scale * math.cos(a), 0.055 * scale * math.sin(a))
                  for a in angles]
        return [Vector((x, y, z if z is not None else top(x, y))) for x, y in points]

    rings = [outline(0.001, 0), outline(0.93, 0), outline(1.0, 0.004)]
    rings += [outline(s, None) for s in (0.97, 0.9, 0.78, 0.62, 0.44, 0.24, 0.001)]
    body = loft(rings, shell)

    # The split between the two buttons, and the scroll wheel in it.
    ys = [0.004 + 0.048 * i / 10 for i in range(11)]
    seam = loft([[Vector((x, y, top(x, y) + lift))
                  for x, lift in ((-0.001, -0.001), (-0.001, 0.0012),
                                  (0.001, 0.0012), (0.001, -0.001))]
                 for y in ys], trim)
    wheel = cylinder(0.0075, 0.007, (0, 0.028, top(0, 0.028) - 0.003), trim, axis="X")
    badge = cylinder(0.006, 0.002, (0, -0.022, top(0, -0.022) - 0.0004), light)

    return join("mouse", [body, seam, wheel, badge], (0.3, 1.26, DESK_TOP))


def pc_tower():
    case = material("tower_case", "#17171d", 0.4)
    panel = material("tower_panel", "#07070a", 0.15)
    metal = material("tower_metal", "#6c6f78", 0.35)
    glow = material("tower_glow", "#3fd0ff", 0.4, emission=2.0)

    # 0.2 wide, 0.42 deep, 0.44 tall. The front faces -Y, toward the visitor.
    parts = [box((0.2, 0.41, 0.425), (0, 0.005, 0.2275), case, bevel=0.008, segments=3)]
    # Front panel and the glass side facing the middle of the desk.
    parts.append(box((0.188, 0.012, 0.41), (0, -0.202, 0.2275), panel, bevel=0.003))
    parts.append(box((0.004, 0.36, 0.37), (-0.1005, 0.005, 0.2275), panel, bevel=0.0015))
    # Light strip down the front, on the side nearest the monitors.
    parts.append(box((0.012, 0.004, 0.36), (-0.078, -0.208, 0.2275), glow))
    # Intake slats.
    for i in range(14):
        parts.append(box((0.12, 0.004, 0.006), (0.012, -0.209, 0.07 + i * 0.019), case,
                         bevel=0.0012, segments=1))
    parts.append(cylinder(0.011, 0.005, (0.012, -0.209, 0.375), metal, axis="Y"))
    parts.append(cylinder(0.005, 0.007, (0.012, -0.209, 0.375), glow, axis="Y"))
    # Feet.
    for x in (-0.075, 0.075):
        for y in (-0.165, 0.17):
            parts.append(box((0.035, 0.045, 0.018), (x, y, 0.009), metal, bevel=0.003))

    return join("pc_tower", parts, (0.82, 1.5, DESK_TOP))


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    models = [mug(), keyboard(), mouse(), pc_tower()]

    out = ROOT / "public" / "models"
    out.mkdir(parents=True, exist_ok=True)
    for model in models:
        bpy.ops.object.select_all(action="DESELECT")
        model.select_set(True)
        bpy.ops.export_scene.gltf(filepath=str(out / f"{model.name}.glb"),
                                  export_format="GLB", use_selection=True)

    bpy.context.preferences.filepaths.save_version = 0  # no .blend1 backup
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "blender" / "stage2.blend"),
                                compress=True)


# Guarded so that later stages can import the helpers above.
if __name__ == "__main__":
    main()
