"""Builds the stage 4 model: the cabin around the desk.

Run from the repository root:

    blender --background --factory-startup --python blender/stage4.py

It writes public/models/cabin.glb and blender/stage4.blend, replacing both.
If you edit the .blend by hand, export from Blender and stop rerunning this.

Things to look at in the .blend:

- Linked duplicates: the logs and floor planks share a few meshes. Edit one in
  edit mode and every copy of it changes (Alt+D makes another).
- Procedural materials: the "bake_sources" collection holds the node setups for
  the wood and stone. It is hidden; turn it on and open the Shader Editor.
- Texture baking: glTF cannot export those nodes, so this script bakes each one
  to an image (see bake()) and the model uses the images.

Units are metres and Z is up. The window wall is at Y 2 and the floor at Z 0.
"""

import math
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from stage2 import LAYOUT, ROOT, box, cylinder, join, loft, material, new_object  # noqa: E402

ROOM_W, ROOM_D, ROOM_H = 5.0, 5.0, 2.9
WALL_Y = -LAYOUT["wallZ"]
WINDOW_W, SILL, TOP = (LAYOUT["window"][k] for k in ("width", "sill", "top"))
LOG_R = 0.11
ROW = LOG_R * 1.9

# The fireplace stands in the right-hand corner of the window wall, and the
# lantern hangs where the site's lamp light is. See blender/bake.py for both lights.
FIRE_X, FIRE_FRONT = 1.85, 1.5
LANTERN = Vector((-1.4, 0.9, 2.02))

random = np.random.default_rng(4)


# ---------------------------------------------------------------- materials

