const MAX_SIDE = 1280;
const PHOTO = /\n*\[Photo: (data:image[^\]]+)\]/;

/** Shrinks a photo and converts it to WebP (JPEG where WebP isn't supported). */
export async function compressPhoto(file: File): Promise<string> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const webp = canvas.toDataURL("image/webp", 0.8);
  return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/jpeg", 0.8);
}

const AVATAR_SIDE = 256;

/** Cuts the middle out of a photo and makes it small enough for a profile picture. */
export async function squarePhoto(file: File): Promise<string> {
  const image = await createImageBitmap(file);
  const side = Math.min(image.width, image.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = AVATAR_SIDE;
  canvas.getContext("2d")!.drawImage(
    image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, AVATAR_SIDE, AVATAR_SIDE);
  image.close();
  const webp = canvas.toDataURL("image/webp", 0.85);
  return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/jpeg", 0.85);
}

// A memory keeps its photo inside its text content.
export const withPhoto = (text: string, photo: string) => `${text}\n\n[Photo: ${photo}]`;

export function splitPhoto(content: string | null): { text: string; photo: string | null } {
  const photo = content?.match(PHOTO)?.[1] ?? null;
  return { text: (content ?? "").replace(PHOTO, ""), photo };
}
