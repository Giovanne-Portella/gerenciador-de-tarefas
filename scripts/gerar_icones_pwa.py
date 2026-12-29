"""Gera os ícones e as telas de abertura do PWA a partir do favicon.png (512x512).

Uso: python scripts/gerar_icones_pwa.py   (requer Pillow)
Saída em icons/: 192, 512, maskable (com margem de segurança), apple-touch-icon
e splash screens do iOS.
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'icons'
SOURCE = Image.open(ROOT / 'favicon.png').convert('RGBA')
BACKGROUND = (245, 247, 250, 255)  # --bg-light (#f5f7fa), igual ao background_color do manifest

# Telas de abertura do iOS (retrato): largura, altura, largura CSS, altura CSS, densidade
SPLASHES = [
    (1170, 2532, 390, 844, 3),   # iPhone 12/13/14
    (1179, 2556, 393, 852, 3),   # iPhone 14 Pro/15/16
    (1290, 2796, 430, 932, 3),   # iPhone 14 Pro Max/15 Plus/16 Plus
    (1640, 2360, 820, 1180, 2),  # iPad Air
]


def resized(size):
    return SOURCE.resize((size, size), Image.LANCZOS)


def on_background(canvas_size, icon_size):
    canvas = Image.new('RGBA', canvas_size, BACKGROUND)
    icon = resized(icon_size)
    canvas.alpha_composite(icon, ((canvas_size[0] - icon_size) // 2, (canvas_size[1] - icon_size) // 2))
    return canvas


def main():
    OUT.mkdir(exist_ok=True)
    resized(192).save(OUT / 'icon-192.png', optimize=True)
    resized(512).save(OUT / 'icon-512.png', optimize=True)
    # Maskable: o conteúdo fica nos 80% centrais (zona segura do Android)
    on_background((512, 512), 384).save(OUT / 'icon-maskable-512.png', optimize=True)
    # iOS não aceita transparência no ícone da tela de início
    on_background((180, 180), 150).convert('RGB').save(OUT / 'apple-touch-icon.png', optimize=True)
    for width, height, *_ in SPLASHES:
        on_background((width, height), min(width, height) // 3).convert('RGB').save(
            OUT / f'splash-{width}x{height}.png', optimize=True)
    for path in sorted(OUT.iterdir()):
        print(f'{path.name}: {path.stat().st_size // 1024} KB')


if __name__ == '__main__':
    main()
