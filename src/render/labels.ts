import * as THREE from "three";

function canvasSprite(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  draw(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, fog: false }));
}

export function glyphSprite(glyph: string, size: number, fill = "#e9d4ff"): THREE.Sprite {
  const sprite = canvasSprite(128, 128, (ctx) => {
    ctx.font = "900 92px system-ui, sans-serif";
    ctx.lineWidth = 14;
    ctx.strokeStyle = "#2b1d17";
    ctx.strokeText(glyph, 64, 70);
    ctx.fillStyle = fill;
    ctx.fillText(glyph, 64, 70);
  });
  sprite.scale.setScalar(size);
  return sprite;
}

export function plaqueSprite(text: string): THREE.Sprite {
  const sprite = canvasSprite(256, 64, (ctx) => {
    ctx.fillStyle = "rgba(40,24,18,0.75)";
    ctx.beginPath();
    ctx.roundRect(8, 8, 240, 48, 20);
    ctx.fill();
    ctx.fillStyle = "#ffe9d6";
    ctx.font = "bold 28px ui-monospace, monospace";
    ctx.fillText(text, 128, 33);
  });
  sprite.scale.set(1.6, 0.4, 1);
  return sprite;
}
