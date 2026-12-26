import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getPublicSelectionMutationError, isSelectionProjectExpired } from "./selection";

describe("isSelectionProjectExpired", () => {
  const now = new Date("2026-12-26T12:00:00.000Z");

  it("returns false for active project with future previewsExpireAt", () => {
    assert.equal(
      isSelectionProjectExpired(
        {
          previewsClearedAt: null,
          previewsExpireAt: "2026-12-27T12:00:00.000Z",
        },
        now
      ),
      false
    );
  });

  it("returns true when previewsExpireAt is in the past or equal to now", () => {
    assert.equal(
      isSelectionProjectExpired(
        {
          previewsClearedAt: null,
          previewsExpireAt: "2026-12-26T11:59:59.000Z",
        },
        now
      ),
      true
    );
    assert.equal(
      isSelectionProjectExpired(
        {
          previewsClearedAt: null,
          previewsExpireAt: now,
        },
        now
      ),
      true
    );
  });

  it("returns true when previewsClearedAt is set even if previewsExpireAt is in the future", () => {
    assert.equal(
      isSelectionProjectExpired(
        {
          previewsClearedAt: "2026-12-25T10:00:00.000Z",
          previewsExpireAt: "2026-12-30T12:00:00.000Z",
        },
        now
      ),
      true
    );
  });

  it("returns true when server explicitly flags isExpired", () => {
    assert.equal(isSelectionProjectExpired({ isExpired: true }, now), true);
  });

  it("returns false for null/undefined project", () => {
    assert.equal(isSelectionProjectExpired(null, now), false);
    assert.equal(isSelectionProjectExpired(undefined, now), false);
  });
});

describe("getPublicSelectionMutationError", () => {
  const now = new Date("2026-12-26T12:00:00.000Z");
  const finalizedMessage = "This selection has already been finalized.";

  it("allows active non-expired gallery with matching PIN or no PIN", () => {
    assert.equal(
      getPublicSelectionMutationError(
        {
          pinCode: null,
          status: "active",
          previewsClearedAt: null,
          previewsExpireAt: "2026-12-28T12:00:00.000Z",
        },
        undefined,
        { finalizedMessage, now }
      ),
      null
    );
    assert.equal(
      getPublicSelectionMutationError(
        {
          pinCode: "1234",
          status: "active",
          previewsClearedAt: null,
          previewsExpireAt: "2026-12-28T12:00:00.000Z",
        },
        " 1234 ",
        { finalizedMessage, now }
      ),
      null
    );
  });

  it("allows reopened gallery when status is reset to active and previewsExpireAt is extended", () => {
    assert.equal(
      getPublicSelectionMutationError(
        {
          pinCode: null,
          status: "active",
          previewsClearedAt: null,
          previewsExpireAt: "2027-01-02T12:00:00.000Z",
        },
        undefined,
        { finalizedMessage, now }
      ),
      null
    );
  });

  it("rejects with 403 when PIN is invalid", () => {
    const err = getPublicSelectionMutationError(
      {
        pinCode: "1234",
        status: "active",
        previewsClearedAt: null,
        previewsExpireAt: "2026-12-28T12:00:00.000Z",
      },
      "0000",
      { finalizedMessage, now }
    );
    assert.deepEqual(err, { status: 403, error: "Invalid PIN" });
  });

  it("rejects with 409 when project is finalized even if expired", () => {
    const err = getPublicSelectionMutationError(
      {
        pinCode: null,
        status: "finalized",
        previewsClearedAt: "2026-12-25T10:00:00.000Z",
        previewsExpireAt: "2026-12-20T12:00:00.000Z",
      },
      undefined,
      { finalizedMessage, now }
    );
    assert.deepEqual(err, { status: 409, error: finalizedMessage });
  });

  it("rejects with 410 when active project has expired", () => {
    const err = getPublicSelectionMutationError(
      {
        pinCode: null,
        status: "active",
        previewsClearedAt: null,
        previewsExpireAt: "2026-12-25T12:00:00.000Z",
      },
      undefined,
      { finalizedMessage, now }
    );
    assert.equal(err?.status, 410);
  });
});
