import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createServer, type Server } from "http";

// Ensure MemStorage is used and no database/dotenv is touched
process.env.DATABASE_URL = "";
process.env.RAZORPAY_KEY_ID = "rzp_test_synthetic";
process.env.RAZORPAY_KEY_SECRET = "synthetic_secret";

describe("Express album & plan-limit routes (isolated MemStorage)", () => {
  let server: Server;
  let baseUrl = "";
  let currentUser: any = null;
  let storage: any;

  before(async () => {
    const [{ registerRoutes }, storageMod] = await Promise.all([
      import("./routes"),
      import("./storage"),
    ]);
    storage = storageMod.storage;

    const app = express();
    app.use(express.json());

    // Synthetic auth shim for isolated route testing
    app.use((req: any, _res, next) => {
      req.isAuthenticated = () => Boolean(currentUser);
      req.user = currentUser;
      req.session = {};
      next();
    });

    server = createServer(app);
    registerRoutes(server, app);

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => {
        const addr = server.address() as any;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("enforces 1 free trial album and rejects 2nd album with 403 No credits remaining", async () => {
    const freeUser = await storage.createUser({
      email: "free-trial@example.test",
      name: "Free Studio",
      plan: "free",
      credits: 1,
      isVerified: 1,
      role: "user",
    } as any);
    await storage.updateSettings(freeUser.id, { businessName: "Free Studio Test" } as any);
    currentUser = freeUser;

    const firstRes = await fetch(`${baseUrl}/api/albums`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Trial Wedding", date: "2026-12-26", theme: "royal" }),
    });
    assert.equal(firstRes.status, 200);
    const firstAlbum = await firstRes.json();
    assert.ok(firstAlbum.id);
    assert.ok(firstAlbum.expiresAt, "Free trial album should have 7-day expiresAt");

    const updatedUser = await storage.getUser(freeUser.id);
    assert.equal(updatedUser?.credits, 0);
    currentUser = updatedUser;

    const secondRes = await fetch(`${baseUrl}/api/albums`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Second Wedding", date: "2026-12-26", theme: "royal" }),
    });
    assert.equal(secondRes.status, 403);
    const errBody = await secondRes.json();
    assert.equal(errBody.error, "No credits remaining");
  });

  it("assigns distinct user IDs and keeps album and daily-limit state independent across users", async () => {
    const userA = await storage.createUser({
      email: "user-a@example.test",
      name: "Studio A",
      plan: "free",
      credits: 1,
      isVerified: 1,
      role: "user",
    } as any);
    const userB = await storage.createUser({
      email: "user-b@example.test",
      name: "Studio B",
      plan: "pro",
      credits: 0,
      isVerified: 1,
      role: "user",
      subscriptionExpiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    } as any);

    assert.notEqual(userA.id, userB.id);
    await storage.updateSettings(userA.id, { businessName: "Studio A Test" } as any);
    await storage.updateSettings(userB.id, { businessName: "Studio B Test" } as any);

    currentUser = userA;
    const aRes = await fetch(`${baseUrl}/api/albums`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "User A Album", date: "2026-12-26", theme: "royal" }),
    });
    assert.equal(aRes.status, 200);

    const aAlbums = await storage.getAlbumsByUser(userA.id);
    const bAlbumsBefore = await storage.getAlbumsByUser(userB.id);
    assert.equal(aAlbums.length, 1);
    assert.equal(bAlbumsBefore.length, 0);

    currentUser = userB;
    for (let i = 1; i <= 3; i++) {
      const res = await fetch(`${baseUrl}/api/albums`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: `User B Album ${i}`, date: "2026-12-26", theme: "royal" }),
      });
      assert.equal(res.status, 200, `User B album ${i} should not be affected by User A's album`);
    }
  });

  it("enforces 3-album/day cap on Studio Monthly (pro) plan with 429 on 4th album", async () => {
    const futureExpiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    const proUser = await storage.createUser({
      email: "pro-studio@example.test",
      name: "Pro Studio",
      plan: "pro",
      credits: 0,
      isVerified: 1,
      role: "user",
      subscriptionExpiresAt: futureExpiry,
    } as any);
    await storage.updateSettings(proUser.id, { businessName: "Pro Studio Test" } as any);
    currentUser = proUser;

    for (let i = 1; i <= 3; i++) {
      const res = await fetch(`${baseUrl}/api/albums`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: `Pro Album ${i}`, date: "2026-12-26", theme: "royal" }),
      });
      assert.equal(res.status, 200, `Album ${i} should succeed`);
    }

    const fourthRes = await fetch(`${baseUrl}/api/albums`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Pro Album 4", date: "2026-12-26", theme: "royal" }),
    });
    assert.equal(fourthRes.status, 429);
    const errBody = await fourthRes.json();
    assert.equal(errBody.error, "Daily limit reached");
  });

  it("returns 404 for missing album, 403 for expired trial album, and 200 for active album", async () => {
    currentUser = null;

    const missingRes = await fetch(`${baseUrl}/api/albums/non-existent-id`);
    assert.equal(missingRes.status, 404);

    const owner = await storage.createUser({
      email: "viewer-owner@example.test",
      name: "Viewer Owner",
      plan: "free",
      credits: 1,
      isVerified: 1,
      role: "user",
    } as any);

    const expiredAlbum = await storage.createAlbum({
      userId: owner.id,
      title: "Expired Trial",
      date: "2026-12-01",
      theme: "royal",
      expiresAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
    } as any);

    const expiredRes = await fetch(`${baseUrl}/api/albums/${expiredAlbum.id}`);
    assert.equal(expiredRes.status, 403);
    const expiredBody = await expiredRes.json();
    assert.equal(expiredBody.error, "Trial Expired");

    const activeAlbum = await storage.createAlbum({
      userId: owner.id,
      title: "Active Album",
      date: "2026-12-26",
      theme: "royal",
      expiresAt: null,
    } as any);

    const activeRes = await fetch(`${baseUrl}/api/albums/${activeAlbum.id}`);
    assert.equal(activeRes.status, 200);
    const activeBody = await activeRes.json();
    assert.equal(activeBody.title, "Active Album");
  });

  it("replaces media in place only for its album owner", async () => {
    const owner = await storage.createUser({ email: "replace-owner@example.test", name: "Owner", role: "user", plan: "free", credits: 1, isVerified: 1 } as any);
    const outsider = await storage.createUser({ email: "replace-outsider@example.test", name: "Other", role: "user", plan: "free", credits: 1, isVerified: 1 } as any);
    currentUser = owner;
    const album = await storage.createAlbum({ userId: owner.id, title: "Replacement test", date: "2026-12-30", theme: "royal", expiresAt: null } as any);
    const sheet = await storage.createFile({ albumId: album.id, filePath: "https://example.test/old.jpg", fileType: "sheet", orderIndex: 2 });
    const clip = await storage.createFile({ albumId: album.id, filePath: "https://example.test/old.mp4", fileType: "video", orderIndex: 5 });
    const patch = (id: string, filePath: string) => fetch(baseUrl + "/api/files/" + id, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ filePath }) });
    currentUser = null;
    assert.equal((await patch(sheet.id, "https://example.test/denied.jpg")).status, 401);
    currentUser = outsider;
    assert.equal((await patch(clip.id, "https://example.test/denied.mp4")).status, 403);
    assert.equal((await storage.getFile(clip.id)).filePath, clip.filePath);
    currentUser = owner;
    for (const [original, url] of [[sheet, "https://example.test/new.jpg"], [clip, "https://example.test/new.mp4"]] as const) {
      const response = await patch(original.id, url);
      assert.equal(response.status, 200);
      const updated = await response.json();
      assert.equal(updated.id, original.id);
      assert.equal(updated.albumId, album.id);
      assert.equal(updated.fileType, original.fileType);
      assert.equal(updated.orderIndex, original.orderIndex);
      assert.equal(updated.filePath, url);
    }
  });
});
