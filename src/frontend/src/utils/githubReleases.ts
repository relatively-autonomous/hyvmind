// ---------------------------------------------------------------------------
// Latest GitHub release lookup + CORS-safe ZIP download.
//
// GitHub release asset downloads redirect to release-assets.githubusercontent.com,
// which does not send CORS headers, so browsers can't fetch them cross-origin.
// Repos that also commit their release ZIP at the release tag can be fetched
// from raw.githubusercontent.com (CORS-enabled), with jsDelivr as a fallback.
// ---------------------------------------------------------------------------

export interface LatestRelease {
  repo: string;
  tag: string;
  releaseName: string;
  zipName: string;
  zipSize: number;
  downloadUrls: string[];
}

interface GitHubReleaseAsset {
  name?: unknown;
  size?: unknown;
}

interface GitHubReleaseResponse {
  tag_name?: unknown;
  name?: unknown;
  assets?: unknown;
}

function encodePathSegment(segment: string): string {
  return encodeURIComponent(segment);
}

export async function fetchLatestRelease(repo: string): Promise<LatestRelease> {
  const res = await fetch(
    `https://api.github.com/repos/${repo}/releases/latest`,
    {
      headers: { Accept: "application/vnd.github+json" },
    },
  );

  if (res.status === 404) {
    throw new Error("No published releases found");
  }
  if (res.status === 403) {
    throw new Error("GitHub API rate limit reached — try again later");
  }
  if (!res.ok) {
    throw new Error(`GitHub API returned ${res.status}`);
  }

  const data = (await res.json()) as GitHubReleaseResponse;
  const tag = typeof data.tag_name === "string" ? data.tag_name : "";
  if (!tag) {
    throw new Error("Latest release has no tag");
  }

  const assets: GitHubReleaseAsset[] = Array.isArray(data.assets)
    ? (data.assets as GitHubReleaseAsset[])
    : [];
  const zipAsset = assets.find(
    (asset) =>
      typeof asset.name === "string" &&
      asset.name.toLowerCase().endsWith(".zip"),
  );
  if (!zipAsset || typeof zipAsset.name !== "string") {
    throw new Error("Latest release has no .zip asset");
  }

  const zipName = zipAsset.name;
  const zipSize =
    typeof zipAsset.size === "number" && Number.isFinite(zipAsset.size)
      ? zipAsset.size
      : 0;
  const encodedTagPath = tag.split("/").map(encodePathSegment).join("/");
  const encodedTag = encodePathSegment(tag);
  const encodedZip = encodePathSegment(zipName);

  return {
    repo,
    tag,
    releaseName:
      typeof data.name === "string" && data.name.trim()
        ? data.name.trim()
        : tag,
    zipName,
    zipSize,
    downloadUrls: [
      `https://raw.githubusercontent.com/${repo}/${encodedTagPath}/${encodedZip}`,
      `https://cdn.jsdelivr.net/gh/${repo}@${encodedTag}/${encodedZip}`,
    ],
  };
}

async function fetchZipWithProgress(
  url: string,
  totalBytes: number,
  onProgress: (fraction: number) => void,
): Promise<ArrayBuffer> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Download failed (${res.status})`);
  }

  const headerLength = Number(res.headers.get("content-length"));
  const total =
    Number.isFinite(headerLength) && headerLength > 0
      ? headerLength
      : totalBytes;

  if (!res.body) {
    const buffer = await res.arrayBuffer();
    onProgress(1);
    return buffer;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      received += value.length;
      if (total > 0) {
        onProgress(Math.min(1, received / total));
      }
    }
  }

  const combined = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.length;
  }
  onProgress(1);
  return combined.buffer as ArrayBuffer;
}

export async function downloadReleaseZip(
  release: LatestRelease,
  onProgress: (fraction: number) => void,
): Promise<ArrayBuffer> {
  let lastError: unknown = null;
  for (const url of release.downloadUrls) {
    try {
      return await fetchZipWithProgress(url, release.zipSize, onProgress);
    } catch (err) {
      lastError = err;
    }
  }
  throw new Error(
    `Could not download ${release.zipName}: ${
      lastError instanceof Error ? lastError.message : String(lastError)
    }`,
  );
}
