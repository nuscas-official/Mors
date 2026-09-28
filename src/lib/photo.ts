const MAX_EDGE = 1600;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read that image'));
    img.src = src;
  });
}

function toJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode photo'))), 'image/jpeg', 0.85),
  );
}

/** Downscales a phone photo so uploads stay small on event wifi. */
export async function preparePhoto(file: File): Promise<{ blob: Blob; aspect: number }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { blob: await toJpeg(canvas), aspect: canvas.height / canvas.width };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Testing aid: draws a stand-in "group photo" of simple figures so the flow can
 * be exercised without a real photo. Returns suggested face markers too.
 */
export async function placeholderPhoto(count: number) {
  const W = 1600;
  const perRow = Math.ceil(count / 2);
  const H = 1000;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#2b2322';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#3a2d2b';
  ctx.fillRect(0, H * 0.72, W, H * 0.28);

  const skins = ['#e0b899', '#c68e6a', '#8d5a3c', '#f1cfb4', '#a8714f', '#d9a57f', '#6f4430', '#edc3a0'];
  const shirts = ['#3d5a80', '#98c1d9', '#ee6c4d', '#6a994e', '#f2cc8f', '#81b29a', '#e07a5f', '#b56576', '#457b9d', '#e9c46a'];
  const headR = Math.min(70, (W / perRow) * 0.28);
  const markers: { x: number; y: number }[] = [];

  for (let i = 0; i < count; i++) {
    const row = i < perRow ? 0 : 1;
    const inRow = row === 0 ? perRow : count - perRow;
    const col = row === 0 ? i : i - perRow;
    const x = (W / (inRow + 1)) * (col + 1) + (row ? W / (inRow + 1) / 4 : 0);
    const y = row === 0 ? H * 0.33 : H * 0.56;
    ctx.fillStyle = shirts[i % shirts.length];
    ctx.beginPath();
    ctx.ellipse(x, y + headR * 2.6, headR * 1.5, headR * 1.8, 0, Math.PI, 0);
    ctx.fillRect(x - headR * 1.5, y + headR * 2.6, headR * 3, H);
    ctx.fill();
    ctx.fillStyle = skins[i % skins.length];
    ctx.beginPath();
    ctx.arc(x, y, headR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1a1212';
    ctx.beginPath();
    ctx.arc(x - headR * 0.35, y - headR * 0.1, headR * 0.09, 0, Math.PI * 2);
    ctx.arc(x + headR * 0.35, y - headR * 0.1, headR * 0.09, 0, Math.PI * 2);
    ctx.fill();
    markers.push({ x: x / W, y: y / H });
  }
  return { blob: await toJpeg(canvas), aspect: H / W, markers, markerSize: (headR * 2.3) / W };
}
