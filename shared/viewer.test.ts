import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  classifyAlbumFetchFailure,
  getViewerDisplayState,
  preloadImagesWithTimeout,
  type PreloadImageLike,
} from "./viewer";

describe("getViewerDisplayState", () => {
  it("shows loading state even when album is null while loading is true", () => {
    assert.equal(getViewerDisplayState({ loading: true, album: null }), "loading");
  });

  it("shows error state only when loading is false and album is null", () => {
    assert.equal(getViewerDisplayState({ loading: false, album: null }), "error");
  });

  it("shows ready state when loading is false and album is present", () => {
    assert.equal(getViewerDisplayState({ loading: false, album: { id: "a1" } }), "ready");
  });
});

describe("classifyAlbumFetchFailure", () => {
  it("reserves Project Missing for 404 responses", () => {
    const res = classifyAlbumFetchFailure(404);
    assert.equal(res.title, "Project Missing");
  });

  it("classifies 403 as Trial Expired with server message", () => {
    const res = classifyAlbumFetchFailure(403, "Expired 2 days ago.");
    assert.equal(res.title, "Trial Expired");
    assert.equal(res.message, "Expired 2 days ago.");
  });

  it("classifies 500 and network errors as Unable to Load Album, not Project Missing", () => {
    const serverErr = classifyAlbumFetchFailure(500);
    assert.equal(serverErr.title, "Unable to Load Album");

    const networkErr = classifyAlbumFetchFailure(undefined);
    assert.equal(networkErr.title, "Unable to Load Album");
    assert.match(networkErr.message, /connection/i);
  });
});

describe("preloadImagesWithTimeout", () => {
  it("resolves immediately when urls list is empty", async () => {
    await preloadImagesWithTimeout([]);
  });

  it("resolves and cleans up handlers when all images load or error", async () => {
    const created: PreloadImageLike[] = [];
    const done = preloadImagesWithTimeout(["https://example.com/1.jpg", "https://example.com/2.jpg"], {
      timeoutMs: 5000,
      createImage: () => {
        const img: PreloadImageLike = { onload: null, onerror: null, src: "" };
        created.push(img);
        return img;
      },
    });

    assert.equal(created.length, 2);
    created[0].onload?.();
    created[1].onerror?.();
    await done;

    assert.equal(created[0].onload, null);
    assert.equal(created[0].onerror, null);
    assert.equal(created[1].onload, null);
    assert.equal(created[1].onerror, null);
  });

  it("resolves when a stalled image hits the timeout and detaches handlers", async () => {
    const created: PreloadImageLike[] = [];
    await preloadImagesWithTimeout(["https://example.com/stalled.jpg"], {
      timeoutMs: 25,
      createImage: () => {
        const img: PreloadImageLike = { onload: null, onerror: null, src: "" };
        created.push(img);
        return img;
      },
    });

    assert.equal(created.length, 1);
    assert.equal(created[0].onload, null);
    assert.equal(created[0].onerror, null);
  });

  it("resolves and cleans up immediately when AbortSignal aborts", async () => {
    const controller = new AbortController();
    const created: PreloadImageLike[] = [];
    const done = preloadImagesWithTimeout(["https://example.com/slow.jpg"], {
      timeoutMs: 5000,
      signal: controller.signal,
      createImage: () => {
        const img: PreloadImageLike = { onload: null, onerror: null, src: "" };
        created.push(img);
        return img;
      },
    });

    controller.abort();
    await done;

    assert.equal(created[0].onload, null);
    assert.equal(created[0].onerror, null);
  });
});
