"""日照3D → Blender で仕上げるスクリプト（Blender 4.2 以降）

日照3D の「Blender で仕上げる」で書き出した zip を開き、同じフォルダでこのファイルを使います。
- 画面で使う：Blender を開き、Scripting（スクリプト）の画面でこのファイルを開いて「実行」。
  scene.glb を読み込み、太陽・空・質感・カメラを日照3Dと同じ日時と視点に整えます（描き出しはしない）。
  そのあと F12 で描き出せます。
- まとめて描き出す（コマンド）：
  blender -b -P sun3d_render.py -- --out パース.png [--view main|bird|eye|front] [--samples 64] [--width 1920 --height 1200]

太陽の向きは日照3Dで選んだ日付・時刻のもの（scene.json）。単位は m、北は Blender の +Y です。
"""
import bpy, json, math, os, sys
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.getcwd()


def args():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    o = {'glb': os.path.join(HERE, 'scene.glb'), 'meta': None, 'out': None, 'view': 'main', 'samples': 64, 'width': 1920, 'height': 1200}
    i = 0
    while i < len(a):
        k = a[i].lstrip('-')
        if k in o and i + 1 < len(a):
            o[k] = a[i + 1]; i += 2
        else:
            i += 1
    o['meta'] = o['meta'] or os.path.splitext(o['glb'])[0] + '.json'
    for k in ('samples', 'width', 'height'):
        o[k] = int(o[k])
    return o


def b(v):  # 日照3D（three.js：x=東・y=上・z=南）→ Blender（x=東・y=北・z=上）
    return Vector((v[0], -v[2], v[1]))


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


# 色をはっきり決める部品（色は Blender の色：0〜1 の明るさ）
FLAT = {'roads', 'road_lines', 'curbs', 'lot', 'water', 'ground', 'terrain'}
FIXED = {'roads': (.075, .078, .082), 'road_lines': (.75, .74, .7), 'curbs': (.45, .44, .42), 'lot': (.16, .26, .1)}


def material_tune():
    """名前で質感を整える（日照3Dで付けた名前：plan_glass・city_roofs など）"""
    for m in bpy.data.materials:
        if not m.use_nodes:
            continue
        nt = m.node_tree
        p = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if not p:
            continue
        name = m.name.lower()
        # 道路・縁石・中央線・敷地は色をはっきり決める（読み込んだ色や透けを使わない）
        if name in FIXED:
            for inp in ('Base Color',) if name == 'lot' else ('Base Color', 'Alpha'):  # 敷地は形の切り抜き（透け）を残す
                for l in list(p.inputs[inp].links):
                    nt.links.remove(l)
            p.inputs['Base Color'].default_value = (*FIXED[name], 1)
            if name != 'lot':
                p.inputs['Alpha'].default_value = 1
            p.inputs['Roughness'].default_value = .85
            try:
                m.surface_render_method = 'DITHERED'
            except Exception:
                pass
            continue
        if 'glass' in name:
            p.inputs['Roughness'].default_value = .04
            p.inputs['Metallic'].default_value = 0.0
            if 'Specular IOR Level' in p.inputs:
                p.inputs['Specular IOR Level'].default_value = .9
            p.inputs['Coat Weight'].default_value = .6 if 'Coat Weight' in p.inputs else 0
        elif 'roof' in name or 'fascia' in name:
            p.inputs['Roughness'].default_value = .5
            p.inputs['Metallic'].default_value = .25
        elif 'water' in name:
            p.inputs['Roughness'].default_value = .05
        elif 'tree' in name:
            p.inputs['Roughness'].default_value = .9
            if 'Subsurface Weight' in p.inputs:
                p.inputs['Subsurface Weight'].default_value = .15


