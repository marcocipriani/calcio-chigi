import { describe, expect, it } from "vitest"
import { avatarCrop } from "./avatar"

describe("avatarCrop", () => {
  it("ritaglia il quadrato centrale e lo porta a 256 px", () => {
    expect(avatarCrop(3000, 4000)).toEqual({ sx: 0, sy: 500, side: 3000, size: 256 })
    expect(avatarCrop(4000, 3000)).toEqual({ sx: 500, sy: 0, side: 3000, size: 256 })
  })

  it("un panorama non supera 256 px su nessun lato", () => {
    expect(avatarCrop(6000, 300).size).toBe(256)
  })

  it("non ingrandisce le immagini piccole", () => {
    expect(avatarCrop(200, 300)).toEqual({ sx: 0, sy: 50, side: 200, size: 200 })
  })
})
