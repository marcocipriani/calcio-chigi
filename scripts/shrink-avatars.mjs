#!/usr/bin/env node
// One-off: rimpicciolisce gli avatar già caricati (prima di v2.12.1 andavano su interi). Applicato l'8/12/2026.
// Uso: node --env-file=.env.local scripts/shrink-avatars.mjs [--apply]
// Senza --apply mostra solo cosa farebbe.

import { createClient } from "@supabase/supabase-js"
import sharp from "sharp"

const apply = process.argv.includes("--apply")
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
)
const marker = "/storage/v1/object/public/avatars/"

const { data: profiles, error } = await supabase
  .from("profiles")
  .select("id, avatar_url")
  .like("avatar_url", `%${marker}%`)
if (error) throw error

let before = 0
let after = 0
for (const { id, avatar_url } of profiles) {
  const oldPath = decodeURIComponent(avatar_url.split(marker)[1].split("?")[0])
  const { data: blob, error: downloadError } = await supabase.storage.from("avatars").download(oldPath)
  if (downloadError) {
    console.warn(`${id}: download fallito (${downloadError.message})`)
    continue
  }
  const input = Buffer.from(await blob.arrayBuffer())
  // Stesse regole di src/lib/avatar.ts: quadrato centrale 256 px, JPEG, trasparenza → bianco.
  const output = await sharp(input)
    .rotate()
    .resize(256, 256, { fit: "cover", withoutEnlargement: true })
    .flatten({ background: "#fff" })
    .jpeg({ quality: 85 })
    .toBuffer()
  before += input.length
  after += output.length
  console.log(`${oldPath}: ${Math.round(input.length / 1024)} KB → ${Math.round(output.length / 1024)} KB`)
  if (!apply) continue

  const newPath = `players/${id}.jpg`
  const { error: uploadError } = await supabase.storage
    .from("avatars")
    .upload(newPath, output, { upsert: true, contentType: "image/jpeg", cacheControl: "31536000" })
  if (uploadError) {
    console.warn(`${id}: upload fallito (${uploadError.message})`)
    continue
  }
  const { data } = supabase.storage.from("avatars").getPublicUrl(newPath)
  const { error: updateError } = await supabase
    .from("profiles")
    .update({ avatar_url: `${data.publicUrl}?v=${Date.now()}` })
    .eq("id", id)
  if (updateError) {
    console.warn(`${id}: profilo non aggiornato (${updateError.message})`)
    continue
  }
  if (oldPath !== newPath) await supabase.storage.from("avatars").remove([oldPath])
}

console.log(
  `${profiles.length} avatar: ${Math.round(before / 1024)} KB → ${Math.round(after / 1024)} KB${apply ? "" : " (dry run, aggiungi --apply)"}`,
)
