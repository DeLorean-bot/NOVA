from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.merge import Merger
from pathlib import Path
from tempfile import TemporaryDirectory
from shutil import copyfile
out = Path("build/fonts")
out.mkdir(exist_ok=True)
copyfile("node_modules/@fontsource-variable/geologica/LICENSE",out/"OFL.txt")
for weight, name in [(420,"Text"),(620,"Strong")]:
    with TemporaryDirectory() as tmp:
        parts=[]
        for script in ("latin","cyrillic"):
            src=TTFont(f"docs/geologica-{script}-wght-normal.woff2")
            f=instantiateVariableFont(src,{"wght":weight})
            f.flavor=None
            for table in ("STAT","GSUB","GPOS","GDEF"):
                if table in f: del f[table]
            parts.append(str(Path(tmp)/f"{script}.ttf"))
            f.save(parts[-1])
        f=Merger().merge(parts)
    family="Nova UI "+name
    names=f["name"]
    for idx,value in [(1,family),(2,"Regular"),(3,family+" 1"),(4,family),(6,family.replace(" ","")),(16,family),(17,"Regular")]:
        names.removeNames(nameID=idx)
        names.setName(value,idx,3,1,0x409)
    f["OS/2"].usWeightClass=400
    f["OS/2"].fsSelection=64
    f.save(out/(name+".ttf"))
    print(len(f.getBestCmap()),set(map(ord,"АБёЁя…·▾"))-set(f.getBestCmap()))
