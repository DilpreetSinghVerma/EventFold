// Album media preserves file IDs and the viewer's existing page-index convention.
export interface AlbumMedia {
  id: string;
  filePath: string;
  fileType: string;
  orderIndex: number;
}
export interface EditableSpread extends AlbumMedia {
  videos: AlbumMedia[];
}

export function buildEditableSpreads(media: AlbumMedia[]): EditableSpread[] {
  const sheets = media.filter(f => f.fileType === 'sheet').sort((a, b) => a.orderIndex - b.orderIndex);
  const videos = media.filter(f => f.fileType === 'video');
  return sheets.map((sheet, index) => ({
    ...sheet,
    videos: videos.filter(video => Math.floor(video.orderIndex / 2) === index),
  }));
}

export function buildMediaOrders(spreads: EditableSpread[]) {
  return spreads.flatMap((sheet, index) => [
    { id: sheet.id, orderIndex: index },
    ...sheet.videos.map(video => ({ id: video.id, orderIndex: index * 2 + (video.orderIndex % 2) })),
  ]);
}

export function validateReplacement(type: string, file: Pick<File, 'type' | 'size'>): string | null {
  if (!file.size) return 'Choose a non-empty media file.';
  if (type === 'video') {
    if (!file.type.startsWith('video/')) return 'Choose a video file.';
    if (file.size > 15 * 1024 * 1024) return 'Videos must be under 15 MB.';
    return null;
  }
  if (type === 'sheet' && file.type.startsWith('image/') && file.type !== 'image/svg+xml') return null;
  return 'Choose a raster image for the sheet.';
}

export async function replaceAlbumMedia(target: AlbumMedia, file: File, request: typeof fetch = fetch): Promise<AlbumMedia> {
  const validation = validateReplacement(target.fileType, file);
  if (validation) throw new Error(validation);
  const signature = await request('/api/s3-presigned-url', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ folder: 'albums', contentType: file.type }),
  });
  if (!signature.ok) throw new Error('Unable to prepare the upload. The existing media is unchanged.');
  const { uploadUrl, finalUrl } = await signature.json();
  if (typeof uploadUrl !== 'string' || typeof finalUrl !== 'string') throw new Error('Invalid upload response.');
  const upload = await request(uploadUrl, { method: 'PUT', body: file, headers: { 'Content-Type': file.type } });
  if (!upload.ok) throw new Error('Upload failed. The existing media is unchanged.');
  const update = await request('/api/files/' + encodeURIComponent(target.id), {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filePath: finalUrl }),
  });
  if (!update.ok) throw new Error('Unable to link the replacement. Refresh the editor before retrying.');
  const updated: AlbumMedia = await update.json();
  if (updated.id !== target.id || updated.fileType !== target.fileType || updated.filePath !== finalUrl) {
    throw new Error('Unexpected save result. Refresh the editor before retrying.');
  }
  return updated;
}
