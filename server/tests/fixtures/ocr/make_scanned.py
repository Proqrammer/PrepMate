"""Render text to page images (like a scanner would) and save them as an image-only PDF."""
import sys, random
from PIL import Image, ImageDraw, ImageFont, ImageFilter

out = sys.argv[1]
pages = [
  ("Motivation Theories",
   ["Motivation is the process that initiates, guides and maintains",
    "goal-oriented behaviour. Maslow's hierarchy of needs states that",
    "people satisfy physiological needs first, then safety needs,",
    "social needs, esteem needs and finally self-actualisation.",
    "",
    "Herzberg's two-factor theory distinguishes hygiene factors",
    "from motivators. Hygiene factors such as salary and working",
    "conditions prevent dissatisfaction, while motivators such as",
    "achievement and recognition increase job satisfaction."]),
  ("Expectancy Theory",
   ["Vroom's expectancy theory explains that employees choose",
    "behaviour based on expectancy, instrumentality and valence.",
    "Expectancy is the belief that effort leads to performance.",
    "Instrumentality is the belief that performance leads to reward.",
    "Valence is the value an employee places on the reward.",
    "",
    "For example, a sales manager offers a bonus for reaching a",
    "target; the bonus motivates only if employees value it."]),
]
dpi = 150
W, H = int(8.27 * dpi), int(11.69 * dpi)
font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf', 26)
title = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf', 38)
random.seed(3)
imgs = []
for heading, lines in pages:
    im = Image.new('L', (W, H), 246)
    d = ImageDraw.Draw(im)
    y = 140
    d.text((110, y), heading, font=title, fill=20); y += 90
    for line in lines:
        d.text((110, y), line, font=font, fill=25); y += 44
    # mild scanner look: slight rotation, noise and blur
    im = im.rotate(0.6, fillcolor=246, resample=Image.BICUBIC)
    px = im.load()
    for _ in range(4000):
        x, yy = random.randrange(W), random.randrange(H)
        px[x, yy] = random.choice((180, 210, 120))
    im = im.filter(ImageFilter.GaussianBlur(0.5))
    imgs.append(im)
imgs[0].save(out, 'PDF', resolution=dpi, save_all=True, append_images=imgs[1:])
print('wrote', out)
