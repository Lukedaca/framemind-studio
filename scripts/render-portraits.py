"""Build-time only. Blender 4.4, no add-ons. Input: MPFB 2.0.18 and MakeHuman CC0 system packs.
Run with blender --background --factory-startup --python-exit-code 1 --python scripts/render-portraits.py -- <work> <out> <first> <last> <size> <samples>.
"""
import bpy
import gzip
import math
import sys
import zipfile
from pathlib import Path
from mathutils import Vector

work, output, start, stop, height, samples = sys.argv[sys.argv.index('--')+1:]
root = Path(work).resolve()
out = Path(output).resolve()
out.mkdir(parents=True, exist_ok=True)
model = zipfile.ZipFile(root/'model.zip')
pack = zipfile.ZipFile(root/'assets.zip')
data = 'mpfb2-2.0.18/src/mpfb/data/'
# sex, face targets, age blend toward mature adult, hair, iris, angle, brow.
cast = [
    ('female','caucasian',.22,'bob02','green',-9,'005'),
    ('female','african',.27,'afro01','brown',12,'001'),
    ('female','asian',.20,'ponytail01','brown',-8,'007'),
    ('female','caucasian',.42,'long01','bluegreen',17,'009'),
    ('female','african',.35,'braid01','brownlight',-19,'005'),
    ('male','caucasian',.42,'short02','deepblue',12,'001'),
    ('male','african',.31,'short01','brown',-16,'007'),
    ('male','asian',.27,'short04','brown',8,'005'),
    ('male','caucasian',.22,'short03','grey',-12,'001'),
    ('male','african',.50,'afro01','brown',15,'009'),
    ('female','asian',.34,'long01','brown',9,'001'),
    ('female','caucasian',.45,'ponytail01','brown',-19,'005'),
    ('female','african',.23,'bob02','brown',11,'009'),
    ('female','caucasian',.31,'braid01','deepblue',-9,'007'),
    ('female','asian',.44,'short01','brown',-14,'005'),
    ('male','asian',.48,'short02','brown',-14,'009'),
    ('male','caucasian',.23,'short04','green',9,'005'),
    ('male','african',.26,'short02','brown',17,'001'),
    ('male','asian',.36,'short01','brownlight',-11,'001'),
    ('male','caucasian',.54,'short01','grey',-8,'007'),
]

def lines(blob):
    for line in blob.decode('utf-8-sig',errors='replace').splitlines():
        p=line.split('#')[0].split()
        if p:
            yield p

def read_obj(raw, primary=False):
    vs, uv, faces, indices = [], [], [], []
    group=''
    for p in lines(raw):
        if p[0]=='v':
            vs.append(Vector(tuple(map(float,p[1:4]))))
        if p[0]=='vt':
            uv.append(tuple(map(float,p[1:3])))
        if p[0]=='g':
            group=p[1]
        if p[0]=='f' and (not primary or group=='body'):
            parts=[q.split('/') for q in p[1:]]
            faces.append([int(q[0])-1 for q in parts])
            indices.append([int(q[1])-1 for q in parts])
    assert faces and uv
    return vs,uv,faces,indices

def asset(name):
    kind, item = name.split('/')
    file = name+'/'+item
    vs,uv,faces,indices=read_obj(pack.read(file+'.obj'))
    scales=Vector((1,1,1))
    j=0
    for p in lines(pack.read(file+'.mhclo')):
        if p[0].endswith('_scale'):
            axis='xyz'.index(p[0][0])
            scales[axis]=abs(body[int(p[1])][axis]-body[int(p[2])][axis])/float(p[3])
        if p[0]=='delete_verts':
            break
        if not p[0].isdigit():
            continue
        if j==len(vs):
            break
        if len(p)==1:
            vs[j]=body[int(p[0])].copy()
        else:
            assert len(p)>=9
            vs[j]=sum((body[int(p[k])]*float(p[k+3]) for k in range(3)),Vector()) + Vector(tuple(scales[k]*float(p[k+6]) for k in range(3)))
        j+=1
    assert j==len(vs),(file,j,len(vs))
    return vs,uv,faces,indices

def texture(path):
    tmp=root/Path(path).name
    if not tmp.is_file():
        tmp.write_bytes(pack.read(path))
    return bpy.data.images.load(str(tmp),check_existing=True)