def linear(hex_color):
    def channel(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return [channel(int(hex_color[i:i + 2], 16) / 255) for i in (1, 3, 5)] + [1.0]


def procedural(name, scale, stops, detail_scale=60.0, detail=0.25):
    """Noise, stretched by `scale`, coloured by a ramp, with finer speckle.

    The colour goes into an Emission shader so that baking it records the
    colour alone, with no lighting.
    """
    mat = bpy.data.materials.new(name)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()

    coords = nodes.new("ShaderNodeTexCoord")

    def noise(mapping_scale, size):
        mapping = nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = mapping_scale
        node = nodes.new("ShaderNodeTexNoise")
        node.inputs["Scale"].default_value = size
        node.inputs["Detail"].default_value = 6.0
        node.inputs["Roughness"].default_value = 0.65
        links.new(coords.outputs["Object"], mapping.inputs["Vector"])
        links.new(mapping.outputs["Vector"], node.inputs["Vector"])
        return node.outputs["Fac"]

    mix = nodes.new("ShaderNodeMix")
    mix.data_type = "FLOAT"
    mix.inputs["Factor"].default_value = detail
    links.new(noise(scale, 1.0), mix.inputs["A"])
    links.new(noise((1, 1, 1), detail_scale), mix.inputs["B"])

    ramp = nodes.new("ShaderNodeValToRGB")
    elements = ramp.color_ramp.elements
    while len(elements) < len(stops):
        elements.new(0.5)
    for element, (position, color) in zip(elements, stops):
        element.position = position
        element.color = linear(color)
    links.new(mix.outputs["Result"], ramp.inputs["Fac"])

    emission = nodes.new("ShaderNodeEmission")
    output = nodes.new("ShaderNodeOutputMaterial")
    links.new(ramp.outputs["Color"], emission.inputs["Color"])
    links.new(emission.outputs["Emission"], output.inputs["Surface"])
    mat.use_fake_user = True
    return mat


def bake(obj, name, width, height):
    """Bakes the object's procedural material into a new image, using its UVs."""
    image = bpy.data.images.new(name, width, height)
    mat = obj.data.materials[0]
    target = mat.node_tree.nodes.new("ShaderNodeTexImage")
    target.image = image
    mat.node_tree.nodes.active = target
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.bake(type="EMIT", margin=4)
    mat.node_tree.nodes.remove(target)
    image.pack()
    return image


def textured(name, image, roughness=0.8):
    mat = bpy.data.materials.new(name)
    shader = mat.node_tree.nodes["Principled BSDF"]
    texture = mat.node_tree.nodes.new("ShaderNodeTexImage")
    texture.image = image
    mat.node_tree.links.new(texture.outputs["Color"], shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = roughness
    return mat


# ------------------------------------------------------------------- meshes

def mesh_object(name, verts, faces, uvs, mats, indices=None, smooth=True):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    layer = mesh.uv_layers.new(name="UVMap").data
    flat = [uv for face in uvs for uv in face]
    for loop, uv in zip(layer, flat):
        loop.uv = uv
    for mat in mats:
        mesh.materials.append(mat)
    if indices:
        mesh.polygons.foreach_set("material_index", indices)
    if smooth:
        mesh.shade_smooth()
        mesh.set_sharp_from_angle(angle=math.radians(50))
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def log_mesh(name, length, bark, end, sides=20):
    """A slightly uneven log along X, UV unwrapped with U along its length."""
    cuts = max(2, int(length / 0.16))
    phase = random.random(4) * math.tau
    verts, faces, uvs, indices = [], [], [], []
    for i in range(cuts + 1):
        t = i / cuts
        x = (t - 0.5) * length
        for j in range(sides):
            a = math.tau * j / sides
            r = LOG_R * (1 + 0.035 * math.sin(x * 5 + phase[0] + a)
                         + 0.025 * math.sin(x * 13 + phase[1] - 2 * a))
            verts.append((x, r * math.cos(a), r * math.sin(a)))
    for i in range(cuts):
        for j in range(sides):
            a, b = i * sides + j, i * sides + (j + 1) % sides
            faces.append((a, b, b + sides, a + sides))
            u0, u1 = i / cuts, (i + 1) / cuts
            v0, v1 = j / sides, (j + 1) / sides
            uvs.append(((u0, v0), (u0, v1), (u1, v1), (u1, v0)))
            indices.append(0)
    for start, flip in ((0, False), (cuts * sides, True)):
        ring = list(range(start, start + sides))
        if not flip:
            ring.reverse()
        faces.append(tuple(ring))
        uvs.append(tuple((0.5 + verts[v][1] / LOG_R * 0.45,
                          0.5 + verts[v][2] / LOG_R * 0.45) for v in ring))
        indices.append(1)
    return mesh_object(name, verts, faces, uvs, [bark, end], indices)


def project_uvs(obj, grain, cover):
    """Box-projects UVs with U along the `grain` axis.

    `cover` is the size in metres that the texture spans, along and across. The
    part used is picked at random so that neighbours do not match.
    """
    mesh = obj.data
    coords = np.array([v.co for v in mesh.vertices])
    low, size = coords.min(axis=0), np.ptp(coords, axis=0)
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uvs = mesh.uv_layers[0].data
    shift = random.random(2)
    for face in mesh.polygons:
        facing = max(range(3), key=lambda i: abs(face.normal[i]))
        u = grain if facing != grain else (grain + 1) % 3
        v = next(i for i in range(3) if i not in (facing, u))
        for loop in face.loop_indices:
            co = mesh.vertices[mesh.loops[loop].vertex_index].co
            uvs[loop].uv = tuple(
                (co[axis] - low[axis]) / cover[k]
                + shift[k] * max(0.0, 1 - size[axis] / cover[k])
                for k, axis in enumerate((u, v)))


WOOD_COVER = (2.6, 0.8)


def timber(name, size, center, grain, mat, bevel=0.006):
    obj = box(size, (0, 0, 0), mat, bevel=bevel, segments=1)
    project_uvs(obj, grain, WOOD_COVER)
    obj.data.transform(Matrix.Translation(center))
    obj.name = obj.data.name = name
    return obj


def instance(source, name, location, rotation=(0, 0, 0), scale=(1, 1, 1)):
    """A linked duplicate: a new object that shares the source's mesh."""
    obj = bpy.data.objects.new(name, source.data)
    obj.location, obj.rotation_euler, obj.scale = location, rotation, scale
    bpy.context.collection.objects.link(obj)
    return obj


def tube(points, radii, mat, sides=8):
    """A tapering tube through `points`."""
    points = [Vector(p) for p in points]
    rings = []
    for i, p in enumerate(points):
        ahead = points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]
        turn = ahead.normalized().to_track_quat("Z", "Y")
        rings.append([p + turn @ Vector((math.cos(a) * radii[i], math.sin(a) * radii[i], 0))
                      for a in (math.tau * k / sides for k in range(sides))])
    return loft(rings, mat)


def revolve(profile, mat, steps=28):
    angles = [math.tau * i / steps for i in range(steps)]
    return loft([[Vector((r * math.cos(a), r * math.sin(a), z)) for a in angles]
                 for r, z in profile], mat)


# -------------------------------------------------------------------- parts

def flame_material(name, color, strength):
    """Glows without also being lit by the light source beside it."""
    mat = material(name, color, 1.0, emission=strength)
    shader = mat.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (0, 0, 0, 1)
    shader.inputs["Specular IOR Level"].default_value = 0.0
    return mat


def make_textures():
    """Builds the procedural materials and bakes them."""
    collection = bpy.data.collections.new("bake_sources")
    bpy.context.scene.collection.children.link(collection)
    bpy.context.view_layer.active_layer_collection = (
        bpy.context.view_layer.layer_collection.children["bake_sources"])

    def swatch(name, size, source, pixels):
        w, h = size
        verts = [(0, 0, 0), (w, 0, 0), (w, h, 0), (0, h, 0)]
        obj = mesh_object(f"swatch_{name}", verts, [(0, 1, 2, 3)],
                          [((0, 0), (1, 0), (1, 1), (0, 1))], [source], smooth=False)
        return bake(obj, name, *pixels)

    images = {}
    floor = procedural("floor_wood_procedural", (1.4, 28, 28), [
        (0.34, "#3f2816"), (0.48, "#7a5030"), (0.66, "#9a6b42")])
    images["floor"] = swatch("floor", WOOD_COVER, floor, (2048, 512))
    trim = procedural("trim_wood_procedural", (1.6, 30, 30), [
        (0.34, "#24160c"), (0.5, "#45291a"), (0.68, "#5e3b25")])
    images["trim"] = swatch("trim", WOOD_COVER, trim, (1024, 256))
    stone = procedural("stone_procedural", (7, 7, 7), [
        (0.36, "#3e3c3a"), (0.47, "#6d675f"), (0.56, "#85776a"), (0.66, "#a19a8e")],
        detail_scale=45, detail=0.4)
    images["stone"] = swatch("stone", (1.0, 1.0), stone, (1024, 1024))

    end = procedural("log_end_procedural", (9, 9, 9), [
        (0.36, "#6b4425"), (0.5, "#a97c4d"), (0.66, "#c49a68")])
    images["end"] = swatch("log_end", (0.25, 0.25), end, (128, 128))
    end_mat = textured("log_end", images["end"])

    # Logs are baked on their own mesh, so the grain wraps without a seam.
    logs = {"long": [], "short": []}
    for kind, length, count, width in (("long", ROOM_W + 0.2, 3, 2048),
                                       ("short", (ROOM_W - WINDOW_W) / 2 + 0.1, 2, 512)):
        for n in range(count):
            bark = procedural(f"log_{kind}_{n}_procedural", (1.3, 17, 17), [
                (0.33, "#3c2513"), (0.45, "#6f4828"), (0.57, "#8a5d35"), (0.7, "#a57a4b")])
            # A different slice of the noise for each variant.
            for node in bark.node_tree.nodes:
                if node.type == "MAPPING":
                    node.inputs["Location"].default_value = (n * 7.3, n * 3.1, len(kind))
            log = log_mesh(f"log_{kind}_{n + 1}", length, bark, end_mat)
            image = bpy.data.images.new("unused", 8, 8)
            # The end cap shares the bake, so give it somewhere harmless to go.
            spare = end_mat.node_tree.nodes.new("ShaderNodeTexImage")
            spare.image = image
            end_mat.node_tree.nodes.active = spare
            baked = bake(log, f"log_{kind}_{n + 1}", width, 256)
            end_mat.node_tree.nodes.remove(spare)
            bpy.data.images.remove(image)
            log.data.materials[0] = textured(f"log_{kind}_{n + 1}", baked)
            logs[kind].append(log)

    bpy.context.view_layer.active_layer_collection = (
        bpy.context.view_layer.layer_collection)
    mats = {"floor": textured("floor_wood", images["floor"], 0.65),
            "trim": textured("trim_wood", images["trim"], 0.7),
            "stone": textured("fire_stone", images["stone"], 0.92)}
    return mats, logs


def walls(mats, logs):
    parts = []
    chink = material("chinking", "#a3967f", 0.95)
    spin = lambda: math.pi * int(random.integers(2))  # noqa: E731

    def log(kind, name, location, along_y=False, roll=0.0):
        source = logs[kind][int(random.integers(len(logs[kind])))]
        turn = (roll, 0, spin() + (math.pi / 2 if along_y else 0))
        parts.append(instance(source, name, location, turn))

    def strip(length, center, along_y=False):
        size = (0.02, length, 0.045) if along_y else (length, 0.02, 0.045)
        parts.append(box(size, center, chink))

    side = (ROOM_W - WINDOW_W) / 2
    for row in range(math.ceil(ROOM_H / ROW)):
        z = LOG_R + row * ROW
        if SILL < z and z - LOG_R < TOP:
            for s in (-1, 1):
                x = s * (WINDOW_W + side + 0.1) / 2
                log("short", f"window_log_{row}_{s}", (x, WALL_Y, z), roll=random.random() * 6)
        else:
            log("long", f"window_log_{row}", (0, WALL_Y, z), roll=random.random() * 6)

        seam = z + ROW / 2
        if seam < ROOM_H:
            if SILL < seam < TOP:
                for s in (-1, 1):
                    strip(side, (s * (WINDOW_W + side) / 2, WALL_Y - 0.05, seam))
            else:
                strip(ROOM_W, (0, WALL_Y - 0.05, seam))

    # Fill the gap under the bottom logs, reaching below the floor so that no
    # slit is left where they meet.
    parts.append(box((ROOM_W, 0.02, 0.09), (0, WALL_Y, 0.015), chink))
    for s in (-1, 1):
        parts.append(box((0.02, ROOM_D, 0.09), (s * ROOM_W / 2, WALL_Y - ROOM_D / 2, 0.015), chink))

    # The side walls sit half a row off, so their ends notch between the others.
    for row in range(math.ceil(ROOM_H / ROW)):
        z = LOG_R + row * ROW - ROW / 2
        for s in (-1, 1):
            middle = WALL_Y + 0.1 - (ROOM_W + 0.2) / 2
            log("long", f"side_log_{row}_{s}", (s * ROOM_W / 2, middle, z),
                along_y=True, roll=random.random() * 6)
            seam = z + ROW / 2
            if seam < ROOM_H:
                strip(ROOM_D, (s * (ROOM_W / 2 - 0.05), WALL_Y - ROOM_D / 2, seam), along_y=True)

    # Ceiling boards, and log beams under them. One beam carries the lantern.
    for i in range(20):
        y = WALL_Y - (i + 0.5) * ROOM_D / 20
        parts.append(timber(f"ceiling_board_{i}", (ROOM_W, ROOM_D / 20 - 0.006, 0.04),
                            (0, y, ROOM_H + 0.02), 0, mats["trim"], 0.004))
    for i, y in enumerate((LANTERN.y, -0.45, -1.8)):
        log("long", f"beam_{i + 1}", (0, y, ROOM_H - 0.09), roll=random.random() * 6)
    return parts


def floor(mats):
    """Planks running toward the window, as copies of four boards."""
    count, length = 25, 2.6
    width = ROOM_W / count
    boards = [timber(f"floor_board_{n + 1}", (width - 0.005, length, 0.05), (0, 0, 0),
                     1, mats["floor"], 0.004) for n in range(4)]
    parts = []
    used = set()
    for i in range(count):
        x = -ROOM_W / 2 + width * (i + 0.5)
        joint = WALL_Y - 2.0 - random.random() * 1.6
        for k, y in enumerate((joint + length * s for s in (1.5, 0.5, -0.5))):
            n = int(random.integers(4))
            start = y - length / 2
            if start >= WALL_Y:
                continue
            if y + length / 2 > WALL_Y:
                # Cut off at the window wall, so it does not stick out into the snow.
                # The random state is restored to leave the rest of the room as it was.
                state = random.bit_generator.state
                cut = timber(f"floor_{i}_{k}", (width - 0.005, WALL_Y - start, 0.05),
                             (0, 0, 0), 1, mats["floor"], 0.004)
                random.bit_generator.state = state
                cut.location = (x, (start + WALL_Y) / 2, -0.025)
                parts.append(cut)
            elif n not in used:
                # The first use of each board is the board itself.
                used.add(n)
                boards[n].location = (x, y, -0.025)
                parts.append(boards[n])
            else:
                parts.append(instance(boards[n], f"floor_{i}_{k}", (x, y, -0.025),
                                      (0, 0, math.pi * int(random.integers(2)))))
    # Dark backing so the gaps between planks and ceiling boards do not show the sky.
    gap = material("floor_gap", "#140c07", 1.0)
    for z in (-0.06, ROOM_H + 0.05):
        parts.append(box((ROOM_W + 0.3, ROOM_D + 0.3, 0.02), (0, WALL_Y - ROOM_D / 2, z), gap))
    return parts


def window_frame(mats):
    wood = mats["trim"]
    height, middle = TOP - SILL, (TOP + SILL) / 2
    parts = [
        timber("window_sill", (WINDOW_W + 0.24, 0.34, 0.12), (0, WALL_Y - 0.02, SILL), 0, wood, 0.012),
        timber("window_header", (WINDOW_W + 0.24, 0.28, 0.14), (0, WALL_Y, TOP + 0.005), 0, wood, 0.012),
    ]
    for i, s in enumerate((-1, 1)):
        parts.append(timber(f"window_jamb_{i + 1}", (0.11, 0.27, height),
                            (s * (WINDOW_W / 2 + 0.01), WALL_Y, middle), 2, wood, 0.01))
        parts.append(timber(f"window_mullion_{i + 1}", (0.055, 0.09, height),
                            (s * WINDOW_W / 6, WALL_Y, middle), 2, wood))
    parts.append(timber("window_rail", (WINDOW_W, 0.07, 0.04),
                        (0, WALL_Y + 0.005, TOP - 0.36), 0, wood))
    return parts


def stone(mats, size, center, name="stone"):
    """A rough block: a bevelled box with its corners pushed about."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((*size, 1.0)))
    for vert in bm.verts:
        vert.co += Vector(random.uniform(-0.012, 0.012, 3))
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(size) * 0.2, segments=2,
                    profile=0.5, affect="EDGES")
    obj = new_object(name, bm, mats["stone"])
    project_uvs(obj, 0, (1.0, 1.0))
    obj.data.transform(Matrix.Translation(center))
    return obj


def stone_wall(mats, x0, x1, z0, z1, front, depth, course=0.15):
    """Courses of stones of random width filling a rectangle."""
    parts = []
    rows = max(1, round((z1 - z0) / course))
    height = (z1 - z0) / rows
    for r in range(rows):
        x = x0
        while x < x1 - 0.01:
            width = random.uniform(0.14, 0.3)
            if x1 - x - width < 0.12:
                width = x1 - x
            out = random.uniform(-0.015, 0.015)
            parts.append(stone(mats, (width - 0.014, depth, height - 0.014),
                               (x + width / 2, front + depth / 2 + out, z0 + height * (r + 0.5))))
            x += width
    return parts


def fireplace(mats):
    mortar = material("fire_mortar", "#4b453d", 1.0)
    soot = material("fire_soot", "#0e0b0a", 1.0)
    char = material("fire_log", "#2a170d", 0.9)
    body_w, opening_w, opening_top = 0.94, 0.5, 0.56
    left, right = FIRE_X - body_w / 2, FIRE_X + body_w / 2
    back = WALL_Y - 0.07
    parts = []

    # Piers either side of the opening, then courses across the top of it.
    for x0, x1 in ((left, FIRE_X - opening_w / 2), (FIRE_X + opening_w / 2, right)):
        parts += stone_wall(mats, x0, x1, 0.08, opening_top, FIRE_FRONT, 0.16)
        parts.append(box((x1 - x0 - 0.03, back - FIRE_FRONT - 0.04, opening_top),
                         ((x0 + x1) / 2, (FIRE_FRONT + back) / 2 + 0.02, opening_top / 2), mortar))
    parts.append(stone(mats, (opening_w + 0.14, 0.18, 0.15),
                       (FIRE_X, FIRE_FRONT + 0.08, opening_top + 0.07), "lintel"))
    for x0, x1 in ((left, FIRE_X - opening_w / 2 - 0.08), (FIRE_X + opening_w / 2 + 0.08, right)):
        parts += stone_wall(mats, x0, x1, opening_top, opening_top + 0.15, FIRE_FRONT, 0.16)
    parts += stone_wall(mats, left, right, opening_top + 0.15, 1.04, FIRE_FRONT, 0.16)
    parts.append(box((body_w - 0.04, back - FIRE_FRONT - 0.04, 1.04 - opening_top),
                     (FIRE_X, (FIRE_FRONT + back) / 2 + 0.02, (1.04 + opening_top) / 2), mortar))

    parts.append(box((opening_w + 0.02, 0.03, opening_top), (FIRE_X, FIRE_FRONT + 0.33, opening_top / 2), soot))
    for s in (-1, 1):
        parts.append(box((0.02, 0.34, opening_top), (FIRE_X + s * opening_w / 2, FIRE_FRONT + 0.17,
                                                     opening_top / 2), soot))
    parts.append(box((opening_w, 0.34, 0.02), (FIRE_X, FIRE_FRONT + 0.17, 0.07), soot))

    # Raised hearth of flagstones.
    x = left - 0.04
    for width in (0.33, 0.38, 0.31):
        parts.append(stone(mats, (width - 0.012, 0.34, 0.08),
                           (x + width / 2, FIRE_FRONT - 0.13, 0.04), "hearth"))
        x += width

    parts.append(timber("mantel", (body_w + 0.14, 0.27, 0.09),
                        (FIRE_X, FIRE_FRONT + 0.07, 1.09), 0, mats["trim"], 0.012))
    chimney = 0.72
    parts += stone_wall(mats, FIRE_X - chimney / 2, FIRE_X + chimney / 2, 1.135, ROOM_H,
                        FIRE_FRONT + 0.09, 0.16, course=0.17)
    parts.append(box((chimney - 0.04, back - FIRE_FRONT - 0.13, ROOM_H - 1.135),
                     (FIRE_X, (FIRE_FRONT + back) / 2 + 0.065, (ROOM_H + 1.135) / 2), mortar))

    # Stone on the side that faces the room: built facing -Y, then turned to face -X.
    for x, front, z0, z1, course in ((left, FIRE_FRONT + 0.16, 0.08, 1.04, 0.15),
                                     (FIRE_X - chimney / 2, FIRE_FRONT + 0.25, 1.135, ROOM_H, 0.17)):
        for obj in stone_wall(mats, 0, back - front, z0, z1, 0, 0.09, course):
            obj.data.transform(Matrix.Translation((x - 0.02, back, 0))
                               @ Matrix.Rotation(-math.pi / 2, 4, "Z"))
            parts.append(obj)

    # One object for all the stonework, so the browser draws it in one go.
    masonry = [p for p in parts if p.name != "mantel"]
    mantel = [p for p in parts if p.name == "mantel"]
    parts = [join("fireplace", masonry, (0, 0, 0))] + mantel

    wood = [cylinder(0.032, 0.34, (0, 0, 0), char, axis="X", segments=10) for _ in range(3)]
    for obj, (dy, dz, turn) in zip(wood, ((-0.05, 0, 0.25), (0.06, 0, -0.2), (0, 0.05, 0.05))):
        obj.data.transform(Matrix.Translation((FIRE_X, FIRE_FRONT + 0.15 + dy, 0.115 + dz))
                           @ Matrix.Rotation(turn, 4, "Z"))
    parts.append(join("fire_logs", wood, (0, 0, 0)))

    # The site flickers the object called "flames", scaling it from its origin.
    outer = flame_material("flame_outer", "#ff4a08", 1.1)
    inner = flame_material("flame_inner", "#ffa81f", 1.3)
    tongues = []
    for x, y, h, r, mat in ((-0.09, 0.0, 0.17, 0.04, outer), (0.0, 0.02, 0.28, 0.055, outer),
                            (0.09, 0.0, 0.2, 0.042, outer), (-0.035, -0.035, 0.14, 0.03, inner),
                            (0.045, -0.04, 0.12, 0.026, inner)):
        lean = random.uniform(-0.025, 0.025)
        flame = revolve([(0, 0), (r * 0.8, h * 0.1), (r, h * 0.26), (r * 0.55, h * 0.6), (0, h)],
                        mat, steps=10)
        for vert in flame.data.vertices:
            vert.co.x += x + lean * (vert.co.z / h) ** 2 * 3
            vert.co.y += y
        tongues.append(flame)
    flames = join("flames", tongues, (0, 0, 0))
    flames.location = (FIRE_X, FIRE_FRONT + 0.14, 0.12)
    flames["noShadow"] = True
    parts.append(flames)
    return parts


def antlers(mats):
    bone = material("antler", "#cdb996", 0.6)
    y, z = FIRE_FRONT + 0.05, 1.68
    parts = [timber("antler_plaque", (0.17, 0.035, 0.2), (FIRE_X, y + 0.015, z), 2, mats["trim"], 0.015),
             box((0.07, 0.05, 0.09), (FIRE_X, y - 0.02, z), bone, bevel=0.02)]
    for s in (-1, 1):
        def at(x, forward, up):
            return (FIRE_X + s * x, y - forward, z + up)

        parts.append(tube([at(0.02, 0.03, 0.02), at(0.11, 0.07, 0.08), at(0.22, 0.08, 0.11),
                           at(0.31, 0.08, 0.19), at(0.34, 0.08, 0.31)],
                          [0.022, 0.019, 0.016, 0.012, 0.003], bone))
        for base, mid, tip in (((0.09, 0.065, 0.065), (0.1, 0.13, 0.1), (0.09, 0.15, 0.19)),
                               ((0.19, 0.078, 0.1), (0.18, 0.09, 0.19), (0.16, 0.09, 0.28)),
                               ((0.28, 0.08, 0.16), (0.26, 0.085, 0.24), (0.245, 0.085, 0.32))):
            parts.append(tube([at(*base), at(*mid), at(*tip)], [0.013, 0.009, 0.002], bone))
    return [join("antlers", parts, (0, 0, 0))]


def lantern():
    # The lamp light is a few centimetres away, so the iron must barely reflect.
    iron = material("lantern_iron", "#0a0908", 1.0)
    iron.node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0.0
    glow = flame_material("lantern_flame", "#ffb85c", 2.5)
    x, y, z = LANTERN
    parts = [box((0.13, 0.13, 0.022), (x, y, z - 0.095), iron, bevel=0.004),
             box((0.14, 0.14, 0.022), (x, y, z + 0.095), iron, bevel=0.004)]
    for dx in (-0.055, 0.055):
        for dy in (-0.055, 0.055):
            parts.append(box((0.008, 0.008, 0.17), (x + dx, y + dy, z), iron))
    cap = revolve([(0.075, 0.105), (0.03, 0.15), (0.012, 0.165), (0, 0.168)], iron, steps=4)
    cap.data.transform(Matrix.Translation(LANTERN) @ Matrix.Rotation(math.pi / 4, 4, "Z"))
    parts.append(cap)
    flame = revolve([(0, -0.05), (0.018, -0.03), (0.012, 0), (0, 0.035)], glow, steps=10)
    flame.data.transform(Matrix.Translation(LANTERN))
    parts.append(flame)
    parts.append(cylinder(0.022, 0.04, (x, y, z - 0.07), iron, segments=10))
    top = ROOM_H - 0.19
    parts.append(cylinder(0.004, top - z - 0.16, (x, y, (top + z + 0.16) / 2), iron, segments=6))
    obj = join("lantern", parts, (0, 0, 0))
    # The lamp light sits inside it, so it must not block that light.
    obj["noShadow"] = True
    return [obj]


def shelf_and_hooks(mats):
    wood = mats["trim"]
    x, wall = -1.98, WALL_Y - 0.1
    shelf_z = 1.62
    parts = [timber("shelf", (0.82, 0.2, 0.035), (x, wall - 0.09, shelf_z), 0, wood)]
    for s in (-1, 1):
        parts.append(timber(f"shelf_bracket_{s}", (0.035, 0.14, 0.13),
                            (x + s * 0.3, wall - 0.06, shelf_z - 0.075), 1, wood))

    # Books, then a stoneware jar and a small tin.
    covers = [material(f"book_{i}", c, 0.7) for i, c in
              enumerate(("#6d2e26", "#2f4a3c", "#27395a", "#8a6a32", "#4a3450"))]
    books = []
    bx = x - 0.34
    for i in range(9):
        w, h = random.uniform(0.026, 0.045), random.uniform(0.15, 0.22)
        books.append(box((w - 0.003, 0.13, h), (bx + w / 2, wall - 0.09, shelf_z + 0.018 + h / 2),
                         covers[i % len(covers)], bevel=0.002, segments=1))
        bx += w
    parts.append(join("books", books, (0, 0, 0)))
    jar = revolve([(0, 0), (0.055, 0), (0.066, 0.03), (0.066, 0.11), (0.04, 0.14),
                   (0.042, 0.165), (0, 0.165)], material("jar", "#b9a684", 0.35))
    jar.data.transform(Matrix.Translation((x + 0.18, wall - 0.09, shelf_z + 0.018)))
    jar.name = jar.data.name = "jar"
    tin = cylinder(0.04, 0.09, (x + 0.31, wall - 0.09, shelf_z + 0.063),
                   material("tin", "#8d3b2b", 0.3), segments=20)
    tin.name = tin.data.name = "tin"
    parts += [jar, tin]

    hook_z = 1.3
    parts.append(timber("hook_rail", (0.7, 0.035, 0.09), (x, wall - 0.015, hook_z), 0, wood))
    iron = material("hook_iron", "#2a2a2e", 0.45)
    pegs = [tube([(x + dx, wall - 0.03, hook_z), (x + dx, wall - 0.09, hook_z - 0.005),
                  (x + dx, wall - 0.11, hook_z + 0.035)], [0.01, 0.009, 0.011], iron)
            for dx in (-0.24, 0.02, 0.27)]
    parts.append(join("hooks", pegs, (0, 0, 0)))

    # A felt hat on one hook, and a scarf over another.
    felt = material("hat_felt", "#5b4432", 0.95)
    hat = revolve([(0, 0.085), (0.05, 0.095), (0.07, 0.075), (0.078, 0.008), (0.15, 0.006),
                   (0.155, 0.004), (0.148, 0.001), (0, 0.001)], felt)
    band = revolve([(0.0785, 0.012), (0.0755, 0.038)], material("hat_band", "#241a14", 0.8))
    hat = join("hat", [hat, band], (0, 0, 0))
    hat.data.transform(Matrix.Translation((x - 0.24, wall - 0.11, hook_z - 0.02))
                       @ Matrix.Rotation(math.radians(62), 4, "X"))
    parts.append(hat)

    wool = material("scarf_red", "#8e2f28", 1.0)
    stripe = material("scarf_cream", "#cdbd9b", 1.0)
    scarf = []
    for dx, drop in ((-0.045, 0.52), (0.045, 0.4)):
        cx = x + 0.27 + dx
        scarf.append(box((0.085, 0.022, drop), (cx, wall - 0.075, hook_z + 0.02 - drop / 2), wool, bevel=0.008))
        for k in (0.07, 0.11):
            scarf.append(box((0.087, 0.024, 0.018), (cx, wall - 0.075, hook_z - drop + k), stripe, bevel=0.006))
    scarf.append(box((0.17, 0.05, 0.045), (x + 0.27, wall - 0.08, hook_z + 0.025), wool, bevel=0.018))
    parts.append(join("scarf", scarf, (0, 0, 0)))
    return parts


def rug():
    """A striped wool rug with a row of diamonds, drawn here."""
    w, h = 1024, 768
    u, v = np.meshgrid(np.linspace(0, 1, w), np.linspace(0, 1, h))

    def color(hex_color):
        return np.array([int(hex_color[i:i + 2], 16) / 255 for i in (1, 3, 5)])

    red, dark, cream, teal, ochre = map(color, ("#7e2b22", "#2a1d18", "#c9b893", "#2f5a5c", "#b07b32"))
    rgb = np.empty((h, w, 3))
    rgb[:] = red
    across = np.abs(v - 0.5) * 2
    for low, high, shade in ((0.28, 0.33, cream), (0.33, 0.45, dark), (0.45, 0.48, ochre),
                             (0.68, 0.71, cream), (0.71, 0.82, teal), (0.82, 0.85, cream)):
        rgb[(across >= low) & (across < high)] = shade
    # Stepped diamonds down the middle and a sawtooth in the dark band.
    cell = np.abs((u * 5) % 1 - 0.5) * 2
    diamond = np.floor((cell * 0.6 + across * 2.6) * 8) / 8
    rgb[(diamond < 0.62) & (across < 0.28)] = cream
    rgb[(diamond < 0.42) & (across < 0.28)] = teal
    rgb[(diamond < 0.2) & (across < 0.28)] = ochre
    teeth = np.abs((u * 22) % 1 - 0.5) * 2
    rgb[(across >= 0.34) & (across < 0.44) & (teeth < (across - 0.34) * 10)] = ochre
    rgb[(u < 0.03) | (u > 0.97)] = dark
    # Weave.
    rgb += (random.random((h, w, 1)) - 0.5) * 0.12
    rgb += (np.sin(v * h * math.pi / 3) * 0.025)[..., None]

    image = bpy.data.images.new("rug", w, h)
    rgba = np.dstack([np.clip(rgb, 0, 1), np.ones((h, w))]).astype(np.float32)
    image.pixels.foreach_set(rgba.ravel())
    image.pack()

    wide, deep, cx, cy = 2.5, 1.7, 0.0, 0.95
    mat = textured("rug_wool", image, 1.0)
    top = mesh_object("rug_top", [(cx + sx * wide / 2, cy + sy * deep / 2, 0.008)
                                  for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))],
                      [(0, 1, 2, 3)], [((0, 0), (1, 0), (1, 1), (0, 1))], [mat], smooth=False)
    fringe = material("rug_fringe", "#c9b893", 1.0)
    tassels = [box((0.05, 0.007, 0.004), (cx + s * (wide / 2 + 0.024), cy - deep / 2 + 0.02 + i * 0.022, 0.003),
                   fringe) for s in (-1, 1) for i in range(int(deep / 0.022) - 1)]
    return [top, join("rug_fringe", tassels, (0, 0, 0))]


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 4

    mats, logs = make_textures()
    # The first logs stay hidden with the bake sources; the room uses copies.
    parts = (walls(mats, logs) + floor(mats) + window_frame(mats) + fireplace(mats)
             + antlers(mats) + lantern() + shelf_and_hooks(mats) + rug())

    bpy.ops.object.select_all(action="DESELECT")
    for obj in parts:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(ROOT / "public" / "models" / "cabin.glb"),
        export_format="GLB", use_selection=True, export_extras=True,
        export_image_format="JPEG", export_image_quality=82)

    bpy.context.view_layer.layer_collection.children["bake_sources"].hide_viewport = True
    scene.collection.children["bake_sources"].hide_render = True
    bpy.context.preferences.filepaths.save_version = 0  # no .blend1 backup
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "blender" / "stage4.blend"),
                                compress=True)


main()
