import React, { useState, useEffect, useRef } from 'react';
import {
  ListPlus, FileUp, BarChart2, Tv, Trash2, Tag, Users, Shield, Eye, EyeOff, Save, X, Plus,
  RotateCcw, Play, CornerUpLeft, Copy, AlertTriangle
} from 'lucide-react';
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, BarChart, Bar
} from 'recharts';
import Hls from 'hls.js';
import { Playlist, Channel, UserSession, UserAccount, UploadedM3UFile, AnalyticsData } from '../types';
import { parseM3U } from '../lib/m3uParser';
import { fbWrite, fbRead } from '../lib/firebase';
import { safeStorage } from '../lib/storage';

interface AdminPanelProps {
  currentUser: UserSession;
  playlists: Playlist[];
  allChannels: Channel[];
  deletedChannels: Channel[];
  categories: string[];
  deletedCategories: string[];
  channelEdits: Record<string, string>;
  uploadedFiles: UploadedM3UFile[];
  analyticsData: AnalyticsData;
  telegramUrl: string;
  onClose: () => void;
  onUpdatePlaylists: (p: Playlist[]) => void;
  onUpdateChannels: (c: Channel[]) => void;
  onUpdateDeletedChannels: (c: Channel[]) => void;
  onUpdateCategories: (cat: string[]) => void;
  onUpdateDeletedCategories: (cats: string[]) => void;
  onUpdateChannelEdits: (edits: Record<string, string>) => void;
  onUpdateUploadedFiles: (uf: UploadedM3UFile[]) => void;
  onUpdateAnalytics: (a: AnalyticsData) => void;
  onUpdateTelegramUrl: (url: string) => void;
}

type AdminTab = 'playlists' | 'uploadm3u' | 'analytics' | 'channels' | 'deleted' | 'categories' | 'users' | 'updates';

