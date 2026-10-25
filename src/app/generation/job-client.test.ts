import { afterEach, describe, expect, it, vi } from "vitest";
import { createGenerationOrder } from "./job-client";

afterEach(() => vi.unstubAllGlobals());

describe("generation photo submission", () => {
  it.each([0, 1, 3])("rejects %i photos without submitting an order", async (count) => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const files = Array.from({ length: count }, () => new File(["image"], "photo.png", { type: "image/png" }));
    await expect(createGenerationOrder(files)).rejects.toThrow("必须上传两张照片");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("submits the selected female styling plan", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ order: { id: "order" } }));
    vi.stubGlobal("fetch", fetchMock);
    await createGenerationOrder([
      new File(["head"], "head.png", { type: "image/png" }),
      new File(["full"], "full.png", { type: "image/png" })
    ], "female");
    const form = fetchMock.mock.calls[0][1].body as FormData;
    expect(form.get("stylingGender")).toBe("female");
  });

  it("submits both photo slots with their correct roles", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ order: { id: "order" } }));
    vi.stubGlobal("fetch", fetchMock);
    await createGenerationOrder([
      new File(["head"], "head.png", { type: "image/png" }),
      new File(["full"], "full.png", { type: "image/png" })
    ]);
    const form = fetchMock.mock.calls[0][1].body as FormData;
    expect((form.get("headshot") as File).name).toBe("head.png");
    expect((form.get("fullBody") as File).name).toBe("full.png");
    expect(form.get("stylingGender")).toBe("male");
    expect([...form.keys()]).toEqual(["headshot", "fullBody", "stylingGender"]);
  });
});
