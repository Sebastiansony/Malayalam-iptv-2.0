export type SectionType = 'live' | 'movie' | 'series' | 'favorites';

export interface Playlist {
  id: string;
  name: string;
  type: 'm3u' | 'file_m3u' | 'xtream' | 'stalker';
  url: string;
  fileId?: string;
  enabled: boolean;
  visibility: 'main' | 'just';
  targetLive: boolean;
  targetMovie: boolean;
  targetSeries: boolean;
  createdAt?: string;
  xtreamHost?: string;
  xtreamUser?: string;
  xtreamPass?: string;
  stalkerHost?: string;
  stalkerMac?: string;
}

export interface Channel {
  id: string;
  name: string;
  logo: string | null;
  category: string;
  url: string;
  playlistId: string;
  enabled: boolean;
  sectionType: 'live' | 'movie' | 'series';
}

export interface UserSession {
  username: string;
  role: 'admin' | 'superuser' | 'user' | 'guest';
}

export interface UserAccount {
  username: string;
  password?: string;
  role: 'admin' | 'superuser' | 'user';
  favorites?: string[];
}

export interface UploadedM3UFile {
  id: string;
  name: string;
  count: number;
  createdAt: string;
  raw?: string;
}

export interface AnalyticsData {
  visits: string[];
  total: number;
}

export interface GlobalSettings {
  telegramUrl: string;
}

export interface AppUpdateInfo {
  hasUpdate: boolean;
  version: string;
  updateUrl: string;
  description: string;
}

