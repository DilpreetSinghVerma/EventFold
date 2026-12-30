import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildEditableSpreads, buildMediaOrders, replaceAlbumMedia, validateReplacement, type AlbumMedia } from './album-media';

const asset = (id: string, fileType: string, orderIndex: number): AlbumMedia => ({ id, fileType, orderIndex, filePath: 'https://example.test/' + id });
describe('Album media editor', () => {
  it('keeps a video attached to the same sheet and side after reorder', () => {
    const first = asset('s1', 'sheet', 0), second = asset('s2', 'sheet', 1);
    const left = asset('v1', 'video', 0), right = asset('v2', 'video', 3);
    const spreads = buildEditableSpreads([second, right, left, first]);
    assert.deepEqual(spreads.map(s => [s.id, s.videos.map(v => v.id)]), [['s1', ['v1']], ['s2', ['v2']]]);
    assert.deepEqual(buildMediaOrders([spreads[1], spreads[0]]), [
      { id: 's2', orderIndex: 0 }, { id: 'v2', orderIndex: 1 },
      { id: 's1', orderIndex: 1 }, { id: 'v1', orderIndex: 2 },
    ]);
  });
  it('validates media type and video size before upload', () => {
    assert.ok(validateReplacement('video', { type: 'image/jpeg', size: 10 }));
    assert.ok(validateReplacement('video', { type: 'video/mp4', size: 16 * 1024 * 1024 }));
    assert.ok(validateReplacement('sheet', { type: 'image/svg+xml', size: 10 }));
    assert.equal(validateReplacement('sheet', { type: 'image/jpeg', size: 10 }), null);
    assert.equal(validateReplacement('video', { type: 'video/mp4', size: 10 }), null);
  });
  it('uploads then patches only the existing media URL', async () => {
    for (const kind of ['sheet', 'video']) {
      const old = asset('original', kind, 3);
      const file = new File(['test'], kind === 'video' ? 'clip.mp4' : 'sheet.jpg', { type: kind === 'video' ? 'video/mp4' : 'image/jpeg' });
      const requests: [string, RequestInit | undefined][] = [];
      const newUrl = 'https://example.test/replacement';
      const mock: typeof fetch = async (input, init) => {
        requests.push([String(input), init]);
        if (requests.length === 1) return Response.json({ uploadUrl: 'https://example.test/upload', finalUrl: newUrl });
        if (requests.length === 2) return new Response(null, { status: 200 });
        return Response.json({ ...old, filePath: newUrl });
      };
      const result = await replaceAlbumMedia(old, file, mock);
      assert.equal(result.id, old.id);
      assert.equal(result.orderIndex, 3);
      assert.deepEqual(requests.map(([url, init]) => [url, init?.method]), [
        ['/api/s3-presigned-url', 'POST'], ['https://example.test/upload', 'PUT'], ['/api/files/original', 'PATCH'],
      ]);
      assert.deepEqual(JSON.parse(String(requests[2][1]?.body)), { filePath: newUrl });
    }
  });
  it('never patches an existing file if the new upload fails', async () => {
    let calls = 0;
    const file = new File(['clip'], 'clip.mp4', { type: 'video/mp4' });
    const mock: typeof fetch = async () => ++calls === 1
      ? Response.json({ uploadUrl: 'https://example.test/upload', finalUrl: 'https://example.test/new' })
      : new Response(null, { status: 500 });
    await assert.rejects(replaceAlbumMedia(asset('v', 'video', 0), file, mock), /Upload failed/);
    assert.equal(calls, 2);
  });
});