export default function AdminPanel({
  currentUser,
  playlists,
  allChannels,
  deletedChannels,
  categories,
  deletedCategories,
  channelEdits,
  uploadedFiles,
  analyticsData,
  telegramUrl,
  onClose,
  onUpdatePlaylists,
  onUpdateChannels,
  onUpdateDeletedChannels,
  onUpdateCategories,
  onUpdateDeletedCategories,
  onUpdateChannelEdits,
  uploadedFiles: _temp, // preserve compatibility if needed but destructuring cleanly
  onUpdateUploadedFiles,
  onUpdateAnalytics,
  onUpdateTelegramUrl
}: AdminPanelProps) {
  const isAdmin = currentUser.role === 'admin';
  const isSuper = currentUser.role === 'superuser';
  
  const [activeTab, setActiveTab] = useState<AdminTab>('playlists');

  // --- App Updates OTA State ---
  const [updateActive, setUpdateActive] = useState<boolean>(false);
  const [updateVersion, setUpdateVersion] = useState<string>('v1.0');
  const [updateLink, setUpdateLink] = useState<string>('');
  const [updateNotes, setUpdateNotes] = useState<string>('');
  const [updateLoading, setUpdateLoading] = useState<boolean>(false);

  // --- Playlist Form State ---
  const [playlistId, setPlaylistId] = useState<string>('');
  const [playlistName, setPlaylistName] = useState<string>('');
  const [playlistUrl, setPlaylistUrl] = useState<string>('');
  const [playlistType, setPlaylistType] = useState<'m3u' | 'file_m3u' | 'xtream' | 'stalker'>('m3u');
  const [xtreamHost, setXtreamHost] = useState<string>('');
  const [xtreamUser, setXtreamUser] = useState<string>('');
  const [xtreamPass, setXtreamPass] = useState<string>('');
  const [stalkerHost, setStalkerHost] = useState<string>('');
  const [stalkerMac, setStalkerMac] = useState<string>('');
  const [playlistVisibility, setPlaylistVisibility] = useState<'main' | 'just'>('main');
  const [targetLive, setTargetLive] = useState<boolean>(true);
  const [targetMovie, setTargetMovie] = useState<boolean>(true);
  const [targetSeries, setTargetSeries] = useState<boolean>(true);
  const [showUrlMap, setShowUrlMap] = useState<Record<string, boolean>>({});

  // --- Live Preview player state ---
  const [previewChannel, setPreviewChannel] = useState<Channel | null>(null);
  const [previewStatus, setPreviewStatus] = useState<string>('');
  const [previewError, setPreviewError] = useState<boolean>(false);
  const prevVideoRef = useRef<HTMLVideoElement | null>(null);
  const [prevHls, setPrevHls] = useState<Hls | null>(null);

  // --- File Upload State ---
  const [fileVisibility, setFileVisibility] = useState<'main' | 'just'>('main');
  const [uploadResult, setUploadResult] = useState<string>('');
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // --- Channel Search / Pagination State ---
  const [channelFilter, setChannelFilter] = useState<'all' | 'live' | 'movie' | 'series'>('all');
  const [channelSearchTerm, setChannelSearchTerm] = useState<string>('');
  const [channelPage, setChannelPage] = useState<number>(1);
  const CHANNELS_PAGE_SIZE = 15;

  // --- Categories State ---
  const [newCategoryName, setNewCategoryName] = useState<string>('');

  // --- Users State ---
  const [usersList, setUsersList] = useState<Record<string, UserAccount>>({});
  const [newUserName, setNewUserName] = useState<string>('');
  const [newUserPass, setNewUserPass] = useState<string>('');
  const [newUserRole, setNewUserRole] = useState<'admin' | 'superuser' | 'user'>('user');

  // Load staff users list if admin or tab changes
  useEffect(() => {
    if (isAdmin) {
      loadUsersData();
    }
    if (activeTab === 'updates') {
      loadUpdateDetails();
    }
  }, [activeTab]);

  const loadUsersData = async () => {
    const data = await fbRead<Record<string, UserAccount>>('iptv/users');
    if (data) {
      setUsersList(data);
    }
  };

  const loadUpdateDetails = async () => {
    setUpdateLoading(true);
    try {
      const data = await fbRead<any>('iptv/appUpdate');
      if (data) {
        setUpdateActive(!!data.hasUpdate);
        setUpdateVersion(data.version || 'v1.0');
        setUpdateLink(data.updateUrl || '');
        setUpdateNotes(data.description || '');
      }
    } catch (e) {
      console.error('Failed to read appUpdate state:', e);
    } finally {
      setUpdateLoading(false);
    }
  };

  const handleSaveUpdate = async () => {
    setUpdateLoading(true);
    try {
      await fbWrite('iptv/appUpdate', {
        hasUpdate: updateActive,
        version: updateVersion.trim(),
        updateUrl: updateLink.trim(),
        description: updateNotes.trim()
      });
      alert('✅ App update configurations stored to Firebase!');
    } catch (e: any) {
      alert('❌ Failed to save update details: ' + e.message);
    } finally {
      setUpdateLoading(false);
    }
  };

  // Safe Firebase-Sync Handler
  const syncToCloud = async (
    nextPlaylists: Playlist[],
    nextDeleted: Channel[],
    nextCategories: string[],
    nextDeletedCategories: string[] = deletedCategories,
    nextChannelEdits: Record<string, string> = channelEdits
  ) => {
    onUpdatePlaylists(nextPlaylists);
    onUpdateDeletedChannels(nextDeleted);
    onUpdateCategories(nextCategories);
    onUpdateDeletedCategories(nextDeletedCategories);
    onUpdateChannelEdits(nextChannelEdits);

    await fbWrite('iptv/config', {
      playlists: nextPlaylists,
      deletedChannels: nextDeleted,
      categories: nextCategories,
      deletedCategories: nextDeletedCategories,
      channelEdits: nextChannelEdits,
      telegramUrl,
      updatedAt: new Date().toISOString()
    });
  };

  // Play preview handler
  const loadPreviewStream = (channel: Channel) => {
    setPreviewChannel(channel);
    setPreviewStatus('Loading preview...');
    setPreviewError(false);

    if (prevHls) {
      prevHls.destroy();
      setPrevHls(null);
    }

    setTimeout(() => {
      const video = prevVideoRef.current;
      if (!video) return;

      const isHls = channel.url.includes('.m3u8') || channel.url.toLowerCase().includes('type=m3u');

      if (isHls && Hls.isSupported()) {
        const hlsInstance = new Hls({ maxBufferLength: 10 });
        hlsInstance.loadSource(channel.url);
        hlsInstance.attachMedia(video);
        hlsInstance.on(Hls.Events.MANIFEST_PARSED, () => {
          setPreviewStatus('');
          video.play().catch(() => {
            setPreviewStatus('Click center to play');
          });
        });
        hlsInstance.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal) {
            setPreviewStatus('CORS block or stream offline.');
            setPreviewError(true);
          }
        });
        setPrevHls(hlsInstance);
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = channel.url;
        video.play().then(() => setPreviewStatus('')).catch(() => {});
      } else {
        video.src = channel.url;
        video.play().then(() => setPreviewStatus('')).catch(() => {
          setPreviewStatus('Format not natively supported.');
          setPreviewError(true);
        });
      }
    }, 100);
  };

  const closePreviewStream = () => {
    if (prevHls) {
      prevHls.destroy();
      setPrevHls(null);
    }
    if (prevVideoRef.current) {
      prevVideoRef.current.pause();
      prevVideoRef.current.src = '';
    }
    setPreviewChannel(null);
  };

  // --- Playlists Tab Action Handlers ---
  const handleAddPlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!playlistName) {
      alert('Please fill out a name for the playlist.');
      return;
    }

    let urlToSave = playlistUrl;
    if (playlistType === 'xtream') {
      if (!xtreamHost || !xtreamUser || !xtreamPass) {
        alert('Please fill out all Xtream Codes parameters.');
        return;
      }
      urlToSave = xtreamHost;
    } else if (playlistType === 'stalker') {
      if (!stalkerHost || !stalkerMac) {
        alert('Please fill out all Stalker Portal parameters.');
        return;
      }
      urlToSave = stalkerHost;
    } else if (playlistType === 'm3u') {
      if (!playlistUrl) {
        alert('Please provide a valid M3U playlist link.');
        return;
      }
    }

    let nextPlaylists = [...playlists];

    if (playlistId) {
      // Edit mode
      nextPlaylists = nextPlaylists.map(p => {
        if (p.id === playlistId) {
          return {
            ...p,
            name: playlistName,
            type: playlistType,
            url: urlToSave,
            visibility: playlistVisibility,
            targetLive,
            targetMovie,
            targetSeries,
            xtreamHost: playlistType === 'xtream' ? xtreamHost : undefined,
            xtreamUser: playlistType === 'xtream' ? xtreamUser : undefined,
            xtreamPass: playlistType === 'xtream' ? xtreamPass : undefined,
            stalkerHost: playlistType === 'stalker' ? stalkerHost : undefined,
            stalkerMac: playlistType === 'stalker' ? stalkerMac : undefined
          };
        }
        return p;
      });
      alert('Playlist specs edited.');
      cancelPlaylistEdit();
    } else {
      // Add Mode
      const newPl: Playlist = {
        id: `pl_${Date.now()}`,
        name: playlistName,
        type: playlistType,
        url: urlToSave,
        enabled: true,
        visibility: playlistVisibility,
        targetLive,
        targetMovie,
        targetSeries,
        createdAt: new Date().toISOString(),
        xtreamHost: playlistType === 'xtream' ? xtreamHost : undefined,
        xtreamUser: playlistType === 'xtream' ? xtreamUser : undefined,
        xtreamPass: playlistType === 'xtream' ? xtreamPass : undefined,
        stalkerHost: playlistType === 'stalker' ? stalkerHost : undefined,
        stalkerMac: playlistType === 'stalker' ? stalkerMac : undefined
      };
      nextPlaylists.push(newPl);
      cancelPlaylistEdit();
    }

    await syncToCloud(nextPlaylists, deletedChannels, categories, deletedCategories, channelEdits);
  };

  const startPlaylistEdit = (pl: Playlist) => {
    setPlaylistId(pl.id);
    setPlaylistName(pl.name);
    setPlaylistType(pl.type || 'm3u');
    setPlaylistUrl(pl.url === 'local_memory_parsed' ? '' : pl.url);
    setPlaylistVisibility(pl.visibility || 'main');
    setTargetLive(pl.targetLive);
    setTargetMovie(pl.targetMovie);
    setTargetSeries(pl.targetSeries);
    setXtreamHost(pl.xtreamHost || '');
    setXtreamUser(pl.xtreamUser || '');
    setXtreamPass(pl.xtreamPass || '');
    setStalkerHost(pl.stalkerHost || '');
    setStalkerMac(pl.stalkerMac || '');
  };

  const cancelPlaylistEdit = () => {
    setPlaylistId('');
    setPlaylistName('');
    setPlaylistUrl('');
    setPlaylistType('m3u');
    setXtreamHost('');
    setXtreamUser('');
    setXtreamPass('');
    setStalkerHost('');
    setStalkerMac('');
    setPlaylistVisibility('main');
    setTargetLive(true);
    setTargetMovie(true);
    setTargetSeries(true);
  };

  const togglePlaylistActive = async (plId: string) => {
    const nextPL = playlists.map(p => p.id === plId ? { ...p, enabled: !p.enabled } : p);
    await syncToCloud(nextPL, deletedChannels, categories, deletedCategories, channelEdits);
  };

  const deletePlaylist = async (plId: string) => {
    if (!confirm('Completely delete this playlist? Channels associated will disappear.')) return;
    const pl = playlists.find(p => p.id === plId);
    let nextFiles = [...uploadedFiles];
    if (pl?.type === 'file_m3u' && pl.fileId) {
      nextFiles = nextFiles.filter(f => f.id !== pl.fileId);
      onUpdateUploadedFiles(nextFiles);
      safeStorage.setItem('iptv_uploaded_m3u_files', JSON.stringify(nextFiles));
      safeStorage.removeItem(`backup_${pl.fileId}`);
    }

    const nextPL = playlists.filter(p => p.id !== plId);
    await syncToCloud(nextPL, deletedChannels, categories, deletedCategories, channelEdits);
    cancelPlaylistEdit();
  };

  // Preview random feed from playlist
  const previewPlaylist = (pId: string) => {
    const ch = allChannels.find(c => c.playlistId === pId && !deletedChannels.some(d => d.id === c.id));
    if (!ch) {
      alert('No streams loaded inside this playlist yet. Ensure playlist is enabled.');
      return;
    }
    loadPreviewStream(ch);
  };

  // URL Visibility Toggler
  const toggleUrlShow = (pId: string) => {
    setShowUrlMap(prev => ({ ...prev, [pId]: !prev[pId] }));
  };

  // --- File Upload Tab Handlers ---
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const processFile = async (file: File) => {
    setUploadResult('Parsing M3U stream lines...');
    const reader = new FileReader();
    reader.onload = async (e) => {
      const content = (e.target?.result as string) || '';
      const fileId = `upload_${Date.now()}`;
      
      const parsedChannels = parseM3U(content, `pl_f_${fileId}`);
      if (parsedChannels.length === 0) {
        setUploadResult('❌ Invalid M3U schema! Ensure file contains #EXTINF declarations.');
        return;
      }

      // Save backups locally
      safeStorage.setItem(`backup_${fileId}`, JSON.stringify(parsedChannels));

      const fileEntry: UploadedM3UFile = {
        id: fileId,
        name: file.name,
        count: parsedChannels.length,
        createdAt: new Date().toISOString()
      };

      const nextFiles = [...uploadedFiles, fileEntry];
      onUpdateUploadedFiles(nextFiles);
      safeStorage.setItem('iptv_uploaded_m3u_files', JSON.stringify(nextFiles));

      const nextPL = [...playlists, {
        id: `pl_f_${fileId}`,
        name: `📁 ${file.name}`,
        type: 'file_m3u' as const,
        url: 'local_memory_parsed',
        fileId: fileId,
        enabled: true,
        visibility: fileVisibility,
        targetLive: true,
        targetMovie: true,
        targetSeries: true
      }];

      // Save to Firebase RTDB for VLC dynamic interceptor
      await fbWrite(`iptv/raw_m3u/${fileId}`, { raw: content });
      await syncToCloud(nextPL, deletedChannels, categories, deletedCategories, channelEdits);

      setUploadResult(`✅ Success! Imported ${parsedChannels.length} channels from "${file.name}"`);
    };
    reader.readAsText(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processFile(e.target.files[0]);
    }
  };

  const copyVlcLink = (fileId: string) => {
    const link = `${window.location.origin}${window.location.pathname}?get_m3u=${fileId}`;
    navigator.clipboard.writeText(link).then(() => {
      alert('VLC integration payload copied! Paste this link into VLC player.');
    }).catch(() => {
      alert(`Link: ${link}`);
    });
  };

  // --- Analytics Data Handling ---
  const getAnalyticsData = () => {
    const weeklyMap: Record<string, number> = {};
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      weeklyMap[d.toLocaleDateString(undefined, { weekday: 'short', month: 'numeric', day: 'numeric' })] = 0;
    }

    analyticsData.visits.forEach(ts => {
      const key = new Date(ts).toLocaleDateString(undefined, { weekday: 'short', month: 'numeric', day: 'numeric' });
      if (weeklyMap[key] !== undefined) {
        weeklyMap[key]++;
      }
    });

    return Object.entries(weeklyMap).map(([date, count]) => ({ date, visits: count }));
  };

  const handleResetAnalytics = () => {
    if (!confirm('Clear visitor history counts?')) return;
    const cleanAnalytics = { visits: [], total: 0 };
    onUpdateAnalytics(cleanAnalytics);
    safeStorage.setItem('iptv_analytics', JSON.stringify(cleanAnalytics));
  };

  // --- Channels Tab Handling ---
  const handleChannelCategoryChange = async (chId: string, newCat: string) => {
    const nextChannels = allChannels.map(c => {
      if (c.id === chId) {
        return { ...c, category: newCat };
      }
      return c;
    });
    onUpdateChannels(nextChannels);
    safeStorage.setItem('iptv_all_channels', JSON.stringify(nextChannels));

    const nextEdits = { ...channelEdits, [chId]: newCat };
    await syncToCloud(playlists, deletedChannels, categories, deletedCategories, nextEdits);
  };

  const handleDeleteChannel = async (ch: Channel) => {
    if (!confirm(`Are you sure you want to hide: "${ch.name}"?`)) return;
    const nextCh = allChannels.filter(c => c.id !== ch.id);
    const nextDel = [...deletedChannels, ch];
    onUpdateChannels(nextCh);
    safeStorage.setItem('iptv_all_channels', JSON.stringify(nextCh));
    await syncToCloud(playlists, nextDel, categories, deletedCategories, channelEdits);
  };

  // --- Deleted/Hidden Tab Handlers ---
  const handleRestoreChannel = async (ch: Channel) => {
    const nextDel = deletedChannels.filter(c => c.id !== ch.id);
    const nextCh = [...allChannels, ch];
    onUpdateChannels(nextCh);
    safeStorage.setItem('iptv_all_channels', JSON.stringify(nextCh));
    await syncToCloud(playlists, nextDel, categories, deletedCategories, channelEdits);
  };

  const handlePurgeChannel = async (chId: string) => {
    if (!confirm('Permanently purge this item from your hidden registry?')) return;
    const nextDel = deletedChannels.filter(c => c.id !== chId);
    await syncToCloud(playlists, nextDel, categories, deletedCategories, channelEdits);
  };

  // --- Categories Tab Handlers ---
  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCat = newCategoryName.trim();
    if (!cleanCat) return;
    if (categories.includes(cleanCat)) {
      alert('Category already exists.');
      return;
    }
    const nextCats = [...categories, cleanCat];
    const nextDelCats = deletedCategories.filter(c => c !== cleanCat);
    setNewCategoryName('');
    await syncToCloud(playlists, deletedChannels, nextCats, nextDelCats);
  };

  const handleDeleteCategory = async (cat: string) => {
    if (cat === 'All') return;
    if (!confirm(`Are you sure you want to delete category: "${cat}"?`)) return;
    const nextCats = categories.filter(c => c !== cat);
    const nextDelCats = deletedCategories.includes(cat) ? deletedCategories : [...deletedCategories, cat];
    await syncToCloud(playlists, deletedChannels, nextCats, nextDelCats);
  };

  const handleRestoreCategory = async (cat: string) => {
    const nextDelCats = deletedCategories.filter(c => c !== cat);
    const nextCats = categories.includes(cat) ? categories : [...categories, cat];
    await syncToCloud(playlists, deletedChannels, nextCats, nextDelCats);
  };

  // --- Users Tab Handlers ---
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserName.trim() || !newUserPass) {
      alert('Complete user accounts forms.');
      return;
    }

    const un = newUserName.trim().toLowerCase();
    const safeUn = un.replace(/[\.\$\[\]\#\/]/g, '_');
    if (usersList[safeUn] || usersList[un]) {
      alert('This staff account username is already registered!');
      return;
    }

    const payload = {
      username: un,
      password: newUserPass,
      role: newUserRole
    };

    await fbWrite(`iptv/users/${safeUn}`, payload);
    setNewUserName('');
    setNewUserPass('');
    alert(`Account user: "${un}" successfully configured.`);
    loadUsersData();
  };

  const handleDeleteUser = async (un: string) => {
    if (un === currentUser.username) {
      alert('Privileged Lockout restriction. You cannot self-delete your session.');
      return;
    }
    if (!confirm(`Are you sure you want to delete staff user: "${un}"?`)) return;
    const safeUn = un.replace(/[\.\$\[\]\#\/]/g, '_');
    await fbWrite(`iptv/users/${safeUn}`, null);
    loadUsersData();
  };

  // --- Global Settings Action ---
  const handleSaveTelegram = async () => {
    onUpdateTelegramUrl(telegramUrl);
    await fbWrite('iptv/config/telegramUrl', telegramUrl);
    alert('Telegram Redirect URL Configured!');
  };

  // Query Filter lists
  const getFilteredChannelsForAdmin = () => {
    return allChannels.filter(ch => {
      const inSearch = ch.name.toLowerCase().includes(channelSearchTerm.toLowerCase());
      const inSection = channelFilter === 'all' || ch.sectionType === channelFilter;
      const isDeleted = deletedChannels.some(d => d.id === ch.id);
      return inSearch && inSection && !isDeleted;
    });
  };

  const adminFilteredChannels = getFilteredChannelsForAdmin();
  const totalChanPages = Math.ceil(adminFilteredChannels.length / CHANNELS_PAGE_SIZE);
  const paginatedChannels = adminFilteredChannels.slice(
    (channelPage - 1) * CHANNELS_PAGE_SIZE,
    channelPage * CHANNELS_PAGE_SIZE
  );

  return (
    <div className="fixed inset-0 bg-slate-950 z-50 overflow-y-auto text-slate-100 flex flex-col md:p-6 p-3 select-none">
      {/* Header Panel navbar */}
      <div className="flex justify-between items-center bg-slate-900 border-b border-slate-800 p-4 rounded-t-2xl">
        <div className="flex items-center gap-3">
          <span className="text-2xl">🛡️</span>
          <div>
            <h2 className="text-lg font-bold tracking-tight">
              {isSuper ? 'Checker Dashboard' : 'Administrator Control Center'}
            </h2>
            <p className="text-[10px] text-slate-400 font-mono">
              ROLE: {currentUser.role?.toUpperCase()} | STAFF ACCESS ENABLED
            </p>
          </div>
        </div>
        <button
          onClick={() => {
            closePreviewStream();
            onClose();
          }}
          className="bg-slate-800 hover:bg-slate-700 hover:text-red-400 p-2 text-slate-300 font-semibold rounded-full cursor-pointer transition-colors"
          title="Exit Administration Dashboard"
        >
          <X size={18} />
        </button>
      </div>

      {/* Tabs Menu List Row */}
      <div className="flex gap-1.5 p-3.5 bg-slate-900/60 border-b border-slate-800/80 overflow-x-auto whitespace-nowrap">
        <button
          onClick={() => setActiveTab('playlists')}
          className={`flex items-center gap-2 px-4 py-2 font-semibold text-xs rounded-lg cursor-pointer transition-all ${
            activeTab === 'playlists' ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-lg' : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
          }`}
        >
          <ListPlus size={14} />
          <span>Playlists & Config</span>
        </button>

        <button
          onClick={() => setActiveTab('uploadm3u')}
          className={`flex items-center gap-2 px-4 py-2 font-semibold text-xs rounded-lg cursor-pointer transition-all ${
            activeTab === 'uploadm3u' ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-lg' : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
          }`}
        >
          <FileUp size={14} />
          <span>Upload M3U</span>
        </button>

        <button
          onClick={() => setActiveTab('analytics')}
          className={`flex items-center gap-2 px-4 py-2 font-semibold text-xs rounded-lg cursor-pointer transition-all ${
            activeTab === 'analytics' ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-lg' : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
          }`}
        >
          <BarChart2 size={14} />
          <span>Live Analytics</span>
        </button>

        <button
          onClick={() => {
            setActiveTab('channels');
            setChannelPage(1);
          }}
          className={`flex items-center gap-2 px-4 py-2 font-semibold text-xs rounded-lg cursor-pointer transition-all ${
            activeTab === 'channels' ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-lg' : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
          }`}
        >
          <Tv size={14} />
          <span>Channels Editor</span>
        </button>

        <button
          onClick={() => setActiveTab('deleted')}
          className={`flex items-center gap-2 px-4 py-2 font-semibold text-xs rounded-lg cursor-pointer transition-all ${
            activeTab === 'deleted' ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-lg' : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
          }`}
        >
          <Trash2 size={14} />
          <span>Deleted ({deletedChannels.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('categories')}
          className={`flex items-center gap-2 px-4 py-2 font-semibold text-xs rounded-lg cursor-pointer transition-all ${
            activeTab === 'categories' ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-lg' : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
          }`}
        >
          <Tag size={14} />
          <span>Categories</span>
        </button>

        {isAdmin && (
          <button
            onClick={() => setActiveTab('users')}
            className={`flex items-center gap-2 px-4 py-2 font-semibold text-xs rounded-lg cursor-pointer transition-all ${
              activeTab === 'users' ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-lg' : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
            }`}
          >
            <Users size={14} />
            <span>Staff Users</span>
          </button>
        )}

        <button
          onClick={() => setActiveTab('updates')}
          className={`flex items-center gap-2 px-4 py-2 font-semibold text-xs rounded-lg cursor-pointer transition-all ${
            activeTab === 'updates' ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-lg' : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
          }`}
        >
          <RotateCcw size={14} className={updateActive ? "animate-spin-slow text-yellow-400" : ""} />
          <span>🚀 App Updates OTA</span>
        </button>
      </div>

      {/* Main Tab Area Content */}
      <div className="flex-1 bg-slate-900/40 p-4 rounded-b-2xl border-x border-b border-slate-800 flex flex-col gap-6">

        {/* --- IN-DASHBOARD VIDEO CHANNEL PREVIEW PANEL --- */}
        {previewChannel && (
          <div className="bg-slate-950 border border-indigo-900/50 p-4 rounded-xl flex flex-col md:flex-row gap-4 items-center">
            <div className="relative w-full md:w-80 h-44 bg-black rounded-lg overflow-hidden shrink-0 border border-slate-800">
              <video
                ref={prevVideoRef}
                controls
                className="w-full h-full object-contain"
              />
              {previewStatus && (
                <div className="absolute inset-0 bg-slate-950/80 flex items-center justify-center text-center p-2 text-xs">
                  {previewStatus}
                </div>
              )}
            </div>
            <div className="flex-1">
              <span className="text-[10px] bg-indigo-500/10 text-indigo-400 font-mono font-bold px-2.5 py-1 rounded border border-indigo-900 uppercase">
                {previewChannel.sectionType} preview
              </span>
              <h4 className="text-base font-bold mt-2.5">{previewChannel.name}</h4>
              <p className="text-xs text-slate-400 font-mono mt-1 select-all break-all">{previewChannel.url}</p>
              <div className="mt-4 flex gap-2">
                <button
                  onClick={closePreviewStream}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 font-semibold rounded-lg text-xs cursor-pointer text-slate-300"
                >
                  Close Preview
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ==================== TABS SWITCHER CONTENT ==================== */}

        {/* TAB 1: Playlists Config */}
        {activeTab === 'playlists' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-fade-in">
            {/* Playlist addition format sheet */}
            <div className="lg:col-span-5 space-y-6">
              {isAdmin ? (
                <form onSubmit={handleAddPlaylist} className="bg-slate-900 border border-slate-800 p-5 rounded-2xl space-y-4">
                  <h3 className="text-sm font-bold border-b border-slate-800 pb-2">
                    {playlistId ? '✏️ Edit Playlist' : '➕ Register M3U URL'}
                  </h3>
                  
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400 uppercase tracking-wide">Playlist Title</label>
                    <input
                      type="text"
                      required
                      value={playlistName}
                      onChange={(e) => setPlaylistName(e.target.value)}
                      placeholder="e.g. Malayalam HD Premium"
                      className="w-full bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl text-sm focus:border-orange-500 outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400 uppercase tracking-wide">Connection Type</label>
                    <div className="grid grid-cols-3 gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
                      {[
                        { id: 'm3u', label: 'M3U Link' },
                        { id: 'xtream', label: 'Xtream API' },
                        { id: 'stalker', label: 'Stalker Portal' }
                      ].map(opt => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            if (playlistId && playlists.find(p => p.id === playlistId)?.type === 'file_m3u') return;
                            setPlaylistType(opt.id as any);
                          }}
                          className={`py-1.5 px-2 rounded-lg text-[10px] font-bold cursor-pointer transition-all ${
                            playlistType === opt.id
                              ? 'bg-orange-500/10 text-orange-400 border border-orange-500/30'
                              : 'text-slate-400 hover:text-slate-200 border border-transparent'
                          } ${(playlistId && playlists.find(p => p.id === playlistId)?.type === 'file_m3u') ? 'opacity-40 cursor-not-allowed' : ''}`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {playlistType === 'm3u' && (
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-400 uppercase tracking-wide">M3U Playlist Source Link</label>
                      <input
                        type="url"
                        required
                        disabled={playlistId && playlists.find(p => p.id === playlistId)?.type === 'file_m3u'}
                        value={playlistUrl}
                        onChange={(e) => setPlaylistUrl(e.target.value)}
                        placeholder="https://example.com/playlist.m3u"
                        className="w-full bg-slate-950 border border-slate-800 disabled:opacity-40 px-3 py-2 rounded-xl text-sm focus:border-orange-500 outline-none font-mono text-xs"
                      />
                    </div>
                  )}

                  {playlistType === 'xtream' && (
                    <div className="space-y-3 bg-slate-950/40 p-3 border border-slate-800/60 rounded-xl">
                      <div className="space-y-1">
                        <label className="text-[10px] text-slate-400 uppercase tracking-wide">Xtream Server Host URL</label>
                        <input
                          type="text"
                          required
                          value={xtreamHost}
                          onChange={(e) => setXtreamHost(e.target.value)}
                          placeholder="http://domain.com:8080"
                          className="w-full bg-slate-950 border border-slate-800 px-3 py-1.5 rounded-xl text-xs focus:border-orange-500 outline-none font-mono"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <label className="text-[10px] text-slate-400 uppercase tracking-wide">Username</label>
                          <input
                            type="text"
                            required
                            value={xtreamUser}
                            onChange={(e) => setXtreamUser(e.target.value)}
                            placeholder="username"
                            className="w-full bg-slate-950 border border-slate-800 px-3 py-1.5 rounded-xl text-xs focus:border-orange-500 outline-none"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] text-slate-400 uppercase tracking-wide">Password</label>
                          <input
                            type="password"
                            required
                            value={xtreamPass}
                            onChange={(e) => setXtreamPass(e.target.value)}
                            placeholder="password"
                            className="w-full bg-slate-950 border border-slate-800 px-3 py-1.5 rounded-xl text-xs focus:border-orange-500 outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {playlistType === 'stalker' && (
                    <div className="space-y-3 bg-slate-950/40 p-3 border border-slate-800/60 rounded-xl">
                      <div className="space-y-1">
                        <label className="text-[10px] text-slate-400 uppercase tracking-wide">Stalker Portal URL</label>
                        <input
                          type="text"
                          required
                          value={stalkerHost}
                          onChange={(e) => setStalkerHost(e.target.value)}
                          placeholder="http://stalkerserver.com:80/c/"
                          className="w-full bg-slate-950 border border-slate-800 px-3 py-1.5 rounded-xl text-xs focus:border-orange-500 outline-none font-mono"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] text-slate-400 uppercase tracking-wide">MAC Address</label>
                        <input
                          type="text"
                          required
                          value={stalkerMac}
                          onChange={(e) => setStalkerMac(e.target.value)}
                          placeholder="00:1A:79:XX:XX:XX"
                          className="w-full bg-slate-950 border border-slate-800 px-3 py-1.5 rounded-xl text-xs focus:border-orange-500 outline-none font-mono"
                        />
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400 uppercase tracking-wide">Visibility Rules</label>
                    <select
                      value={playlistVisibility}
                      onChange={(e) => setPlaylistVisibility(e.target.value as 'main' | 'just')}
                      className="w-full bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl text-sm outline-none cursor-pointer"
                    >
                      <option value="main">📢 Main (Visible to Everybody)</option>
                      <option value="just">🔒 Just (Visible to Admins / Staff only)</option>
                    </select>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[11px] text-slate-400 uppercase tracking-wide block">Parse Target Categories Override</label>
                    <div className="flex gap-4 flex-wrap bg-slate-950 p-3.5 border border-slate-800/80 rounded-xl">
                      <label className="flex items-center gap-1.5 cursor-pointer text-xs">
                        <input
                          type="checkbox"
                          checked={targetLive}
                          onChange={(e) => setTargetLive(e.target.checked)}
                          className="accent-orange-500"
                        />
                        <span>Live TV</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer text-xs">
                        <input
                          type="checkbox"
                          checked={targetMovie}
                          onChange={(e) => setTargetMovie(e.target.checked)}
                          className="accent-orange-500"
                        />
                        <span>Movies</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer text-xs">
                        <input
                          type="checkbox"
                          checked={targetSeries}
                          onChange={(e) => setTargetSeries(e.target.checked)}
                          className="accent-orange-500"
                        />
                        <span>Series</span>
                      </label>
                    </div>
                  </div>

                  <div className="flex gap-2 pt-2">
                    <button
                      type="submit"
                      className="flex-1 py-2 px-4 bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white font-bold rounded-xl text-xs cursor-pointer"
                    >
                      {playlistId ? 'Save Specs' : 'Register Link'}
                    </button>
                    {playlistId && (
                      <button
                        type="button"
                        onClick={cancelPlaylistEdit}
                        className="py-2 px-4 bg-slate-800 hover:bg-slate-700 font-semibold text-slate-300 rounded-xl text-xs cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </form>
              ) : (
                <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl text-center">
                  <span className="text-xl">🔒</span>
                  <h4 className="text-sm font-bold mt-2">Write permissions locked</h4>
                  <p className="text-xs text-slate-400 mt-1">
                    Superusers have read-only permissions for playlist modification.
                  </p>
                </div>
              )}

              {/* Global settings (Telegram Sync) */}
              <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl">
                <h3 className="text-sm font-bold border-b border-slate-800 pb-2">✈️ Social Channels Configuration</h3>
                <div className="mt-3.5 space-y-3">
                  <div className="space-y-1">
                    <label className="text-[10px] text-slate-400 uppercase tracking-widest font-mono">Telegram Endpoint URL</label>
                    <input
                      type="url"
                      value={telegramUrl}
                      onChange={(e) => onUpdateTelegramUrl(e.target.value)}
                      placeholder="e.g. https://t.me/MalayalamPremiumIPTV"
                      className="w-full bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl text-xs outline-none focus:border-teal-400 font-mono"
                    />
                  </div>
                  {isAdmin && (
                    <button
                      onClick={handleSaveTelegram}
                      className="flex items-center gap-1.5 px-3 py-2 bg-slate-850 hover:bg-slate-800 border border-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      <Save size={13} />
                      <span>Save Telegram Details</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Playlists listing */}
            <div className="lg:col-span-7 bg-slate-900 border border-slate-800 p-5 rounded-2xl flex flex-col">
              <h3 className="text-sm font-bold border-b border-slate-800 pb-2">📋 Configured M3U Feeds</h3>
              {playlists.length === 0 ? (
                <div className="align-middle text-center p-8 text-slate-500">
                  No active playlist elements loaded. Use form adjacent to add.
                </div>
              ) : (
                <div className="space-y-3.5 mt-4 max-h-[64vh] overflow-y-auto">
                  {playlists.map(pl => {
                    const isShown = showUrlMap[pl.id] || false;
                    const loadedCount = allChannels.filter(c => c.playlistId === pl.id).length;
                    return (
                      <div key={pl.id} className="bg-slate-950 border border-slate-850 p-4 rounded-xl flex flex-col md:flex-row gap-4 justify-between items-start md:items-center">
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm tracking-tight truncate max-w-[12rem]">{pl.name}</span>
                            <span className={`px-2 py-0.5 text-[9px] font-mono rounded font-bold uppercase ${
                              pl.visibility === 'just' ? 'bg-indigo-950 text-indigo-400 border border-indigo-900' : 'bg-green-950 text-green-400 border border-green-900'
                            }`}>
                              {pl.visibility === 'just' ? 'Just / Private' : 'Public'}
                            </span>
                          </div>
                          
                          <p className="text-[10px] text-slate-400">
                            Loaded: <b className="text-slate-100">{loadedCount}</b> channels ·{' '}
                            <span className="text-orange-400 font-mono font-bold">
                              TARGETS: {[
                                pl.targetLive ? 'Live' : '',
                                pl.targetMovie ? 'Movies' : '',
                                pl.targetSeries ? 'Series' : ''
                              ].filter(Boolean).join(', ') || 'None'}
                            </span>
                          </p>

                          {/* Protect raw links */}
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-mono bg-slate-900 px-2 py-1 rounded text-slate-400 overflow-x-auto select-all max-w-xs break-all inline-block truncate">
                              {isShown ? pl.url : '●●●●●●●●●●●●●●●●'}
                            </span>
                            <button
                              onClick={() => toggleUrlShow(pl.id)}
                              className="text-[10px] text-orange-400 hover:underline cursor-pointer"
                            >
                              {isShown ? 'Hide' : 'Show Link'}
                            </button>
                          </div>
                        </div>

                        <div className="flex gap-2 flex-wrap shrink-0">
                          {/* Enable state toggle */}
                          <button
                            onClick={() => togglePlaylistActive(pl.id)}
                            className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg cursor-pointer transition-colors ${
                              pl.enabled ? 'bg-slate-800 text-green-400 border border-green-900' : 'bg-slate-800 text-slate-400 line-through'
                            }`}
                          >
                            {pl.enabled ? '● ACTIVE' : '○ DISABLED'}
                          </button>

                          <button
                            onClick={() => previewPlaylist(pl.id)}
                            className="bg-purple-950 text-purple-300 hover:bg-purple-900/80 border border-purple-900 px-2.5 py-1 text-[11px] font-semibold rounded-lg cursor-pointer"
                          >
                            Preview Stream
                          </button>

                          {isAdmin && (
                            <>
                              <button
                                onClick={() => startPlaylistEdit(pl)}
                                className="bg-slate-800 hover:bg-slate-705 p-1.5 rounded-lg text-slate-300"
                              >
                                ✏️
                              </button>
                              <button
                                onClick={() => deletePlaylist(pl.id)}
                                className="bg-red-950 hover:bg-red-900 p-1.5 rounded-lg text-red-300"
                              >
                                🗑️
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: Upload M3U Only */}
        {activeTab === 'uploadm3u' && (
          <div className="space-y-6 animate-fade-in max-w-4xl mx-auto">
            <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl">
              <h3 className="text-sm font-bold border-b border-slate-800 pb-3">📁 M3U Offline Playlist Parser</h3>
              <p className="text-xs text-slate-400 mt-2">
                Drag-and-drop or select an `.m3u` or `.m3u8` playlist file to parse, back up, and serve directly.
              </p>

              {isAdmin && (
                <div className="mt-5 space-y-4">
                  <div className="space-y-1 max-w-sm">
                    <label className="text-[11px] text-slate-400 uppercase tracking-wide block">Upload Visibility Level</label>
                    <select
                      value={fileVisibility}
                      onChange={(e) => setFileVisibility(e.target.value as 'main' | 'just')}
                      className="bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl text-sm outline-none w-full"
                    >
                      <option value="main">📢 Main (Visible to public guests)</option>
                      <option value="just">🔒 Just (Restricted to Admins & Staff only)</option>
                    </select>
                  </div>

                  {/* Drag drop canvas zone */}
                  <div
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
                    className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all ${
                      isDragging ? 'border-orange-500 bg-orange-500/5' : 'border-slate-800 hover:border-slate-700 bg-slate-950/40'
                    }`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".m3u,.m3u8,.txt,application/vnd.apple.mpegurl"
                      onChange={handleFileSelect}
                      className="hidden"
                    />
                    <FileUp size={44} className="mx-auto text-slate-600 mb-3 animate-pulse" />
                    <p className="text-sm font-semibold">Drag files here, or click to browse</p>
                    <p className="text-[11px] text-slate-500 mt-1">Supports standard .m3u, .m3u8 text configurations (max 2MB)</p>
                  </div>
                </div>
              )}

              {/* Status payload indicator */}
              {uploadResult && (
                <div className="p-3 bg-slate-950 border border-slate-850 rounded-xl mt-4 text-xs font-semibold whitespace-pre-wrap select-text">
                  {uploadResult}
                </div>
              )}
            </div>

            {/* List of custom compiled local file segments */}
            <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl">
              <h3 className="text-sm font-bold border-b border-slate-800 pb-3">📦 Imported offline file tables</h3>
              {uploadedFiles.length === 0 ? (
                <div className="text-center p-8 text-slate-500 text-xs">
                  No local files parsed inside local cache database storage. Use dashboard above.
                </div>
              ) : (
                <div className="space-y-3 mt-4">
                  {uploadedFiles.map(file => {
                    const pl = playlists.find(p => p.fileId === file.id);
                    return (
                      <div key={file.id} className="bg-slate-950 border border-slate-850 p-4 rounded-xl flex items-center justify-between flex-wrap gap-4">
                        <div>
                          <p className="font-bold text-xs truncate max-w-xs">{file.name}</p>
                          <small className="text-[10px] text-slate-400">
                            Parsed: <span className="text-slate-100 font-bold">{file.count}</span> channels ·{' '}
                            {pl?.visibility === 'just' ? '🔒 Staff Restricted' : '📢 Public Guests'}
                          </small>
                        </div>
                        <div className="flex gap-2">
                          <button
                            onClick={() => copyVlcLink(file.id)}
                            className="bg-indigo-950 text-indigo-400 hover:bg-indigo-900 border border-indigo-900 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer flex items-center gap-1.5"
                          >
                            <Copy size={12} />
                            <span>VLC Playlist URL</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: Analytics dashboard charts */}
        {activeTab === 'analytics' && (
          <div className="space-y-6 animate-fade-in text-slate-200">
            {/* Quick overview metric values */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              <div className="bg-slate-950 border border-slate-850 rounded-2xl p-4 text-center">
                <span className="text-2xl block mb-1">🔥</span>
                <span className="text-xs text-slate-400 block">Total Events Block</span>
                <b className="text-2xl font-bold tracking-tight text-white">{analyticsData.total}</b>
              </div>
              <div className="bg-slate-950 border border-slate-850 rounded-2xl p-4 text-center">
                <span className="text-2xl block mb-1">📅</span>
                <span className="text-xs text-slate-400 block">Visits Today</span>
                <b className="text-2xl font-bold tracking-tight text-white">
                  {analyticsData.visits.filter(t => new Date(t) > new Date(Date.now() - 24 * 3600 * 1000)).length}
                </b>
              </div>
              <div className="bg-slate-950 border border-slate-850 rounded-2xl p-4 text-center">
                <span className="text-2xl block mb-1">⏱️</span>
                <span className="text-xs text-slate-400 block">Last Hour</span>
                <b className="text-2xl font-bold tracking-tight text-white">
                  {analyticsData.visits.filter(t => new Date(t) > new Date(Date.now() - 3600 * 1000)).length}
                </b>
              </div>
              <div className="bg-slate-950 border border-slate-850 rounded-2xl p-4 text-center">
                <span className="text-2xl block mb-1">📂</span>
                <span className="text-xs text-slate-400 block">Active Channels</span>
                <b className="text-2xl font-bold tracking-tight text-white">{allChannels.length}</b>
              </div>
              <div className="bg-slate-950 border border-slate-850 rounded-2xl p-4 col-span-2 md:col-span-1 flex flex-col justify-center items-center">
                {isAdmin && (
                  <button
                    onClick={handleResetAnalytics}
                    className="px-3 py-1.5 bg-red-950 border border-red-900 hover:bg-red-905 text-red-400 hover:text-white rounded-lg text-xs font-semibold cursor-pointer text-center"
                  >
                    Reset Analytics
                  </button>
                )}
              </div>
            </div>

            {/* Recharts dynamic Visitor usage curve */}
            <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl">
              <h3 className="text-sm font-bold border-b border-slate-800 pb-3 mb-4 flex items-center gap-2">
                <span>⏱️ Live Visitor Traffic Timeline (Past 7 Days Segment)</span>
              </h3>
              
              <div className="w-full h-64 md:h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={getAnalyticsData()}
                    margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="visitsGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#ee5a24" stopOpacity={0.4}/>
                        <stop offset="95%" stopColor="#ee5a24" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="date" stroke="#64748b" fontSize={11} tickLine={false} />
                    <YAxis stroke="#64748b" fontSize={11} tickLine={false} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', color: '#f8fafc' }}
                    />
                    <Area type="monotone" dataKey="visits" stroke="#ee5a24" strokeWidth={2.5} fillOpacity={1} fill="url(#visitsGrad)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Program category bar charts distribution */}
            <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl">
              <h3 className="text-sm font-bold border-b border-slate-800 pb-3 mb-4">📺 active catalog channel counts by group</h3>
              <div className="w-full h-56">
                <ResponsiveContainer width="100%" height="105%">
                  <BarChart
                    data={categories.filter(c => c !== 'All').map(cat => ({
                      category: cat,
                      count: allChannels.filter(ch => ch.category === cat).length
                    }))}
                    margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="category" stroke="#64748b" fontSize={10} tickLine={false} />
                    <YAxis stroke="#64748b" fontSize={10} tickLine={false} />
                    <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155' }} />
                    <Bar dataKey="count" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: Channel editor */}
        {activeTab === 'channels' && (
          <div className="space-y-4 animate-fade-in">
            {/* Search filter row */}
            <div className="flex flex-col md:flex-row gap-3.5 items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex flex-wrap gap-1 bg-slate-950 p-1.5 rounded-xl border border-slate-850">
                {(['all', 'live', 'movie', 'series'] as const).map((filter) => (
                  <button
                    key={filter}
                    onClick={() => {
                      setChannelFilter(filter);
                      setChannelPage(1);
                    }}
                    className={`px-3 py-1.5 font-bold text-[10px] uppercase rounded-lg cursor-pointer transition-colors ${
                      channelFilter === filter ? 'bg-orange-500 text-white' : 'hover:bg-slate-900 text-slate-400'
                    }`}
                  >
                    {filter === 'all' ? 'All Catalog' : filter}
                  </button>
                ))}
              </div>

              <input
                type="text"
                value={channelSearchTerm}
                onChange={(e) => {
                  setChannelSearchTerm(e.target.value);
                  setChannelPage(1);
                }}
                placeholder="🔍 type keyword to query catalog..."
                className="bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl text-xs outline-none w-full md:max-w-sm"
              />
            </div>

            <div className="font-mono text-center text-xs text-slate-500">
              Found <span className="text-slate-200 font-bold">{adminFilteredChannels.length}</span> channels in this viewport
            </div>

            {/* List Table items */}
            {paginatedChannels.length === 0 ? (
              <div className="text-slate-500 text-center py-10 text-sm">
                No items match your catalog query parameters.
              </div>
            ) : (
              <div className="space-y-2 max-h-[50vh] overflow-y-auto">
                {paginatedChannels.map(ch => (
                  <div key={ch.id} className="bg-slate-950/40 hover:bg-slate-950/80 p-3 rounded-xl border border-slate-850/60 flex items-center justify-between flex-wrap gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-xs truncate text-slate-200">{ch.name}</p>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        <span className="px-1.5 py-0.5 bg-slate-900 border border-slate-850 rounded font-mono text-[9px] uppercase">
                          {ch.sectionType}
                        </span>{' '}
                        · Category:{' '}
                        <span className="text-slate-300 font-semibold">{ch.category || 'General'}</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => loadPreviewStream(ch)}
                        className="bg-purple-950/50 hover:bg-purple-900 text-purple-300 px-2 py-1 rounded text-[10px] cursor-pointer"
                      >
                        Preview Stream
                      </button>

                      {isAdmin && (
                        <div className="flex items-center gap-2">
                          <select
                            value={ch.category}
                            onChange={(e) => handleChannelCategoryChange(ch.id, e.target.value)}
                            className="bg-slate-900 text-slate-300 text-[10.5px] py-1 px-2.5 rounded border border-slate-800 ml-2 outline-none"
                          >
                            {categories.filter(c => c !== 'All').map(c => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>

                          <button
                            onClick={() => handleDeleteChannel(ch)}
                            className="bg-red-950 hover:bg-red-900 border border-red-900 p-1 rounded-md text-red-400"
                            title="Remove channel from active viewports"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Pagination Controls */}
            {totalChanPages > 1 && (
              <div className="flex justify-center items-center gap-4 border-t border-slate-850 pt-3">
                <button
                  disabled={channelPage === 1}
                  onClick={() => setChannelPage(prev => Math.max(1, prev - 1))}
                  className="px-3 py-1.5 bg-slate-800 disabled:opacity-45 hover:bg-slate-700 font-bold rounded-lg text-xs"
                >
                  ◀ Previous
                </button>
                <span className="text-xs text-slate-400 font-mono">
                  {channelPage} / {totalChanPages}
                </span>
                <button
                  disabled={channelPage === totalChanPages}
                  onClick={() => setChannelPage(prev => Math.min(totalChanPages, prev + 1))}
                  className="px-3 py-1.5 bg-slate-800 disabled:opacity-45 hover:bg-slate-705 font-bold rounded-lg text-xs"
                >
                  Next ▶
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 5: Deleted channels repository */}
        {activeTab === 'deleted' && (
          <div className="space-y-4 animate-fade-in max-w-3xl mx-auto">
            <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl">
              <h3 className="text-sm font-bold border-b border-slate-800 pb-3 flex items-center gap-2">
                <AlertTriangle size={15} className="text-yellow-400" />
                <span>🗑️ Hidden / Deleted Stream Items Registry</span>
              </h3>
              <p className="text-[11px] text-slate-400 mt-2">
                Streams matching credentials deleted or toggled inactive are cataloged here. You can purge them or restore.
              </p>

              {deletedChannels.length === 0 ? (
                <div className="text-center p-8 text-slate-500 text-xs mt-3">
                  Nothing currently hidden or isolated. All channels fully accessible.
                </div>
              ) : (
                <div className="space-y-2 mt-4">
                  {deletedChannels.map(ch => (
                    <div key={ch.id} className="bg-slate-950 p-3 rounded-xl border border-slate-850/80 flex justify-between items-center flex-wrap gap-3">
                      <div>
                        <p className="font-semibold text-xs text-slate-300">{ch.name}</p>
                        <span className="text-[9px] bg-red-950 border border-red-900 text-red-400 font-mono px-2 rounded-full font-bold uppercase mt-1 inline-block">
                          {ch.sectionType}
                        </span>
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleRestoreChannel(ch)}
                          className="px-2.5 py-1 bg-green-950 border border-green-900 hover:bg-green-900 text-green-300 font-bold rounded-lg text-xs cursor-pointer flex items-center gap-1"
                        >
                          <CornerUpLeft size={11} />
                          <span>Restore</span>
                        </button>
                        {isAdmin && (
                          <button
                            onClick={() => handlePurgeChannel(ch.id)}
                            className="px-2.5 py-1 bg-red-950 border border-red-900 hover:bg-red-900 text-red-300 font-bold rounded-lg text-xs cursor-pointer"
                          >
                            Purge
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 6: Category Filter labels setup */}
        {activeTab === 'categories' && (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 animate-fade-in max-w-4xl mx-auto">
            {/* Create new label */}
            <div className="md:col-span-5 bg-slate-900 border border-slate-800 p-5 rounded-2xl">
              <h3 className="text-sm font-bold border-b border-slate-800 pb-2">🏷️ Custom Category Labels</h3>
              {isAdmin ? (
                <form onSubmit={handleAddCategory} className="mt-4 space-y-4">
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400 uppercase tracking-wide block">Label Name</label>
                    <input
                      type="text"
                      required
                      value={newCategoryName}
                      onChange={(e) => setNewCategoryName(e.target.value)}
                      placeholder="e.g. Malayalam News"
                      className="w-full bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2 bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white font-bold rounded-xl text-xs cursor-pointer flex justify-center items-center gap-1"
                  >
                    <Plus size={14} />
                    <span>Create Category</span>
                  </button>
                </form>
              ) : (
                <p className="text-xs text-slate-400 mt-2">
                  Staff level read-only mode restricts additions of category groups.
                </p>
              )}
            </div>

            {/* List of custom categories */}
            <div className="md:col-span-7 space-y-6">
              <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl">
                <h3 className="text-sm font-bold border-b border-slate-800 pb-2">📋 Configured labels</h3>
                <div className="space-y-2 mt-4 max-h-60 overflow-y-auto pr-1 scrollbar-thin">
                  {categories.map(cat => (
                    <div key={cat} className="bg-slate-950 p-3 rounded-xl border border-slate-850 flex justify-between items-center">
                      <span className="font-semibold text-xs">{cat}</span>
                      {cat !== 'All' && isAdmin && (
                        <button
                          onClick={() => handleDeleteCategory(cat)}
                          className="p-1 text-red-400 hover:bg-slate-900 rounded cursor-pointer"
                          title="Delete Label"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  ))}
                  {categories.length === 0 && (
                    <p className="text-xs text-slate-500 py-4 text-center">No active categories found</p>
                  )}
                </div>
              </div>

              {/* Deleted Categories History */}
              <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl">
                <h3 className="text-sm font-bold border-b border-slate-800 pb-2 flex items-center gap-1.5 text-orange-400">
                  <RotateCcw size={14} />
                  <span>Deleted Categories (Can Restore)</span>
                </h3>
                <div className="space-y-2 mt-4 max-h-48 overflow-y-auto pr-1 scrollbar-thin">
                  {deletedCategories && deletedCategories.map(cat => (
                    <div key={`deleted-${cat}`} className="bg-slate-950 p-3 rounded-xl border border-slate-850 flex justify-between items-center opacity-75">
                      <span className="font-semibold text-xs line-through text-slate-400">{cat}</span>
                      {isAdmin && (
                        <button
                          onClick={() => handleRestoreCategory(cat)}
                          className="px-2.5 py-1 text-[10px] bg-slate-900 hover:bg-orange-500/10 text-orange-400 border border-slate-800 hover:border-orange-500/30 rounded-lg cursor-pointer transition-colors flex items-center gap-1"
                          title="Restore Label"
                        >
                          <RotateCcw size={10} />
                          <span>Restore</span>
                        </button>
                      )}
                    </div>
                  ))}
                  {(!deletedCategories || deletedCategories.length === 0) && (
                    <p className="text-[11px] text-slate-500 py-4 text-center">No deleted categories to restore</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 7: Staff accounts manager (Admins ONLY) */}
        {activeTab === 'users' && isAdmin && (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 animate-fade-in max-w-4xl mx-auto">
            {/* Form */}
            <div className="md:col-span-5 bg-slate-900 border border-slate-800 p-5 rounded-2xl">
              <h3 className="text-sm font-bold border-b border-slate-800 pb-2">👥 Register New Staff Account</h3>
              <form onSubmit={handleCreateUser} className="mt-4 space-y-4">
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-400 uppercase block tracking-wide">ID/Username</label>
                  <input
                    type="text"
                    required
                    value={newUserName}
                    onChange={(e) => setNewUserName(e.target.value)}
                    placeholder="e.g. system_checker"
                    className="w-full bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl text-sm outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] text-slate-400 uppercase block tracking-wide">Security Password</label>
                  <input
                    type="password"
                    required
                    value={newUserPass}
                    onChange={(e) => setNewUserPass(e.target.value)}
                    placeholder="Provide passwords..."
                    className="w-full bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl text-sm outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] text-slate-400 uppercase block tracking-wide">Privilege Grade</label>
                  <select
                    value={newUserRole}
                    onChange={(e) => setNewUserRole(e.target.value as 'admin' | 'superuser' | 'user')}
                    className="w-full bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl text-xs outline-none cursor-pointer"
                  >
                    <option value="user">👥 Standard User (Full Login & Favorites)</option>
                    <option value="superuser">👁️ Superuser (Read-Only Editor)</option>
                    <option value="admin">🛡️ Administrator (Full write operations)</option>
                  </select>
                </div>

                <button
                  type="submit"
                  className="w-full py-2 bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-750 text-white font-bold rounded-xl text-xs cursor-pointer flex justify-center items-center gap-1"
                >
                  <Users size={13} />
                  <span>Generate Account</span>
                </button>
              </form>
            </div>

            {/* List */}
            <div className="md:col-span-7 bg-slate-900 border border-slate-800 p-5 rounded-2xl">
              <h3 className="text-sm font-bold border-b border-slate-800 pb-2">📋 Authorized Staff registers</h3>
              <div className="space-y-2 mt-4 max-h-[50vh] overflow-y-auto">
                {(Object.entries(usersList) as [string, UserAccount][]).map(([uname, details]) => (
                  <div key={uname} className="bg-slate-950 p-3.5 rounded-xl border border-slate-850 flex justify-between items-center">
                    <div>
                      <p className="font-bold text-xs truncate capitalize text-slate-200">👤 {uname}</p>
                      <span className="inline-block px-2 py-0.5 bg-slate-900 text-slate-400 font-mono text-[9px] rounded-md font-bold uppercase mt-1">
                        {details.role}
                      </span>
                    </div>
                    {uname !== currentUser.username && (
                      <button
                        onClick={() => handleDeleteUser(uname)}
                        className="px-2.5 py-1 bg-red-950 hover:bg-red-900 border border-red-900 text-red-400 rounded-lg text-[11px] font-semibold cursor-pointer"
                      >
                        Delete User
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 8: App Updates OTA */}
        {activeTab === 'updates' && (
          <div className="animate-fade-in max-w-4xl mx-auto w-full">
            <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl">
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center border-b border-slate-800 pb-4 mb-6">
                <div>
                  <h3 className="text-base font-extrabold flex items-center gap-2 text-slate-100">
                    <span className="p-1 px-2.5 bg-gradient-to-r from-teal-500 to-indigo-600 rounded-lg text-xs font-mono uppercase">OTA</span>
                    <span>Android APK / App Updates Manager</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">Broadcast over-the-air updates or links directly onto your active user base screens.</p>
                </div>
                <div className="mt-3 md:mt-0 flex gap-2">
                  <button
                    onClick={() => {
                      setUpdateActive(false);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                      !updateActive ? 'bg-red-500 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    🚫 No Update Screen
                  </button>
                  <button
                    onClick={() => {
                      setUpdateActive(true);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                      updateActive ? 'bg-green-500 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    📢 Active Update Screen
                  </button>
                </div>
              </div>

              {updateLoading ? (
                <div className="py-12 text-center text-xs text-slate-500 font-mono flex flex-col justify-center items-center gap-2">
                  <div className="w-6 h-6 border-2 border-slate-700 border-t-orange-500 rounded-full animate-spin"></div>
                  <span>Syncing OTA values with Firebase Realtime Database...</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* LEFT: Target Configuration Screen */}
                  {!updateActive ? (
                    /* SCREEN A: NO UPDATE ACTIVE PANEL */
                    <div className="md:col-span-2 bg-slate-950 p-6 rounded-xl border border-slate-850 flex flex-col items-center text-center">
                      <div className="p-4 bg-emerald-500/10 text-emerald-400 rounded-full mb-4">
                        <Shield size={36} />
                      </div>
                      <h4 className="text-sm font-extrabold text-emerald-400">Application Status: Normal Operations (No Update screen)</h4>
                      <p className="text-xs text-slate-400 max-w-lg mt-2 leading-relaxed">
                        There is no active app update warning broadcast. Users opening the TV applet can browse live streams, movies, and TV series uninterrupted.
                      </p>
                      <button
                        onClick={() => {
                          setUpdateActive(true);
                        }}
                        className="mt-6 px-4 py-2 bg-slate-900 border border-slate-800 hover:border-slate-700 hover:bg-slate-850 text-slate-300 text-xs font-bold rounded-xl transition-all cursor-pointer"
                      >
                        Activate Update Popup Warning
                      </button>
                    </div>
                  ) : (
                    /* SCREEN B: UPDATE FORM PANEL */
                    <>
                      <div className="bg-slate-950 p-5 rounded-xl border border-slate-850">
                        <h4 className="text-xs font-extrabold text-orange-400 uppercase tracking-widest border-b border-slate-850 pb-2 mb-4">
                          📢 Publish OTA Dialog Broadcast (Update screen)
                        </h4>
                        
                        <div className="space-y-4">
                          <div className="space-y-1.5">
                            <label className="text-[10px] text-slate-400 uppercase font-mono tracking-wider font-bold">New Version Identifier</label>
                            <input
                              type="text"
                              value={updateVersion}
                              onChange={(e) => setUpdateVersion(e.target.value)}
                              placeholder="e.g. v3.3"
                              className="w-full bg-slate-900 border border-slate-800 text-slate-200 px-3.5 py-2.5 rounded-xl text-sm outline-none font-bold"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <label className="text-[10px] text-slate-400 uppercase font-mono tracking-wider font-bold">Downloadable APK Link URL</label>
                            <input
                              type="text"
                              value={updateLink}
                              onChange={(e) => setUpdateLink(e.target.value)}
                              placeholder="e.g. https://domain.com/malayalam-iptv-3.3.apk"
                              className="w-full bg-slate-900 border border-slate-800 text-slate-200 px-3.5 py-2.5 rounded-xl text-xs outline-none font-mono"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <label className="text-[10px] text-slate-400 uppercase font-mono tracking-wider font-bold">Changelog Details / Description</label>
                            <textarea
                              rows={3}
                              value={updateNotes}
                              onChange={(e) => setUpdateNotes(e.target.value)}
                              placeholder="e.g. Critical security updates, faster internal stream player decoding capabilities, and general fixes..."
                              className="w-full bg-slate-900 border border-slate-800 text-slate-200 px-3.5 py-2.5 rounded-xl text-xs outline-none leading-relaxed resize-none font-sans"
                            />
                          </div>

                          <div className="pt-2">
                            <button
                              type="button"
                              onClick={handleSaveUpdate}
                              className="w-full py-3 bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white font-extrabold rounded-xl text-xs transition-transform active:scale-95 cursor-pointer flex justify-center items-center gap-2"
                            >
                              <Save size={14} />
                              <span>Save & Broadcast App Update</span>
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* RIGHT SIDE: LIVE SIMULATED PREVIEW */}
                      <div className="bg-slate-950 p-5 rounded-xl border border-slate-850 flex flex-col justify-between">
                        <div>
                          <h4 className="text-xs font-extrabold text-blue-400 uppercase tracking-widest border-b border-slate-850 pb-2 mb-4">
                            📱 Simulated User View
                          </h4>
                          <p className="text-[11px] text-slate-400 leading-relaxed mb-4">
                            Here is exactly what the user base will see inside their IPTV interface upon checking for updates:
                          </p>

                          {/* App Update Dialog Simulation box */}
                          <div className="bg-slate-900 border border-orange-500/40 p-4 rounded-xl shadow-2xl relative overflow-hidden">
                            <div className="absolute top-0 right-0 w-24 h-24 bg-orange-500/5 rounded-full filter blur-xl"></div>
                            
                            <div className="flex gap-3 items-start">
                              <span className="p-2 bg-orange-500/10 text-orange-400 rounded-lg shrink-0">
                                <RotateCcw size={16} className="animate-spin-slow" />
                              </span>
                              <div>
                                <h5 className="font-bold text-xs text-slate-200">New update available!</h5>
                                <span className="inline-block text-[10px] bg-slate-950 text-orange-400 font-mono px-1.5 py-0.5 rounded mt-1 font-bold">
                                  {updateVersion}
                                </span>
                              </div>
                            </div>

                            <p className="text-[11px] text-slate-400 leading-normal mt-3 bg-slate-950/40 p-2.5 rounded-lg border border-slate-850/50 italic">
                              {updateNotes || "Empty notes... write something to update release log."}
                            </p>

                            <div className="mt-4 flex gap-2">
                              {updateLink ? (
                                <a
                                  href={updateLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex-1 py-1 px-3 bg-orange-600 hover:bg-orange-700 text-white font-bold rounded-lg text-[10px] text-center"
                                >
                                  📥 Install APK
                                </a>
                              ) : (
                                <button className="flex-1 py-1 px-3 bg-slate-800 text-slate-400 font-semibold rounded-lg text-[10px] cursor-not-allowed">
                                  No URL configured
                                </button>
                              )}
                              <button className="py-1 px-3 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold rounded-lg text-[10px] cursor-pointer">
                                Dismiss
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="border-t border-slate-850 pt-4 mt-4 flex items-center justify-between text-[10px] text-slate-500">
                          <span>Status: OTA Push active</span>
                          {updateLink ? <span className="text-green-500 font-bold">✓ URL CONFIGURED</span> : <span className="text-red-500 font-bold">⚠️ NO URL</span>}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
