// Repositories whose latest GitHub release can be imported from the editor.
// Each release's .zip asset is downloaded from the repo at the release tag
// (raw.githubusercontent.com, with jsDelivr fallback).
export interface ReleaseRepoLink {
  text: string;
  href: string;
}

export interface ReleaseRepoConfig {
  repo: string;
  displayName?: string;
  links?: readonly ReleaseRepoLink[];
}

export const RELEASE_REPOS: readonly ReleaseRepoConfig[] = [
  {
    repo: "relatively-autonomous/hm-ind-const",
    displayName: "Constitution of India",
  },
  {
    repo: "relatively-autonomous/ai-reg-atlas",
    displayName: "AI Regulation Atlas (by CTL-SLSNG)",
    links: [
      {
        text: "see original repo: centrefortechlaw/ai-reg-atlas",
        href: "https://github.com/centrefortechlaw/ai-reg-atlas",
      },
      {
        text: "see atlas",
        href: "https://centrefortechlaw.github.io/ai-reg-atlas/",
      },
    ],
  },
];

export function getReleaseRepoConfig(
  repo: string,
): ReleaseRepoConfig | undefined {
  return RELEASE_REPOS.find((entry) => entry.repo === repo);
}

export function getReleaseRepoDisplayName(repo: string): string {
  return getReleaseRepoConfig(repo)?.displayName ?? repo;
}
