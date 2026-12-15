import { S3Client, PutObjectCommand, ListObjectsV2Command, DeleteObjectsCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { v4 as uuidv4 } from "uuid";
import crypto from "crypto";

const accountId = process.env.R2_ACCOUNT_ID;
const accessKeyId = process.env.R2_ACCESS_KEY_ID;
const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
const bucketName = process.env.R2_BUCKET_NAME;
export const publicUrl = process.env.R2_PUBLIC_URL?.replace(/\/$/, "");

if (!accountId || !accessKeyId || !secretAccessKey || !bucketName || !publicUrl) {
  console.warn("⚠️ Missing Cloudflare R2 environment variables. Uploads to R2 will fail.");
}

export const s3Client = new S3Client({
  region: "auto",
  endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: accessKeyId || "",
    secretAccessKey: secretAccessKey || "",
  },
});

// Optional dedicated R2 account/bucket for Photo Selection previews (saves primary R2 storage)
const selAccountId = process.env.SELECTION_R2_ACCOUNT_ID;
const selAccessKeyId = process.env.SELECTION_R2_ACCESS_KEY_ID;
const selSecretAccessKey = process.env.SELECTION_R2_SECRET_ACCESS_KEY;
const selBucketName = process.env.SELECTION_R2_BUCKET_NAME;
export const selectionPublicUrl = process.env.SELECTION_R2_PUBLIC_URL?.replace(/\/$/, "");

const hasSelectionR2 = Boolean(
  selAccountId && selAccessKeyId && selSecretAccessKey && selBucketName && selectionPublicUrl
);

const selectionS3Client = hasSelectionR2
  ? new S3Client({
      region: "auto",
      endpoint: `https://${selAccountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: selAccessKeyId || "",
        secretAccessKey: selSecretAccessKey || "",
      },
    })
  : null;

/**
 * Generate a pre-signed URL for direct browser-to-R2 uploads.
 * @param folder The folder path (e.g. 'albums', 'eventfold_brand')
 * @param contentType The MIME type of the file (e.g. 'image/jpeg')
 * @returns The presigned URL and the final public URL of the object
 */
export async function generatePresignedUrl(folder: string, contentType: string) {
  const fileExtension = contentType.split("/")[1] || "bin";
  // Generate a random string instead of UUID to keep URLs short like Cloudinary
  const randomId = crypto.randomBytes(8).toString("hex");
  const key = `${folder}/${randomId}.${fileExtension}`;

  const useSelectionR2 = folder.startsWith("selection/") && hasSelectionR2 && selectionS3Client;
  const targetClient = useSelectionR2 ? selectionS3Client! : s3Client;
  const targetBucket = useSelectionR2 ? selBucketName : bucketName;
  const targetPublicUrl = useSelectionR2 ? selectionPublicUrl : publicUrl;

  const command = new PutObjectCommand({
    Bucket: targetBucket,
    Key: key,
    ContentType: contentType,
  });

  const uploadUrl = await getSignedUrl(targetClient, command, { expiresIn: 3600 });
  const finalUrl = `${targetPublicUrl}/${key}`;

  return { uploadUrl, finalUrl, key };
}

/**
 * Upload a buffer directly to R2 from the server.
 */
export async function uploadBufferToR2(buffer: Buffer, folder: string, contentType: string) {
  const fileExtension = contentType.split("/")[1] || "bin";
  const randomId = crypto.randomBytes(8).toString("hex");
  const key = `${folder}/${randomId}.${fileExtension}`;

  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: key,
    Body: buffer,
    ContentType: contentType,
  });

  await s3Client.send(command);
  return `${publicUrl}/${key}`;
}

/**
 * List all objects in the R2 bucket and compute storage statistics.
 */
export async function listR2BucketStats() {
  let totalSize = 0;
  let totalObjects = 0;
  const folderStats: Record<string, { count: number; size: number }> = {};
  let continuationToken: string | undefined;

  do {
    const listCommand = new ListObjectsV2Command({
      Bucket: bucketName,
      ContinuationToken: continuationToken,
      MaxKeys: 1000,
    });

    const response = await s3Client.send(listCommand);
    const contents = response.Contents || [];

    for (const obj of contents) {
      const size = obj.Size || 0;
      totalSize += size;
      totalObjects++;

      // Extract folder name (e.g. "albums" from "albums/abc123.jpeg")
      const folder = obj.Key?.split("/")[0] || "root";
      if (!folderStats[folder]) {
        folderStats[folder] = { count: 0, size: 0 };
      }
      folderStats[folder].count++;
      folderStats[folder].size += size;
    }

    continuationToken = response.IsTruncated ? response.NextContinuationToken : undefined;
  } while (continuationToken);

  return { totalSize, totalObjects, folderStats };
}

export function extractR2KeyFromUrl(fileUrl: string): string | null {
  if (!fileUrl || !publicUrl) return null;
  const prefix = `${publicUrl}/`;
  if (!fileUrl.startsWith(prefix)) return null;
  const key = fileUrl.slice(prefix.length).trim();
  return key.length > 0 ? key : null;
}

/**
 * Delete up to thousands of objects from Cloudflare R2 in batches of 1000.
 */
export async function deleteObjectsFromR2(
  keys: string[],
  client: S3Client = s3Client,
  targetBucket: string | undefined = bucketName
): Promise<number> {
  if (!targetBucket) return 0;
  const uniqueKeys = Array.from(new Set(keys.map((k) => k.trim()).filter(Boolean)));
  if (uniqueKeys.length === 0) return 0;

  let deleted = 0;
  for (let i = 0; i < uniqueKeys.length; i += 1000) {
    const batch = uniqueKeys.slice(i, i + 1000);
    await client.send(
      new DeleteObjectsCommand({
        Bucket: targetBucket,
        Delete: {
          Objects: batch.map((Key) => ({ Key })),
          Quiet: true,
        },
      })
    );
    deleted += batch.length;
  }
  return deleted;
}

/**
 * Delete objects by public URL, automatically routing each URL to either
 * the dedicated Photo Selection R2 bucket or the primary R2 bucket.
 */
export async function deleteObjectsByUrlsFromR2(urls: string[]): Promise<number> {
  const mainKeys: string[] = [];
  const selectionKeys: string[] = [];

  for (const fileUrl of urls) {
    if (!fileUrl) continue;
    if (selectionPublicUrl && fileUrl.startsWith(`${selectionPublicUrl}/`)) {
      const k = fileUrl.slice(selectionPublicUrl.length + 1).trim();
      if (k) selectionKeys.push(k);
    } else if (publicUrl && fileUrl.startsWith(`${publicUrl}/`)) {
      const k = fileUrl.slice(publicUrl.length + 1).trim();
      if (k) mainKeys.push(k);
    }
  }

  let deleted = 0;
  if (mainKeys.length > 0 && bucketName && accountId && accessKeyId && secretAccessKey) {
    deleted += await deleteObjectsFromR2(mainKeys, s3Client, bucketName);
  }
  if (selectionKeys.length > 0 && selectionS3Client && selBucketName) {
    deleted += await deleteObjectsFromR2(selectionKeys, selectionS3Client, selBucketName);
  }
  return deleted;
}
