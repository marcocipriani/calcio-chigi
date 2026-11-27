import { describe, expect, it } from "vitest"
import { avatarScale } from "./avatar"

describe("avatarScale", () => {
  it("porta il lato corto a 256 px", () => {
    expect(avatarScale(3000, 4000) * 3000).toBe(256)
    expect(avatarScale(4000, 3000) * 3000).toBe(256)
  })

  it("non ingrandisce le immagini piccole", () => {
    expect(avatarScale(200, 300)).toBe(1)
  })
})
