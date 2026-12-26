import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import express from "express";
import { createServer, type Server } from "http";
import { selectionProjects, selectionPhotos, users } from "../shared/schema";

process.env.DATABASE_URL = "";
process.env.RAZORPAY_KEY_ID = "rzp_test_synthetic";
process.env.RAZORPAY_KEY_SECRET = "synthetic_secret";

const require = createRequire(import.meta.url);

interface FakeState {
  projects: any[];
  photos: any[];
  mutationCount: number;
}

/**
 * Minimal Drizzle-compatible in-memory stub for selectionProjects, selectionPhotos, and users.
 * Extracts equality filters from Drizzle SQL chunks where possible; for cleanupExpiredSelectionPreviews
 * (which checks previewsClearedAt IS NULL AND previewsExpireAt <= now), simulates clearing expired rows.
 */
function collectStrings(root: any): string[] {
  const seen = new WeakSet<object>();
  const out: string[] = [];
  const visit = (val: any) => {
    if (typeof val === "string") {
      out.push(val);
      return;
    }
    if (!val || typeof val !== "object") return;
    if (seen.has(val)) return;
    seen.add(val);
    if (Array.isArray(val)) {
      for (const item of val) visit(item);
      return;
    }
    for (const k of Object.keys(val)) {
      if (k === "table") continue;
      visit(val[k]);
    }
  };
  visit(root);
  return out;
}

function createFakeDb(state: FakeState) {
  function extractProjectIdFromWhere(whereArg: any): string | null {
    const strings = collectStrings(whereArg);
    for (const p of state.projects) {
      if (strings.includes(p.id)) return p.id;
    }
    return null;
  }

  function extractPhotoIdFromWhere(whereArg: any): string | null {
    const strings = collectStrings(whereArg);
    for (const ph of state.photos) {
      if (strings.includes(ph.id)) return ph.id;
    }
    return null;
  }

  return {
    select(fields?: any) {
      return {
        from(table: any) {
          let rows: any[] = [];
          if (table === selectionProjects) rows = [...state.projects];
          else if (table === selectionPhotos) rows = [...state.photos];
          else if (table === users) rows = [];

          const chain: any = {
            where(cond: any) {
              if (table === selectionProjects) {
                const pid = extractProjectIdFromWhere(cond);
                const isCleanupQuery = fields && "id" in fields && Object.keys(fields).length === 1;
                if (isCleanupQuery) {
                  const now = Date.now();
                  rows = rows.filter(
                    (p) =>
                      (!pid || p.id === pid) &&
                      !p.previewsClearedAt &&
                      p.previewsExpireAt &&
                      new Date(p.previewsExpireAt).getTime() <= now
                  );
                } else if (pid) {
                  rows = rows.filter((p) => p.id === pid);
                }
              } else if (table === selectionPhotos) {
                const phId = extractPhotoIdFromWhere(cond);
                const pid = extractProjectIdFromWhere(cond);
                if (phId) rows = rows.filter((ph) => ph.id === phId);
                if (pid) rows = rows.filter((ph) => ph.projectId === pid);
                if (collectStrings(cond).includes("is_selected") && !phId) {
                  rows = rows.filter((ph) => ph.isSelected === 1);
                }
              }
              return chain;
            },
            orderBy() {
              return Promise.resolve(rows);
            },
            limit(n: number) {
              return Promise.resolve(rows.slice(0, n));
            },
            then(resolve: any, reject: any) {
              return Promise.resolve(rows).then(resolve, reject);
            },
          };
          return chain;
        },
      };
    },
    update(table: any) {
      return {
        set(updates: Record<string, any>) {
          return {
            where(cond: any) {
              const applyUpdate = () => {
                state.mutationCount += 1;
                const updated: any[] = [];
                if (table === selectionProjects) {
                  const pid = extractProjectIdFromWhere(cond);
                  for (const p of state.projects) {
                    if (!pid || p.id === pid) {
                      Object.assign(p, updates);
                      updated.push({ ...p });
                    }
                  }
                } else if (table === selectionPhotos) {
                  const phId = extractPhotoIdFromWhere(cond);
                  const pid = extractProjectIdFromWhere(cond);
                  for (const ph of state.photos) {
                    if ((phId && ph.id === phId) || (!phId && pid && ph.projectId === pid)) {
                      Object.assign(ph, updates);
                      updated.push({ ...ph });
                    }
                  }
                }
                return updated;
              };
              return {
                returning() {
                  return Promise.resolve(applyUpdate());
                },
                then(resolve: any, reject: any) {
                  return Promise.resolve(applyUpdate()).then(resolve, reject);
                },
              };
            },
          };
        },
      };
    },
  };
}

