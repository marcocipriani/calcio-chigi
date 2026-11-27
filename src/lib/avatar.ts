// Gli avatar si vedono a 32–96 px: caricarli interi (fino a 2 MB) bruciava la
// quota di egress di Supabase Storage. Lato corto a 256 px, JPEG ~20 KB.
const AVATAR_SIDE = 256

// Si rimpicciolisce prima dell'upload: il limite di 2 MB del bucket vale solo sul risultato.
export const AVATAR_MAX_INPUT_BYTES = 15 * 1024 * 1024

// L'URL porta ?v=<timestamp>, quindi l'oggetto non cambia mai: cache di un anno.
export const AVATAR_CACHE_CONTROL = "31536000"

export function avatarScale(width: number, height: number) {
  return Math.min(1, AVATAR_SIDE / Math.min(width, height))
}

export async function shrinkAvatar(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = avatarScale(bitmap.width, bitmap.height)
  const canvas = document.createElement("canvas")
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const context = canvas.getContext("2d")
  if (!context) throw new Error("Canvas non disponibile")
  // ponytail: JPEG ovunque (Safari vecchio non codifica WebP); trasparenza → bianco.
  context.fillStyle = "#fff"
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Immagine non convertita"))),
      "image/jpeg",
      0.85,
    ),
  )
}
