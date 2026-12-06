export type Accent = "mist" | "sand" | "earth" | "paper";

export type PublicUser = {
  id: string;
  name: string;
  avatarUrl: string | null;
  bio: string;
};

export type Me = PublicUser & {
  email: string;
  homeLat: number | null;
  homeLng: number | null;
  homeRadiusM: number;
  accent: Accent;
  admin: boolean;
  unreadNotifications: number;
  unreadAnnouncements: number;
};

export type Place = {
  id: string;
  name: string;
  aliases: string[];
  lat: number;
  lng: number;
  elevationM: number | null;
  region: string;
  kind: "mountain" | "scenic";
  summary: string;
  sourceTitle: string;
  sourceUrl: string;
  difficulty: string;
  distanceM?: number | null;
};

export type TrackVertex = {
  lat: number;
  lng: number;
  ele: number | null;
  ts: string;
  mock: boolean;
};

export type HikeSummary = {
  id: string;
  title: string;
  status: "recording" | "paused" | "completed";
  startedAt: string;
  endedAt: string | null;
  distanceM: number;
  elevationGainM: number;
  steps: number | null;
  stepsEstimated: boolean;
  clean: boolean;
  issue: string | null;
  durationMs: number;
};

export type HikeDetail = HikeSummary & {
  shareToken: string | null;
  segments: TrackVertex[][];
  sharedSegments: { lat: number; lng: number; ele: number | null }[][];
  masked: boolean;
};

export type SharedHike = {
  title: string;
  status: HikeSummary["status"];
  startedAt: string;
  endedAt: string | null;
  distanceM: number;
  elevationGainM: number;
  steps: number | null;
  stepsEstimated: boolean;
  authorName: string;
  segments: { lat: number; lng: number; ele: number | null }[][];
  masked: boolean;
  updatedAt: string;
  durationMs: number;
};

export type PostCard = {
  id: string;
  body: string;
  createdAt: string;
  author: PublicUser;
  photos: { id: string; url: string }[];
  place: { id: string; name: string; kind: string } | null;
  verified: boolean;
  sceneryOnly: boolean;
  verifyNote: string | null;
  likeCount: number;
  replyCount: number;
  repostCount: number;
  liked: boolean;
  reposted: boolean;
  repostOf: PostCard | null;
  groupHike: boolean;
  groupWhen: string | null;
  groupPlace: { id: string; name: string } | null;
  parentId: string | null;
  threadId: string | null;
};

export type Announcement = {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  createdAt: string;
  read: boolean;
  authorName: string;
};

export type Notice = {
  id: string;
  kind: string;
  body: string;
  postId: string | null;
  actor: PublicUser | null;
  readAt: string | null;
  createdAt: string;
};

export type Achievement = {
  id: string;
  title: string;
  detail: string;
  earned: boolean;
  progress: number;
  goal: number;
};

export type VerifyResult = {
  verified: boolean;
  place: { id: string; name: string } | null;
  hikeId: string | null;
  reasons: string[];
  canPostScenery: boolean;
};