def setup(o):
    meta = json.load(open(o['meta'], encoding='utf-8')) if os.path.exists(o['meta']) else {}
    clear()
    bpy.ops.import_scene.gltf(filepath=o['glb'])
    sc = bpy.context.scene

    # 太陽：日照3Dと同じ向き（太陽の大きさ 0.53°）
    d = b(meta.get('sunDir', [0, .7, -.7])).normalized()
    ld = bpy.data.lights.new('太陽', 'SUN'); ld.energy = 4.2; ld.angle = math.radians(.53); ld.color = (1, .96, .9)
    lo = bpy.data.objects.new('太陽', ld); sc.collection.objects.link(lo)
    lo.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    alt = meta.get('sun', {}).get('alt', 40)
    if alt <= 0:
        ld.energy = 0

    # 空：Nishita の空（太陽の円盤は消して、太陽の光は上のライトにまかせる）
    w = bpy.data.worlds.new('空'); sc.world = w; w.use_nodes = True
    nt = w.node_tree; nt.nodes.clear()
    sky = nt.nodes.new('ShaderNodeTexSky'); sky.sky_type = 'NISHITA'; sky.sun_disc = False
    sky.sun_elevation = math.radians(max(alt, 1)); sky.sun_rotation = math.atan2(d.x, -d.y) + math.pi / 2
    sky.air_density = 1.0; sky.dust_density = 1.5
    bg = nt.nodes.new('ShaderNodeBackground'); bg.inputs['Strength'].default_value = .18
    out = nt.nodes.new('ShaderNodeOutputWorld')
    nt.links.new(sky.outputs['Color'], bg.inputs['Color']); nt.links.new(bg.outputs['Background'], out.inputs['Surface'])

    # 道路・縁石・敷地・水路などの平らな部品で、下を向いた面を上向きに直す（裏から光が当たって真っ黒になるのを防ぐ）
    for ob in bpy.data.objects:
        if ob.type != 'MESH' or ob.name.split('.')[0] not in FLAT:
            continue
        me = ob.data
        m3 = ob.matrix_world.to_3x3()
        for poly in me.polygons:
            if (m3 @ poly.normal).z < 0:
                poly.flip()
        up = (m3.inverted() @ Vector((0, 0, 1))).normalized()
        try:  # 読み込んだ向きの情報（カスタム法線）も上向きにそろえる。地面の起伏はそのまま
            if ob.name.split('.')[0] in ('terrain',):
                me.normals_split_custom_set([(0, 0, 0)] * len(me.loops))
            else:
                me.normals_split_custom_set([tuple(up)] * len(me.loops))
        except Exception:
            pass
        me.update()
    material_tune()

    # カメラ：日照3Dの今の視点（main）、または敷地の鳥の目（bird）・目線（eye）・南から（front）
    cm = meta.get('camera', {})
    c = Vector(meta.get('lotCenter', [0, 0, 0]))
    if o['view'] == 'main' and cm:
        pos, tgt, fov = b(cm['pos']), b(cm['target']), cm.get('fov', 38)
    else:
        ctr = b(c)
        off = {'bird': (-40, -55, 38), 'eye': (-14, -18, 1.6), 'front': (6, -26, 5)}.get(o['view'], (-40, -55, 38))
        pos, tgt, fov = ctr + Vector(off), ctr + Vector((0, 0, 2.5 if o['view'] != 'bird' else 0)), 38 if o['view'] == 'bird' else 45
    cd = bpy.data.cameras.new('カメラ'); cd.sensor_fit = 'VERTICAL'; cd.angle_y = math.radians(fov); cd.clip_start = .1; cd.clip_end = 5000
    co = bpy.data.objects.new('カメラ', cd); sc.collection.objects.link(co); sc.camera = co
    co.location = pos; co.rotation_euler = (tgt - pos).to_track_quat('-Z', 'Y').to_euler()

    # 描き出しの設定：Cycles・ノイズ除去・AgX
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = o['samples']; sc.cycles.use_denoising = True
    try:
        sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    except Exception:
        pass
    sc.render.resolution_x, sc.render.resolution_y = o['width'], o['height']
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
    sc.view_settings.exposure = 0.0
    sc.render.film_transparent = False
    return meta


if __name__ == '__main__':
    o = args()
    meta = setup(o)
    if o['out']:
        bpy.context.scene.render.filepath = os.path.abspath(o['out'])
        bpy.ops.render.render(write_still=True)
        print('描き出しました:', bpy.context.scene.render.filepath)
    else:
        print('準備ができました。F12 で描き出せます。日時:', meta.get('date'), meta.get('time'))
