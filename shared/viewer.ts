export interface ViewerLoadError {
  title: string;
  message: string;
  statusText: string;
}

export interface PreloadImageLike {
  onload: ((ev?: any) => void) | null;
  onerror: ((ev?: any) => void) | null;
  src: string;
}

export interface PreloadOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
  createImage?: () => PreloadImageLike;
}

/**
 * Classifies an album fetch failure into a user-facing title, message, and splash status.
 * Reserves "Project Missing" for resolved 404s; network and 5xx errors return "Unable to Load Album".
 */
export function classifyAlbumFetchFailure(
  status?: number,
  serverMessage?: string
): ViewerLoadError {
  if (status === 403) {
    const msg = serverMessage || "Please contact the studio to renew.";
    return {
      title: "Trial Expired",
      message: msg,
      statusText: `TRIAL EXPIRED: ${msg}`,
    };
  }
  if (status === 404) {
    return {
      title: "Project Missing",
      message: "This album could not be found or may have been removed.",
      statusText: "Terminal Error: Project unavailable or deleted.",
    };
  }
  if (typeof status === "number") {
    return {
      title: "Unable to Load Album",
      message: "Something went wrong while loading this album. Please try again.",
      statusText: "Server Error: Unable to load album.",
    };
  }
  return {
    title: "Unable to Load Album",
    message: "Could not reach the server. Please check your connection and try again.",
    statusText: "Network Error: Unable to reach server.",
  };
}

/**
 * Determines which top-level view state the flipbook viewer should render.
 * Loading always takes precedence over missing/error states.
 */
export function getViewerDisplayState(params: {
  loading: boolean;
  album: unknown;
}): "loading" | "error" | "ready" {
  if (params.loading) return "loading";
  if (!params.album) return "error";
  return "ready";
}

/**
 * Pre-warms initial images with a bounded timeout and AbortSignal cleanup
 * so a stalled image cannot leave the viewer spinner stuck indefinitely.
 */
export function preloadImagesWithTimeout(
  urls: string[],
  options: PreloadOptions = {}
): Promise<void> {
  const {
    timeoutMs = 6000,
    signal,
    createImage = () => new Image(),
  } = options;

  if (urls.length === 0 || signal?.aborted) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    let settled = false;
    let remaining = urls.length;
    const images: PreloadImageLike[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;

    const cleanup = () => {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      if (signal) {
        signal.removeEventListener("abort", finish);
      }
      for (const img of images) {
        img.onload = null;
        img.onerror = null;
      }
    };

    const finish = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    const onOneDone = () => {
      remaining -= 1;
      if (remaining <= 0) {
        finish();
      }
    };

    if (signal) {
      signal.addEventListener("abort", finish, { once: true });
    }

    timer = setTimeout(finish, timeoutMs);

    for (const url of urls) {
      const img = createImage();
      images.push(img);
      img.onload = onOneDone;
      img.onerror = onOneDone;
      img.src = url;
    }
  });
}