describe("Express public selection PATCH & finalize routes (stubbed DB)", () => {
  let server: Server;
  let baseUrl = "";
  const state: FakeState = {
    projects: [],
    photos: [],
    mutationCount: 0,
  };

  before(async () => {
    const dbPath = require.resolve("./db");
    const dbMod = require(dbPath);
    const fakeDb = createFakeDb(state);
    require.cache[dbPath]!.exports = { ...dbMod, getDb: () => fakeDb };

    const { registerRoutes } = require("./routes");
    const app = express();
    app.use(express.json());
    app.use((req: any, _res, next) => {
      req.isAuthenticated = () => false;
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

  const resetState = (projectOverrides: Partial<any> = {}, photoOverrides: Partial<any> = {}) => {
    state.projects = [
      {
        id: "sel-1",
        userId: "owner-1",
        title: "Test Wedding Selection",
        clientName: "Aarav",
        pinCode: "1234",
        maxSelections: 5,
        status: "active",
        finalizedAt: null,
        previewsExpireAt: new Date(Date.now() + 5 * 86400000),
        previewsClearedAt: null,
        ...projectOverrides,
      },
    ];
    state.photos = [
      {
        id: "ph-1",
        projectId: "sel-1",
        folderName: "Ceremony",
        originalFilename: "IMG_001.JPG",
        filePath: "/preview/1.jpg",
        isSelected: 0,
        clientNote: null,
        orderIndex: 0,
        createdAt: new Date(),
        ...photoOverrides,
      },
    ];
    state.mutationCount = 0;
  };

  it("allows active gallery with valid PIN to PATCH photo and finalize", async () => {
    resetState();

    const patchRes = await fetch(`${baseUrl}/api/public/selection/sel-1/photos/ph-1`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isSelected: true, clientNote: "Retouch", pin: "1234" }),
    });
    assert.equal(patchRes.status, 200);
    const updatedPhoto = await patchRes.json();
    assert.equal(updatedPhoto.isSelected, 1);
    assert.equal(updatedPhoto.clientNote, "Retouch");

    const finRes = await fetch(`${baseUrl}/api/public/selection/sel-1/finalize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin: "1234" }),
    });
    assert.equal(finRes.status, 200);
    const finBody = await finRes.json();
    assert.equal(finBody.success, true);
    assert.equal(finBody.project.status, "finalized");
  });

  it("rejects wrong PIN on PATCH and finalize with 403 without mutating", async () => {
    resetState();

    const patchRes = await fetch(`${baseUrl}/api/public/selection/sel-1/photos/ph-1`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isSelected: true, pin: "0000" }),
    });
    assert.equal(patchRes.status, 403);
    assert.equal(state.mutationCount, 0);
    assert.equal(state.photos[0].isSelected, 0);

    const finRes = await fetch(`${baseUrl}/api/public/selection/sel-1/finalize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin: "0000" }),
    });
    assert.equal(finRes.status, 403);
    assert.equal(state.mutationCount, 0);
    assert.equal(state.projects[0].status, "active");
  });

  it("rejects expired gallery on PATCH and finalize with 410 without mutating photo/status", async () => {
    resetState({
      pinCode: null,
      previewsExpireAt: new Date(Date.now() - 86400000),
      previewsClearedAt: new Date(Date.now() - 3600000),
    });

    const patchRes = await fetch(`${baseUrl}/api/public/selection/sel-1/photos/ph-1`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isSelected: true }),
    });
    assert.equal(patchRes.status, 410);
    assert.equal(state.mutationCount, 0);
    assert.equal(state.photos[0].isSelected, 0);

    const finRes = await fetch(`${baseUrl}/api/public/selection/sel-1/finalize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(finRes.status, 410);
    assert.equal(state.mutationCount, 0);
    assert.equal(state.projects[0].status, "active");
  });

  it("rejects finalized gallery on PATCH and finalize with 409 without mutating", async () => {
    resetState(
      { pinCode: null, status: "finalized", finalizedAt: new Date() },
      { isSelected: 1 }
    );

    const patchRes = await fetch(`${baseUrl}/api/public/selection/sel-1/photos/ph-1`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isSelected: false }),
    });
    assert.equal(patchRes.status, 409);
    assert.equal(state.mutationCount, 0);
    assert.equal(state.photos[0].isSelected, 1);

    const finRes = await fetch(`${baseUrl}/api/public/selection/sel-1/finalize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(finRes.status, 409);
    assert.equal(state.mutationCount, 0);
  });

  it("allows reopened gallery (status active, previewsClearedAt null, extended expiry) to PATCH and finalize", async () => {
    resetState({
      pinCode: null,
      status: "active",
      finalizedAt: null,
      previewsClearedAt: null,
      previewsExpireAt: new Date(Date.now() + 7 * 86400000),
    });

    const patchRes = await fetch(`${baseUrl}/api/public/selection/sel-1/photos/ph-1`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isSelected: true }),
    });
    assert.equal(patchRes.status, 200);

    const finRes = await fetch(`${baseUrl}/api/public/selection/sel-1/finalize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(finRes.status, 200);
    assert.equal(state.projects[0].status, "finalized");
  });
});
