export interface SelectionExpiryLike {
  previewsClearedAt?: Date | string | null;
  previewsExpireAt?: Date | string | null;
  isExpired?: boolean;
}

export interface SelectionMutationProject extends SelectionExpiryLike {
  pinCode?: string | null;
  status?: string | null;
}

/**
 * Determines whether a photo-selection gallery's active window has expired,
 * either because previews were already cleared or the expiration timestamp passed.
 */
export function isSelectionProjectExpired(
  project: SelectionExpiryLike | null | undefined,
  now: Date = new Date()
): boolean {
  if (!project) return false;
  if (project.isExpired) return true;
  if (project.previewsClearedAt) return true;
  if (project.previewsExpireAt && new Date(project.previewsExpireAt).getTime() <= now.getTime()) {
    return true;
  }
  return false;
}

/**
 * Validates whether a public client mutation (photo toggle/note or finalize)
 * is permitted for a selection project, preserving PIN, finalized, and expiry rules.
 */
export function getPublicSelectionMutationError(
  project: SelectionMutationProject,
  providedPin: string | undefined,
  options: { finalizedMessage: string; now?: Date }
): { status: 403 | 409 | 410; error: string } | null {
  if (project.pinCode && String(providedPin || "").trim() !== project.pinCode) {
    return { status: 403, error: "Invalid PIN" };
  }
  if (project.status === "finalized") {
    return { status: 409, error: options.finalizedMessage };
  }
  if (isSelectionProjectExpired(project, options.now)) {
    return {
      status: 410,
      error: "This photo selection window has expired. Contact your studio if you need to reopen it.",
    };
  }
  return null;
}
