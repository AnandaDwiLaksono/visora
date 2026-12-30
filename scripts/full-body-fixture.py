"""Offline D-025 fixture: owned fictional baseline head + original drawn body.
Run with the existing Pillow toolchain: py -3.12 scripts/full-body-fixture.py.
"""
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

root = Path(__file__).resolve().parents[1] / 'artifacts/visora-mvp33'
source = (root / 'benchmark-01/input.png').read_bytes()
assert sha256(source).hexdigest() == '846f1560343a59f14eea415cae4ac31e4402f88a756829a88f9d9894be3e79d4'
S = 2
im = Image.new('RGB', (640*S, 960*S), '#bcb4aa')
d = ImageDraw.Draw(im)
for y in range(960*S):
    t = y/(960*S)
    d.line((0,y,640*S,y), fill=tuple(round(x - t*22) for x in (192,184,174)))

def shape(points, fill, outline=None):
    d.polygon([(int(x*S), int(y*S)) for x,y in points], fill=fill, outline=outline, width=S)

def ellipse(box, fill):
    d.ellipse(tuple(int(v*S) for v in box), fill=fill)

ellipse((160,901,480,933), '#9a9085')
# Trousers, hands, shirt, then shoes. Flat shapes deliberately signal illustration.
shape([(236,470),(403,470),(414,581),(393,862),(338,865),(321,624),(299,865),(245,862),(226,584)], '#343a43', '#262a30')
shape([(239,508),(271,525),(274,804),(260,850),(250,851),(231,578)], '#414852')
shape([(398,509),(405,585),(384,850),(369,850),(373,541)], '#454b53')
for points in [[(234,528),(224,557),(210,599),(214,624),(233,629),(248,604),(247,553)], [(405,528),(418,550),(430,600),(428,622),(409,627),(396,603),(393,551)]]:
    shape(points, '#ba8a74', '#8c6554')
shape([(282,188),(357,188),(378,229),(413,244),(427,346),(428,550),(396,558),(385,373),(399,505),(350,520),(299,519),(237,506),(250,370),(245,556),(211,550),(214,346),(229,248),(266,232)], '#827568', '#655c52')
shape([(229,253),(245,252),(247,407),(237,552),(216,548),(219,350)], '#968777')
shape([(397,246),(413,254),(423,352),(423,546),(412,550),(398,398)], '#74685d')
shape([(290,183),(349,183),(351,234),(320,260),(289,234)], '#b38672', '#926b59')
shape([(278,231),(316,260),(293,300),(259,248)], '#a09586', '#6e645a')
shape([(362,230),(320,261),(347,300),(379,244)], '#a09586', '#6e645a')
shape([(315,269),(324,269),(327,509),(318,512)], '#6d6257')
for y in (308,351,395,439,481): ellipse((318,y,324,y+6),'#c2b3a1')
for points in [[(245,852),(296,853),(297,887),(278,905),(215,907),(199,897),(201,879)], [(341,854),(390,852),(437,878),(440,895),(424,908),(363,906),(344,891)]]:
    shape(points, '#494542', '#2e2c2a')
shape([(200,893),(222,899),(275,898),(297,882),(296,894),(279,908),(212,910),(198,903)], '#ded6c8')
shape([(344,882),(365,899),(422,900),(440,890),(441,901),(425,910),(360,909),(345,894)], '#ded6c8')
for x in (228,377):
    for y in (870,875,880): d.line(((x*S,y*S),((x+28)*S,(y+1)*S)), fill='#b0a498',width=2*S)
# Feather the portrait background at the contour; retain source features unchanged.
head = Image.open(BytesIO(source)).convert('RGB').crop((68, 0, 356, 352))
mask = Image.new('L', head.size)
ImageDraw.Draw(mask).polygon([(100,5),(180,3),(224,22),(255,61),(270,118),(269,197),(248,261),(207,288),(195,332),(164,349),(125,334),(112,302),(67,278),(40,244),(19,204),(13,137),(26,72),(57,31)], fill=255)
size = (324,396)
im.paste(head.resize(size,Image.Resampling.LANCZOS), (239*S,25*S), mask.filter(ImageFilter.GaussianBlur(8)).resize(size,Image.Resampling.LANCZOS))
# Avoid timestamps/metadata for reproducible pinning.
im.resize((640,960),Image.Resampling.LANCZOS).save(root/'benchmark-04B/input-body.png',compress_level=9)
