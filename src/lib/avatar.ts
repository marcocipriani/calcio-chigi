// Gli avatar si vedono a 32–96 px in un cerchio: caricarli interi (fino a 2 MB)
// ha bruciato la quota di egress di Supabase Storage (progetto bloccato 27/11–8/12).
// Quadrato centrale 256×256, JPEG ~10 KB: il bucket accetta solo JPEG fino a 512 KB.
const AVATAR_SIDE = 256

// Si rimpicciolisce prima dell'upload: il limite del bucket vale solo sul risultato.
export const AVATAR_MAX_INPUT_BYTES = 15 * 1024 * 1024

// L'URL porta ?v=<timestamp>, quindi l'oggetto non cambia mai: cache di un anno.
export const AVATAR_CACHE_CONTROL = "31536000"

/** Ritaglio quadrato centrale, ridotto a 256 px senza ingrandire. */
export function avatarCrop(width: number, height: number) {
  const side = Math.min(width, height)
  return {
    sx: Math.floor((width - side) / 2),
    sy: Math.floor((height - side) / 2),
    side,
    size: Math.min(AVATAR_SIDE, side),
  }
}

export async function shrinkAvatar(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const { sx, sy, side, size } = avatarCrop(bitmap.width, bitmap.height)
  const canvas = document.createElement("canvas")
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext("2d")
  if (!context) throw new Error("Canvas non disponibile")
  // ponytail: JPEG ovunque (Safari vecchio non codifica WebP); trasparenza → bianco.
  context.fillStyle = "#fff"
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, sx, sy, side, side, 0, 0, size, size)
  bitmap.close()
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Immagine non convertita"))),
      "image/jpeg",
      0.85,
    ),
  )
}