def mesh(name, geo, tex, top, rough=.54, alpha=False, smooth=1):
    vs,uv,faces,indices=geo
    # Keep only head and neck geometry beneath the closed suit. No body asset is exported.
    cutoff=top-(4.15 if name=='skin' else 5.3)
    hidden=set()
    if name=='skin':
        meta=pack.read('clothes/'+cloth+'/'+cloth+'.mhclo').decode('utf-8-sig')
        for row in meta.split('delete_verts')[1].splitlines():
            parts=row.split()
            for idx,token in enumerate(parts):
                if token=='-':
                    hidden.update(range(int(parts[idx-1]),int(parts[idx+1])+1))
                elif token.isdigit():
                    hidden.add(int(token))
    keep=[j for j,f in enumerate(faces) if max(vs[v].y for v in f)>cutoff and not all(v in hidden for v in f)]
    assert keep,name
    valid=sorted(set(v for j in keep for v in faces[j]))
    order={v:i for i,v in enumerate(valid)}
    verts=[]
    for i in valid:
        x,y,z=vs[i]
        p=Vector((x, -z, y-top))
        if name=='tailoring':
            # Relax the upper arms from the mannequin pose.
            side=1 if x>0 else -1
            bend=max(0,min(1,(abs(x)-1.04)/.92))*math.radians(24)
            dx,dz=abs(x)-1.68,p.z+3.1
            p.x=side*(1.68+dx*math.cos(bend)+dz*math.sin(bend))
            p.z=dz*math.cos(bend)-dx*math.sin(bend)-3.1
        # Orient shoulders independently, blending through the collar.
        q=math.radians(angle)*max(0,min(1,(top-y-1.9)/1.45))*.95
        p.x,p.y = p.x*math.cos(q)-p.y*math.sin(q),p.x*math.sin(q)+p.y*math.cos(q)
        verts.append(p)
    geom=bpy.data.meshes.new(name)
    geom.from_pydata(verts,[],[[order[v] for v in faces[j]] for j in keep])
    geom.update()
    layer=geom.uv_layers.new()
    for poly,j in zip(geom.polygons,keep):
        poly.use_smooth=True
        for a,b in zip(poly.loop_indices,indices[j]):
            layer.data[a].uv=uv[b]
    ob=bpy.data.objects.new(name,geom)
    bpy.context.collection.objects.link(ob)
    if smooth:
        sub=ob.modifiers.new('Surface','SUBSURF')
        sub.render_levels=smooth
    mat=bpy.data.materials.new(name)
    geom.materials.append(mat)
    mat.use_nodes=True
    graph=mat.node_tree
    bs=graph.nodes.get('Principled BSDF')
    img=graph.nodes.new('ShaderNodeTexImage')
    img.image=texture(tex)
    graph.links.new(img.outputs['Color'],bs.inputs['Base Color'])
    bs.inputs['Roughness'].default_value=rough
    if name=='tailoring' and sex=='female':
        graph.links.remove(bs.inputs['Base Color'].links[0])
        bs.inputs['Base Color'].default_value=[
            (.024,.04,.092,1),(.12,.026,.057,1),(.035,.12,.104,1),
            (.045,.031,.072,1),(.18,.21,.25,1)][i%5]
        bs.inputs['Sheen Weight'].default_value=.054
        cloth_noise=graph.nodes.new('ShaderNodeTexNoise')
        cloth_noise.inputs['Scale'].default_value=380
        weave=graph.nodes.new('ShaderNodeBump')
        weave.inputs['Strength'].default_value=.21
        weave.inputs['Distance'].default_value=.003
        graph.links.new(cloth_noise.outputs['Fac'],weave.inputs['Height'])
        graph.links.new(weave.outputs['Normal'],bs.inputs['Normal'])
    if name=='eyes':
        bs.inputs['Coat Weight'].default_value=.47
        bs.inputs['Coat Roughness'].default_value=.115
    if alpha:
        graph.links.new(img.outputs['Alpha'],bs.inputs['Alpha'])
    if name=='skin':
        bs.inputs['Subsurface Weight'].default_value=.095
        bs.inputs['Subsurface Scale'].default_value=.021
        noise=graph.nodes.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value=260
        bump=graph.nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value=.14
        bump.inputs['Distance'].default_value=.003
        graph.links.new(noise.outputs['Fac'],bump.inputs['Height'])
        graph.links.new(bump.outputs['Normal'],bs.inputs['Normal'])
    return verts

def aim(ob,at):
    ob.rotation_euler=(Vector(at)-ob.location).to_track_quat('-Z','Y').to_euler()

