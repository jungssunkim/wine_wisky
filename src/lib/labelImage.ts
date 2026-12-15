/** Keep recognition pixels separate from the persisted bottle thumbnail. */
export async function prepareLabelImages(source: string, centerOnly = false): Promise<{primary: string; retry: string}> {
  const image = new Image();
  image.src = source;
  await image.decode();
  const width = image.naturalWidth, height = image.naturalHeight;
  if (!width || !height || Math.max(width, height) > 2000)
    throw new Error("라벨 이미지 크기를 확인하지 못했어요.");
  // Optional, explicit center crop: useful when a portrait bottle occupies
  // only the middle of the photo. Full image remains available to the user.
  const cropWidth = centerOnly ? Math.max(1, Math.round(width * 0.60)) : width;
  const x = Math.floor((width - cropWidth) / 2);
  const canvas = document.createElement("canvas");
  const border = 16;
  canvas.width = cropWidth + border * 2;
  canvas.height = height + border * 2;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("라벨 보정을 사용할 수 없어요.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, x, 0, cropWidth, height, border, border, cropWidth, height);
  const primary = canvas.toDataURL("image/png");
  // A second pass stretches luminance percentiles, not a hard binary
  // threshold: retain antialiased serif strokes and faint label details.
  const pixels = ctx.getImageData(border, border, cropWidth, height);
  const histogram = new Uint32Array(256);
  const gray = new Uint8Array(cropWidth * height);
  for (let i = 0, j = 0; i < pixels.data.length; i += 4, j++) {
    const value = Math.round(0.299 * pixels.data[i] + 0.587 * pixels.data[i+1] + 0.114 * pixels.data[i+2]);
    gray[j] = value; histogram[value]++;
  }
  const quantile = (fraction: number) => {
    const target = gray.length * fraction;
    let cumulative = 0;
    for (let value = 0; value < 256; value++) {
      cumulative += histogram[value];
      if (cumulative >= target) return value;
    }
    return 255;
  };
  const low = quantile(0.03), high = quantile(0.97);
  const span = Math.max(40, high - low);
  for (let i = 0, j = 0; i < pixels.data.length; i += 4, j++) {
    const value = Math.max(0, Math.min(255, Math.round((gray[j] - low) * 255 / span)));
    pixels.data[i] = pixels.data[i+1] = pixels.data[i+2] = value;
  }
  ctx.putImageData(pixels, border, border);
  return { primary, retry: canvas.toDataURL("image/png") };
}