def light(loc,w,size,color):
    bpy.ops.object.light_add(type='AREA',location=loc)
    ob=bpy.context.object
    ob.data.energy=w
    ob.data.shape='DISK'
    ob.data.size=size
    ob.data.color=color
    aim(ob,(0,0,-1.7))
    return ob.data

def apply(key,factor):
    raw=gzip.decompress(model.read(data+'targets/'+key+'.target.gz'))
    for p in lines(raw):
        if p[0].isdigit():
            body[int(p[0])] += Vector(tuple(map(float,p[1:4])))*factor

for i in range(int(start),int(stop)):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sex,face,mature,hair,iris,angle,brow=cast[i]
    geo=read_obj(model.read(data+'3dobjs/base.obj'),True)
    body=geo[0]
    for age,weight in [('young',1-mature),('old',mature)]:
        apply('macrodetails/'+face+'-'+sex+'-'+age,weight)
        apply('macrodetails/universal-'+sex+'-'+age+'-averagemuscle-averageweight',weight)
    apply('expression/units/'+face+'/mouth-corner-puller',.28+i%3*.065)
    apply('chin/chin-width-'+('incr' if i%2 else 'decr'),.16)
    top=max(body[v].y for f in geo[2] for v in f)
    cloth=sex+'_elegantsuit01'
    mesh('tailoring',asset('clothes/'+cloth),'clothes/'+cloth+'/'+cloth+'_diffuse.png',top,.68)
    skin=next(path for path in pack.namelist() if path.startswith('skins/young_'+face+'_'+sex+'/') and path.endswith('.png') and 'diffuse' in path)
    mesh('skin',geo,skin,top,.49,False,2)
    eyes=mesh('eyes',asset('eyes/high-poly'),'eyes/materials/'+iris+'_eye.png',top,.24,True)
    for group,item in [('eyebrows','eyebrow'+brow),('eyelashes','eyelashes01'),('hair',hair)]:
        prefix=group+'/'+item
        files=[x for x in pack.namelist() if x.startswith(prefix+'/') and x.endswith('.png') and ('diffuse' in x or x.endswith(item+'.png'))]
        mesh(group,asset(prefix),files[0],top,.54,True,0)
    center=sum(eyes,Vector())/len(eyes)
    print('Character',i,'eye center',center,flush=True)
    scene=bpy.context.scene
    scene.render.engine='CYCLES'
    prefs=bpy.context.preferences.addons['cycles'].preferences
    try:
        prefs.compute_device_type='CUDA'
        prefs.get_devices()
        for device in prefs.devices:
            device.use=device.type=='CUDA'
        if any(device.use for device in prefs.devices):
            scene.cycles.device='GPU'
    except TypeError:
        pass
    scene.cycles.samples=int(samples)
    scene.cycles.use_denoising=False
    scene.cycles.max_bounces=4
    scene.cycles.transparent_max_bounces=16
    scene.render.film_transparent=True
    scene.render.resolution_y=int(height)
    scene.render.resolution_x=int(height)
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='WEBP'
    scene.render.image_settings.color_mode='RGBA'
    scene.render.image_settings.quality=96
    scene.render.filepath=str(out/('adult-%02d.webp'%i))
    scene.world=bpy.data.worlds.new('Studio fill')
    scene.world.color=(.17,.19,.25)
    scene.view_settings.view_transform='AgX'
    scene.view_settings.look='AgX - Medium High Contrast'
    bpy.ops.object.camera_add()
    cam=bpy.context.object
    scene.camera=cam
    cam.data.lens=97
    dist=11.65
    theta=math.radians(angle)
    cam.location=(math.sin(theta)*dist,center.y-math.cos(theta)*dist,center.z+.18)
    aim(cam,(0,center.y,center.z-.65))
    key=light((-4,-5,3),540,4.2,(1,.85,.77))
    fill=light((4,-3,.5),156,4,(.68,.78,1))
    edge=light((2,2,1.3),455,2.4,(.61,.86,1))
    rim=light((-3,2,-.6),235,2.9,(.86,.66,1))
    light((0,-4,.6),54,.66,(1,.98,.91))
    bpy.ops.render.render(write_still=True)
    # Matching camera, opposite key. The app mixes the two light fields locally.
    key.energy,fill.energy,edge.energy,rim.energy=64,390,720,560
    edge.color=(.20,.68,1)
    rim.color=(.56,.31,1)
    scene.render.filepath=str(out/('edge-%02d.webp'%i))
    bpy.ops.render.render(write_still=True)
