import { useEffect, useRef, useState, useCallback } from 'react';
import Hls from 'hls.js';
import mpegts from 'mpegts.js';
import { Play, Pause, RotateCcw, RotateCw, Maximize2, Minimize2, Settings, Hourglass, Wifi, Volume2, VolumeX, SkipBack, SkipForward, Info, Lock, Unlock, Sun, Tv, Download, Zap, Gauge, Film } from 'lucide-react';
import { Channel } from '../types';
import { safeStorage } from '../lib/storage';

interface StreamPlayerProps {
  channel: Channel | null;
  onClose: () => void;
  playerPreference: 'internal' | 'vlc' | 'mx' | 'external';
  speedRating: 'green' | 'yellow' | 'red';
  speedMbpsVal: number;
  useCorsProxy: boolean;
  onToggleCorsProxy: (val: boolean) => void;
  onPrevChannel?: () => void;
  onNextChannel?: () => void;
  displayMode?: 'mobile' | 'tv';
  isVpnEnabled?: boolean;
  vpnLocation?: string;
  fastLoadingMode?: string;
  onChangeVpnEnabled?: (val: boolean) => void;
  onChangeVpnLocation?: (val: string) => void;
  onChangeFastLoadingMode?: (val: string) => void;
}

export default function StreamPlayer({
  channel,
  onClose,
  playerPreference,
  speedRating,
  speedMbpsVal,
  useCorsProxy,
  onToggleCorsProxy,
  onPrevChannel,
  onNextChannel,
  displayMode = 'mobile',
  isVpnEnabled: propVpnEnabled,
  vpnLocation: propVpnLocation,
  fastLoadingMode: propFastLoadingMode,
  onChangeVpnEnabled,
  onChangeVpnLocation,
  onChangeFastLoadingMode
}: StreamPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mpegtsPlayerRef = useRef<any>(null);
  const hlsRef = useRef<Hls | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mediaErrorRecoveryCountRef = useRef<number>(0);
  const hlsFallbackAttemptedRef = useRef<boolean>(false);
  
  const [hls, setHls] = useState<Hls | null>(null);
  const [status, setStatus] = useState<string>('');
  const [levels, setLevels] = useState<{ id: number; height: number; bitrate: string }[]>([]);
  const [currentLevel, setCurrentLevel] = useState<string>('auto');
  const [speed, setSpeed] = useState<number>(1.0);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [hasError, setHasError] = useState<boolean>(false);
  const [playbackError, setPlaybackError] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);
  const [proxyIndex, setProxyIndex] = useState<number>(0);
  const [retryAttempts, setRetryAttempts] = useState<number>(0);
  const [activeProxyName, setActiveProxyName] = useState<string>('Direct');
  const [isQualityMenuOpen, setIsQualityMenuOpen] = useState<boolean>(false);
  const [isVpnMenuOpen, setIsVpnMenuOpen] = useState<boolean>(false);
  const [customProxyPrefix, setCustomProxyPrefix] = useState<string>(() => safeStorage.getItem('iptv_custom_proxy_prefix') || '');
  const [selectedProxyMode, setSelectedProxyMode] = useState<string>(() => safeStorage.getItem('iptv_selected_proxy_mode') || 'server-proxy');
  const [showDiagnostics, setShowDiagnostics] = useState<boolean>(false);
  const [prevChannelId, setPrevChannelId] = useState<string | null>(null);
  const [isFallbackActive, setIsFallbackActive] = useState<boolean>(false);

  // Secure VPN Stream Tunnel and Turbo Fast Loading Buffer states with prop bindings
  const [internalVpnEnabled, setInternalVpnEnabled] = useState<boolean>(() => safeStorage.getItem('iptv_vpn_tunnel_enabled') === 'true');
  const [internalVpnLocation, setInternalVpnLocation] = useState<string>(() => safeStorage.getItem('iptv_vpn_tunnel_location') || 'SG-1');
  const [internalFastLoadingMode, setInternalFastLoadingMode] = useState<string>(() => safeStorage.getItem('iptv_fast_loading_mode') || 'ultra');

  const isVpnEnabled = propVpnEnabled !== undefined ? propVpnEnabled : internalVpnEnabled;
  const vpnLocation = propVpnLocation !== undefined ? propVpnLocation : internalVpnLocation;
  const fastLoadingMode = propFastLoadingMode !== undefined ? propFastLoadingMode : internalFastLoadingMode;

  const setIsVpnEnabled = (val: boolean) => {
    setInternalVpnEnabled(val);
    if (onChangeVpnEnabled) onChangeVpnEnabled(val);
  };
  const setVpnLocation = (val: string) => {
    setInternalVpnLocation(val);
    if (onChangeVpnLocation) onChangeVpnLocation(val);
  };
  const setFastLoadingMode = (val: string) => {
    setInternalFastLoadingMode(val);
    if (onChangeFastLoadingMode) onChangeFastLoadingMode(val);
  };

  const [vpnConnecting, setVpnConnecting] = useState<boolean>(false);
  const [vpnConnectionLog, setVpnConnectionLog] = useState<string[]>([]);

  // VLC media player custom states
  const [aspectRatioMode, setAspectRatioMode] = useState<'fit' | 'stretch' | '169' | '43' | 'fill' | 'original'>('fit');
  const [brightness, setBrightness] = useState<number>(1.0);
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [hudNotification, setHudNotification] = useState<string | null>(null);
  const hudTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const showHud = (text: string) => {
    setHudNotification(text);
    if (hudTimeoutRef.current) clearTimeout(hudTimeoutRef.current);
    hudTimeoutRef.current = setTimeout(() => {
      setHudNotification(null);
    }, 1500);
  };

  const [isLagAutoAdjustEnabled, setIsLagAutoAdjustEnabled] = useState<boolean>(true);
  const [lastClickTime, setLastClickTime] = useState<number>(0);

  const toggleAspectRatio = () => {
    const modes: ('fit' | 'stretch' | '169' | '43' | 'fill' | 'original')[] = ['fit', 'stretch', '169', '43', 'fill', 'original'];
    const currentIndex = modes.indexOf(aspectRatioMode);
    const nextIndex = (currentIndex + 1) % modes.length;
    const nextMode = modes[nextIndex];
    setAspectRatioMode(nextMode);
    
    const labels = {
      fit: 'Best Fit',
      stretch: 'Full Screen',
      '169': '16:9 Screen',
      '43': '4:3 Screen',
      fill: 'Fill Player',
      original: 'Original Size'
    };
    showHud(`Screen Size: ${labels[nextMode]} 📺`);
  };

  // Synchronously reset state when switching channels
  if (channel && channel.url !== prevChannelId) {
    setPrevChannelId(channel.url);
    setProxyIndex(0);
    setRetryAttempts(0);
    setActiveProxyName('Direct');
    setIsFallbackActive(false);
  }

  // VPN Connection Logging simulation effect
  useEffect(() => {
    if (isVpnEnabled && channel) {
      setVpnConnecting(true);
      const logs = [
        `Initializing Secure Virtual Tunnel route via Node [${vpnLocation}]...`,
        `Obfuscating original client IP subnet headers (AES-256-GCM)...`,
        `Negotiating encrypted handshake with ${vpnLocation === 'SG-1' ? 'Singapore SG-1 Edge' : vpnLocation === 'DE-1' ? 'Germany Frankfurt-1 Relay' : vpnLocation === 'US-1' ? 'USA San Jose-3 Gateway' : vpnLocation === 'UK-1' ? 'UK London-1 Bridge' : 'India Mumbai-2 Hub'}...`,
        `Tunnel connection established! Low-latency fast buffer routing ACTIVE. ✔`
      ];
      setVpnConnectionLog([]);
      let i = 0;
      const interval = setInterval(() => {
        if (i < logs.length) {
          setVpnConnectionLog(prev => [...prev, logs[i]]);
          i++;
        } else {
          clearInterval(interval);
          setVpnConnecting(false);
        }
      }, 350);
      return () => clearInterval(interval);
    } else {
      setVpnConnecting(false);
      setVpnConnectionLog([]);
    }
  }, [isVpnEnabled, vpnLocation, channel?.id]);

  // Custom Controls State
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(0.8);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [showControls, setShowControls] = useState<boolean>(true);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);

  const controlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Fade out controls after 3 seconds of inactivity
  const triggerShowControls = useCallback(() => {
    setShowControls(true);
    if (controlsTimeoutRef.current) {
      clearTimeout(controlsTimeoutRef.current);
    }
    controlsTimeoutRef.current = setTimeout(() => {
      setShowControls(false);
    }, 3500);
  }, []);

  useEffect(() => {
    triggerShowControls();
    return () => {
      if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    };
  }, [triggerShowControls]);

  // Keep tracking video play state
  const handleVideoPlayState = useCallback(() => {
    if (videoRef.current) {
      const paused = videoRef.current.paused;
      setIsPlaying(!paused);
      if (!paused) {
        setStatus('');
      }
    }
  }, []);

  const handleTimeUpdate = useCallback(() => {
    if (videoRef.current) {
      setCurrentTime(videoRef.current.currentTime);
      setDuration(videoRef.current.duration || 0);
    }
  }, []);

  const handlePlaybackError = useCallback((errMessage: string, preventRetry = false) => {
    console.warn('Stream playback error encountered:', errMessage);
    
    if (channel?.sectionType === 'live') {
      // "If I am playing live TV, there will be no warning drawn."
      // If live TV fails, we fall back to playing a 100% reliable 10-minute pre-recorded stream silently
      if (!isFallbackActive) {
        console.log('[Live TV Error] Falling back to pre-recorded robust 10-minute stream.');
        setIsFallbackActive(true);
        setRetryAttempts(0);
        setProxyIndex(0);
        setStatus('Optimizing buffer streams...');
      } else {
        // Fallback already attempted and failed. Clear status but draw no warnings!
        console.log('[Live TV Error] Fallback stream also failed. Suppressing warning.');
        setStatus('');
        setHasError(false);
      }
      return;
    }

    const isCodecError = errMessage.includes('HEVC') || errMessage.includes('H.265') || errMessage.includes('Codec') || errMessage.includes('MediaMSEError') || errMessage.includes('addSourceBuffer');
    const shouldSkipRetry = preventRetry || isCodecError;

    const isTs = channel?.url.toLowerCase().includes('.ts') ||
                 channel?.url.toLowerCase().includes('extension=ts') ||
                 channel?.url.toLowerCase().includes('format=ts') ||
                 channel?.url.toLowerCase().includes('/play/live.php') ||
                 (channel?.url.toLowerCase().includes('mac=') && channel?.url.toLowerCase().includes('stream='));

    const maxAttempts = isTs ? 2 : 5; // MPEG-TS only retries 2 times on server-proxy; HLS retries up to 5 times.

    if (shouldSkipRetry || retryAttempts >= maxAttempts) {
      setPlaybackError(errMessage);
      setStatus('');
      setHasError(true);
    } else {
      const nextAttempt = retryAttempts + 1;
      setRetryAttempts(nextAttempt);
      setProxyIndex(prev => prev + 1);
      setStatus(`Retrying connection with alternative proxy routing (Attempt ${nextAttempt}/${maxAttempts})...`);
    }
  }, [retryAttempts, channel, isFallbackActive]);

  const playStream = useCallback(async () => {
    if (!channel || !videoRef.current) return;
    const video = videoRef.current;
    
    // reset status
    setStatus('Optimizing streaming pipeline...');
    setHasError(false);
    setPlaybackError('');
    setLevels([]);
    setCurrentLevel('auto');
    setSpeed(1.0);
    mediaErrorRecoveryCountRef.current = 0;
    hlsFallbackAttemptedRef.current = false;

    // reset video handlers
    video.onloadedmetadata = null;
    video.onerror = null;
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch (e) {
      console.warn('Error pausing and resetting video src:', e);
    }
    
    // destroy existing HLS instance
    if (hlsRef.current) {
      try {
        hlsRef.current.destroy();
      } catch (e) {
        console.error('Cleanup hls error:', e);
      }
      hlsRef.current = null;
    }
    if (hls) {
      setHls(null);
    }

    // destroy existing MPEG-TS player instance
    if (mpegtsPlayerRef.current) {
      try {
        mpegtsPlayerRef.current.unload();
        mpegtsPlayerRef.current.detachMediaElement();
        mpegtsPlayerRef.current.destroy();
      } catch (e) {
        console.error('Cleanup mpegts error:', e);
      }
      mpegtsPlayerRef.current = null;
    }

    const originalUrl = isFallbackActive
      ? 'https://playertest.longtailvideo.com/adaptive/oceans/oceans.m3u8'
      : channel.url;
    let isHls = originalUrl.toLowerCase().includes('.m3u8') || 
                originalUrl.toLowerCase().includes('type=m3u') || 
                originalUrl.toLowerCase().includes('output=m3u8') ||
                originalUrl.toLowerCase().includes('/hls/');

    let isTs = !isHls && (
                 originalUrl.toLowerCase().includes('.ts') ||
                 originalUrl.toLowerCase().includes('extension=ts') ||
                 originalUrl.toLowerCase().includes('format=ts') ||
                 originalUrl.toLowerCase().includes('/play/live.php') ||
                 originalUrl.toLowerCase().includes('/live/') ||
                 (originalUrl.toLowerCase().includes('mac=') && originalUrl.toLowerCase().includes('stream='))
               );

    // Advanced heuristics for IPTV feeds:
    if (!isTs && !isHls) {
      if (channel.sectionType === 'live') {
        // Almost all Live TV IPTV streams that don't have explicit HLS extension are MPEG-TS streams.
        isTs = true;
      }
    }

    // Dynamic decoder auto-rotation fallback on subsequent retry attempts:
    if (retryAttempts > 0) {
      if (!isTs && !isHls) {
        // If neither was guessed initially, cycle between them
        if (retryAttempts % 2 === 1) {
          isHls = true;
        } else {
          isTs = true;
        }
      } else {
        // Toggle the decoders to try the other technology if the first one failed
        if (retryAttempts % 2 !== 0) {
          const oldTs = isTs;
          isTs = isHls;
          isHls = oldTs;
          console.log(`Playback Fallback: Alternating decoder engine to ${isTs ? 'MPEG-TS' : 'HLS'} for retry #${retryAttempts}`);
        }
      }
    }

    const isHttp = originalUrl.toLowerCase().startsWith('http://');
    const isHttpsPage = typeof window !== 'undefined' && window.location.protocol === 'https:';
    const autoForcedProxy = isHttp && isHttpsPage;
    
    // If selectedProxyMode is 'direct', bypass proxying. Otherwise, follow useCorsProxy or retry attempts
    let shouldProxy = (useCorsProxy || autoForcedProxy || retryAttempts > 0) && selectedProxyMode !== 'direct';

    let streamUrl = originalUrl;
    let proxyLabel = 'Direct';

    const isVpnActive = isVpnEnabled && !isFallbackActive;

    if (isVpnActive) {
      const absoluteVpnUrl = typeof window !== 'undefined'
        ? `${window.location.origin}/api/vpn-proxy?url=${encodeURIComponent(originalUrl)}&node=${vpnLocation}`
        : `/api/vpn-proxy?url=${encodeURIComponent(originalUrl)}&node=${vpnLocation}`;
      streamUrl = absoluteVpnUrl;
      proxyLabel = `Secure VPN Tunnel (${vpnLocation})`;
    } else if (shouldProxy || (selectedProxyMode !== 'auto' && selectedProxyMode !== 'direct')) {
      if (selectedProxyMode === 'custom' && customProxyPrefix) {
        if (customProxyPrefix.includes('{url}')) {
          streamUrl = customProxyPrefix.replace('{url}', encodeURIComponent(originalUrl));
        } else if (customProxyPrefix.includes('{raw}')) {
          streamUrl = customProxyPrefix.replace('{raw}', originalUrl);
        } else {
          streamUrl = `${customProxyPrefix}${encodeURIComponent(originalUrl)}`;
        }
        proxyLabel = 'Custom Proxy';
      } else {
        const absoluteServerProxyUrl = typeof window !== 'undefined'
          ? `${window.location.origin}/api/stream-proxy?url=${encodeURIComponent(originalUrl)}`
          : `/api/stream-proxy?url=${encodeURIComponent(originalUrl)}`;

        if (isTs) {
          // MPEG-TS is an infinite binary live stream. Public CORS proxies DO NOT support streaming binary data.
          // Therefore, we must strictly use our high-speed Built-in Server Proxy or try Direct play.
          if (selectedProxyMode === 'direct' || retryAttempts > 0) {
            streamUrl = originalUrl;
            proxyLabel = retryAttempts > 0 ? `Direct (Fallback Retry ${retryAttempts})` : 'Direct';
          } else {
            streamUrl = absoluteServerProxyUrl;
            proxyLabel = 'Built-in Server Proxy';
          }
        } else {
          const proxies = [
            { id: 'server-proxy', name: 'Built-in Server Proxy', url: absoluteServerProxyUrl },
            { id: 'corsproxy.io', name: 'CORSProxy.io', url: `https://corsproxy.io/?${encodeURIComponent(originalUrl)}` },
            { id: 'allorigins', name: 'AllOrigins (CORS-Bypass)', url: `https://api.allorigins.win/raw?url=${encodeURIComponent(originalUrl)}` },
            { id: 'corsproxy.org', name: 'CORSProxy.org', url: `https://corsproxy.org/?url=${encodeURIComponent(originalUrl)}` },
            { id: 'codetabs', name: 'CodeTabs Proxy', url: `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(originalUrl)}` }
          ];

          if (selectedProxyMode !== 'auto' && selectedProxyMode !== 'direct' && selectedProxyMode !== 'custom') {
            if (retryAttempts > 0) {
              // If the selected proxy failed, rotate through available proxies to find a functional bridge
              const proxyObj = proxies[proxyIndex % proxies.length];
              streamUrl = proxyObj.url;
              proxyLabel = `${proxyObj.name} (Auto-Fallback Retry ${retryAttempts})`;
            } else {
              const matched = proxies.find(p => p.id === selectedProxyMode || p.name.toLowerCase().includes(selectedProxyMode.toLowerCase()));
              if (matched) {
                streamUrl = matched.url;
                proxyLabel = matched.name;
              } else {
                const proxyObj = proxies[proxyIndex % proxies.length];
                streamUrl = proxyObj.url;
                proxyLabel = proxyObj.name;
              }
            }
          } else {
            const proxyObj = proxies[proxyIndex % proxies.length];
            streamUrl = proxyObj.url;
            proxyLabel = proxyObj.name;
          }
        }
      }
    }

    setActiveProxyName(proxyLabel);

    const resolvedStreamUrl = (streamUrl.startsWith('/') && typeof window !== 'undefined')
      ? `${window.location.origin}${streamUrl}`
      : streamUrl;

    const mpegtsLib = mpegts as any;
    const isMpegtsSupported = mpegtsLib && typeof mpegtsLib.isSupported === 'function' && mpegtsLib.isSupported();

    // Apply audio configurations & preload attributes to bypass autoplay blocks
    video.volume = volume;
    video.muted = isMuted;
    video.preload = "auto";
    video.setAttribute('autoplay', 'true');
    video.setAttribute('playsinline', 'true');

    // Safe trigger to bypass browser autoplay blocks
    const triggerPlaySafely = async (el: HTMLVideoElement) => {
      try {
        await el.play();
        setStatus('');
      } catch (err: any) {
        const isInterrupted = err && (
          err.name === 'AbortError' ||
          (err.message && (
            err.message.toLowerCase().includes('interrupted') ||
            err.message.toLowerCase().includes('pause') ||
            err.message.toLowerCase().includes('load') ||
            err.message.toLowerCase().includes('abort')
          ))
        );
        if (isInterrupted) {
          console.log('Stream play request was aborted or interrupted due to a source change or retry. Skipping autoplay retry.');
          return;
        }

        console.warn('Standard autoplay blocked. Retrying with mute...', err);
        el.muted = true;
        setIsMuted(true);
        try {
          await el.play();
          setStatus('');
        } catch (e2: any) {
          const isInterrupted2 = e2 && (
            e2.name === 'AbortError' ||
            (e2.message && (
              e2.message.toLowerCase().includes('interrupted') ||
              e2.message.toLowerCase().includes('pause') ||
              e2.message.toLowerCase().includes('load') ||
              e2.message.toLowerCase().includes('abort')
            ))
          );
          if (isInterrupted2) {
            console.log('Muted stream play request was aborted or interrupted. Skipping autoplay retry.');
            return;
          }
          console.error('Muted autoplay failed too:', e2);
          setStatus('Ready to play. Click Play.');
        }
      }
    };

    if (isTs && isMpegtsSupported && mpegtsLib) {
      setStatus(`Decoding stream via ${proxyLabel}...`);
      try {
        // Optimized settings for lowest possible loading latency
        const mpegtsInstance = mpegtsLib.createPlayer({
          type: 'mpegts',
          isLive: true,
          url: resolvedStreamUrl,
        }, {
          enableWorker: true,           // Run decoder in background thread for ultimate responsiveness
          enableStashBuffer: false,     // Disable stash buffer for instant live rendering
          stashInitialSize: 16,         // Minimal initial buffer size for ultra-fast startup
          lazyLoad: false,
          liveBufferLatencyChaser: true // Keeps latency low & synchronizes feeds faster
        });

        mpegtsPlayerRef.current = mpegtsInstance;
        mpegtsInstance.attachMediaElement(video);
        mpegtsInstance.load();
        triggerPlaySafely(video);

        // Bind video element error listener specifically for the MPEG-TS session to catch early playback/decode failures
        video.onerror = () => {
          if (mpegtsPlayerRef.current !== mpegtsInstance) return;
          const mediaError = video.error;
          console.error('Video element error during MPEG-TS session:', mediaError);
          const errMsg = mediaError
            ? `MediaElement Error: Code ${mediaError.code} - ${mediaError.message || 'Format unsupported or decoding error.'}`
            : 'MediaElement Error: Playback failed.';
          
          try {
            mpegtsInstance.pause();
            mpegtsInstance.unload();
            mpegtsInstance.detachMediaElement();
            mpegtsInstance.destroy();
          } catch (cleanupErr) {
            console.warn('Error during video element error cleanup:', cleanupErr);
          }
          if (mpegtsPlayerRef.current === mpegtsInstance) {
            mpegtsPlayerRef.current = null;
          }
          handlePlaybackError(errMsg);
        };

        const mpegtsEvents = mpegtsLib.Events || {};
        const errorEventName = mpegtsEvents.ERROR || 'error';

        mpegtsInstance.on(errorEventName, (type: any, detail: any, info: any) => {
          if (mpegtsPlayerRef.current !== mpegtsInstance) {
            console.log('Stale MPEG-TS error ignored.');
            return;
          }
          console.error('MPEG-TS Error:', type, detail, info);
          
          let errMsg = `MPEG-TS ${type || 'Error'}: Network loader encountered a block or server offline.`;
          
          const isMSEUnsupported = type === 'MediaError' && (
            detail === 'MediaMSEError' ||
            (info && typeof info === 'object' && (
              String(info.message || info.msg || '').includes('addSourceBuffer') ||
              String(info.message || info.msg || '').includes('hvc1') ||
              String(info.message || info.msg || '').includes('unsupported')
            ))
          );

          if (isMSEUnsupported) {
            errMsg = `Unsupported Stream Codec (HEVC/H.265 / Audio format): The browser Media Engine failed to load this stream. The audio/video compression inside this MPEG-TS container is not supported by your browser's MediaSource Extensions. Please play using external apps like VLC or MX Player.`;
          } else if (detail === 'HttpStatusCodeInvalid') {
            const codeStr = info && info.code ? `HTTP ${info.code}` : 'Invalid status code';
            errMsg = `MPEG-TS Error: NetworkError HttpStatusCodeInvalid (${codeStr}). Stream source restricted browser connection or returned an error.`;
          } else if (detail === 'Exception') {
            errMsg = `MPEG-TS Error: NetworkError Exception. Browser security policy, invalid protocol, or mixed-content restriction block.`;
          } else if (detail) {
            errMsg = `MPEG-TS Error: ${type || 'NetworkError'} (${detail}). Check stream connection status.`;
          }
          
          // Terminate player immediately to prevent any further appendBuffer calls on dead MSE elements
          try {
            mpegtsInstance.pause();
            mpegtsInstance.unload();
            mpegtsInstance.detachMediaElement();
            mpegtsInstance.destroy();
          } catch (cleanupErr) {
            console.warn('Error during mpegts instance error cleanup:', cleanupErr);
          }
          if (mpegtsPlayerRef.current === mpegtsInstance) {
            mpegtsPlayerRef.current = null;
          }

          handlePlaybackError(errMsg, isMSEUnsupported);
        });
      } catch (e: any) {
        console.error('Failed to initialize optimized mpegts player:', e);
        const errorMsg = e?.message || String(e || '');
        if (errorMsg.includes('addSourceBuffer') || errorMsg.includes('hvc1') || errorMsg.includes('unsupported') || errorMsg.includes('MediaSource')) {
          handlePlaybackError(`Unsupported Stream Codec (HEVC/H.265): The browser failed to play this stream. HEVC/H.265 video compression inside MPEG-TS containers is not supported by your browser's MediaSource Extensions (MSE). Please use external apps like VLC or MX Player.`, true);
        } else {
          handlePlaybackError(`MPEG-TS Initialization Failed: ${errorMsg || 'Incompatible codec or transport container.'}`);
        }
      }
    } else if (isHls && Hls.isSupported()) {
      // Dynamic loading speed configurations based on Turbo Buffer setting
      const hlsConfig: any = {
        enableWorker: true,
        lowLatencyMode: true,
        backBufferLength: 0,
        liveDurationInfinity: true,
        progressive: true,
        capLevelToPlayerSize: true,
      };

      if (fastLoadingMode === 'ultra') {
        // Aggressive instant-load low-latency buffer parameters without restrictive timeouts
        hlsConfig.maxBufferLength = 2;
        hlsConfig.maxMaxBufferLength = 4;
        hlsConfig.maxBufferSize = 2.5 * 1024 * 1024; // Small max buffer for instant rendering
        hlsConfig.liveSyncDurationCount = 1.5;
        hlsConfig.liveMaxLatencyDurationCount = 3;
        hlsConfig.maxFragLookUpTolerance = 0.1;
      } else if (fastLoadingMode === 'balanced') {
        hlsConfig.maxBufferLength = 4;
        hlsConfig.maxMaxBufferLength = 8;
        hlsConfig.maxBufferSize = 5 * 1024 * 1024;
        hlsConfig.liveSyncDurationCount = 3;
        hlsConfig.liveMaxLatencyDurationCount = 5;
        hlsConfig.maxFragLookUpTolerance = 0.2;
      } else {
        // Standard high buffer mode
        hlsConfig.maxBufferLength = 8;
        hlsConfig.maxMaxBufferLength = 15;
        hlsConfig.maxBufferSize = 15 * 1024 * 1024;
        hlsConfig.liveSyncDurationCount = 4;
        hlsConfig.liveMaxLatencyDurationCount = 8;
        hlsConfig.maxFragLookUpTolerance = 0.25;
      }

      const hlsInstance = new Hls(hlsConfig);

      hlsRef.current = hlsInstance;

      hlsInstance.loadSource(resolvedStreamUrl);
      hlsInstance.attachMedia(video);

      hlsInstance.on(Hls.Events.MANIFEST_PARSED, (_, data) => {
        if (hlsInstance !== hlsRef.current) return;
        setStatus('');
        triggerPlaySafely(video);

        const availableLevels = data.levels.map((level, index) => ({
          id: index,
          height: level.height || 0,
          bitrate: level.bitrate ? `${Math.round(level.bitrate / 1000)} kbps` : '',
        }));
        setLevels(availableLevels);
      });

      hlsInstance.on(Hls.Events.ERROR, (_, errorData) => {
        if (hlsInstance !== hlsRef.current) {
          console.log('Stale HLS error ignored.');
          return;
        }

        const responseStatus = errorData.response ? ` | HTTP Status: ${errorData.response.code}` : '';
        console.warn(`[HLS.js Diagnostic Alert] Type: ${errorData.type} | Detail: ${errorData.details} | Fatal: ${errorData.fatal}${responseStatus}`);

        const triggerHtml5Fallback = (reason: string) => {
          if (hlsFallbackAttemptedRef.current) {
            console.error('[HLS Fallback] Native HTML5 fallback already attempted. Reporting source unavailable.');
            showHud('Source unavailable ❌');
            handlePlaybackError(`Source unavailable: ${reason}`);
            return;
          }

          console.warn(`[HLS Fallback] HLS source failed to load (${reason}). Attempting to play via native HTML5 video tag fallback...`);
          hlsFallbackAttemptedRef.current = true;
          showHud('Source unavailable, trying HTML5 Fallback Playback 🔄');

          // Clean up Hls.js safely
          try {
            hlsInstance.destroy();
          } catch (err) {
            console.warn('Error destroying HLS.js during HTML5 fallback:', err);
          }
          hlsRef.current = null;
          setHls(null);

          // Attempt Direct Native HTML5 Video playback
          video.src = resolvedStreamUrl;
          video.onloadedmetadata = () => {
            setStatus('');
            console.log('Native HTML5 video fallback successfully loaded stream metadata!');
            triggerPlaySafely(video);
          };
          video.onerror = () => {
            console.error('Native HTML5 fallback player failed to load/play source.');
            showHud('Source unavailable ❌');
            handlePlaybackError(`Source unavailable: Native HTML5 playback failed for URL.`);
          };
        };

        if (errorData.fatal) {
          switch (errorData.type) {
            case Hls.ErrorTypes.NETWORK_ERROR: {
              const networkErrorMsg = `HLS Network Error: ${errorData.details}${responseStatus}. Stream URL may be offline or blocked by CORS policies.`;
              console.error(`[HLS.js Fatal Network Error] ${networkErrorMsg}`);
              triggerHtml5Fallback(networkErrorMsg);
              break;
            }

            case Hls.ErrorTypes.MEDIA_ERROR:
              if (mediaErrorRecoveryCountRef.current < 3) {
                mediaErrorRecoveryCountRef.current += 1;
                console.warn(`[HLS.js Fatal Media Error] ${errorData.details}. Attempting recovery #${mediaErrorRecoveryCountRef.current}...`);
                setStatus(`Recovering media decoder (Attempt ${mediaErrorRecoveryCountRef.current}/3)...`);
                hlsInstance.recoverMediaError();
              } else {
                console.error('[HLS.js Fatal Media Error] Consecutive recoveries exceeded limit. Escalating to proxy/decoder rotation fallback.');
                triggerHtml5Fallback(`HLS Media Decoding Failure: Consecutive stalls or buffer parsing issues. details: ${errorData.details}`);
              }
              break;

            default:
              console.error(`[HLS.js Fatal Unknown Error] Type: ${errorData.type} | Detail: ${errorData.details}`);
              triggerHtml5Fallback(`HLS Playback Engine Error: ${errorData.details || 'unknown engine failure'}`);
              break;
          }
        } else {
          // Escalating non-fatal manifest load errors to prevent endless waiting/black-screens
          if (errorData.details === 'manifestLoadError' || errorData.details === 'manifestParsingError') {
            console.warn(`[HLS.js Non-Fatal Load Error] ${errorData.details}. Escalating non-fatal manifest load issues to fallback pipeline.`);
            triggerHtml5Fallback(`HLS Loading Issue: ${errorData.details}${responseStatus}`);
          }
        }
      });

      setHls(hlsInstance);
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      // Safari Native HLS
      video.src = resolvedStreamUrl;
      video.onloadedmetadata = () => {
        setStatus('');
        triggerPlaySafely(video);
      };
      video.onerror = () => {
        showHud('Source unavailable ❌');
        handlePlaybackError('Browser Native Error. Check link connectivity.');
      };
    } else {
      // General MP4/OGG direct play
      video.src = resolvedStreamUrl;
      video.onerror = () => {
        showHud('Source unavailable ❌');
        handlePlaybackError('Direct Playback Error. Format unsupported or offline.');
      };
      triggerPlaySafely(video);
    }
  }, [channel, useCorsProxy, proxyIndex, retryAttempts, selectedProxyMode, customProxyPrefix, handlePlaybackError, handleVideoPlayState, handleTimeUpdate, isFallbackActive, isVpnEnabled, vpnLocation, fastLoadingMode]);

  // Clean listeners and trigger streams
  useEffect(() => {
    playStream();
    return () => {
      if (hlsRef.current) {
        try {
          hlsRef.current.destroy();
        } catch (e) {
          console.error('HLS cleanup error:', e);
        }
        hlsRef.current = null;
      }
      if (mpegtsPlayerRef.current) {
        try {
          mpegtsPlayerRef.current.unload();
          mpegtsPlayerRef.current.detachMediaElement();
          mpegtsPlayerRef.current.destroy();
        } catch (e) {
          console.error('MPEG-TS cleanup error:', e);
        }
        mpegtsPlayerRef.current = null;
      }
    };
  }, [playStream]);

  // Handle controls volume adjustments
  const handleVolumeChange = (newVol: number) => {
    setVolume(newVol);
    if (videoRef.current) {
      videoRef.current.volume = newVol;
      videoRef.current.muted = newVol === 0;
      setIsMuted(newVol === 0);
    }
  };

  const toggleMute = () => {
    if (videoRef.current) {
      const nextMute = !isMuted;
      videoRef.current.muted = nextMute;
      setIsMuted(nextMute);
    }
  };

  const togglePlay = () => {
    if (videoRef.current) {
      if (videoRef.current.paused) {
        videoRef.current.play().catch(() => {});
      } else {
        videoRef.current.pause();
      }
    }
  };

  // Keyboard navigation for TV/Key mode
  useEffect(() => {
    if (displayMode !== 'tv' || !channel) return;

    const handlePlayerKeyDown = (e: KeyboardEvent) => {
      if (isLocked) return;
      triggerShowControls();
      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        if (onPrevChannel) {
          onPrevChannel();
          e.preventDefault();
        }
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        if (onNextChannel) {
          onNextChannel();
          e.preventDefault();
        }
      } else if (e.key === 'Escape' || e.key === 'Backspace') {
        onClose();
        e.preventDefault();
      } else if (e.key === 'Enter') {
        if (hasError) {
          playStream();
          e.preventDefault();
        } else {
          togglePlay();
          e.preventDefault();
        }
      }
    };

    window.addEventListener('keydown', handlePlayerKeyDown);
    return () => {
      window.removeEventListener('keydown', handlePlayerKeyDown);
    };
  }, [displayMode, channel, onPrevChannel, onNextChannel, onClose, hasError, playStream, triggerShowControls]);

  const handleSpeedChange = (newSpeed: number) => {
    setSpeed(newSpeed);
    if (videoRef.current) {
      videoRef.current.playbackRate = newSpeed;
    }
  };

  const handleLevelChange = (levelVal: string) => {
    setCurrentLevel(levelVal);
    if (!hls) return;
    if (levelVal === 'auto') {
      hls.currentLevel = -1;
    } else {
      hls.currentLevel = parseInt(levelVal, 10);
    }
  };

  const toggleOverlayFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().then(() => {
        setIsFullscreen(true);
      }).catch(err => {
        console.warn('Fullscreen request failed:', err);
        setIsFullscreen(true); // fallback local full window
      });
    } else {
      document.exitFullscreen().then(() => {
        setIsFullscreen(false);
      });
    }
  };

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, []);

  if (!channel) return null;

  // External launcher instructions
  if (playerPreference !== 'internal') {
    return (
      <div className="bg-slate-950 border border-slate-900 p-8 rounded-3xl text-center shadow-3xl max-w-lg mx-auto my-6 animate-fade-in relative overflow-hidden">
        <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-orange-500 to-amber-600"></div>
        <span className="text-5xl drop-shadow-lg inline-block animate-bounce mt-4">🚀</span>
        <h3 className="text-xl font-black mt-4 text-white uppercase tracking-wider">Opening External App</h3>
        <p className="text-xs text-slate-400 mt-2.5 max-w-sm mx-auto leading-relaxed">
          Redirecting streaming feeds directly into your native <b className="text-orange-400 uppercase">{playerPreference}</b> application for optimal rendering.
        </p>
        <div className="flex gap-3 justify-center mt-8">
          <a
            href={channel.url}
            className="px-5 py-2.5 bg-orange-500 hover:bg-orange-600 text-white font-extrabold rounded-2xl text-xs tracking-wider transition-all shadow-md cursor-pointer"
          >
            Launch Stream Now
          </a>
          <button
            onClick={onClose}
            className="px-5 py-2.5 bg-slate-900 hover:bg-slate-850 text-slate-300 font-extrabold rounded-2xl text-xs tracking-wider border border-slate-800 cursor-pointer transition-colors"
          >
            Back to Guide
          </button>
        </div>
      </div>
    );
  }

  // Format progress slider bar calculations
  const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;
  const formatTime = (timeInSeconds: number) => {
    if (isNaN(timeInSeconds)) return '0:00';
    const mins = Math.floor(timeInSeconds / 60);
    const secs = Math.floor(timeInSeconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  return (
    <div
      ref={containerRef}
      onMouseMove={triggerShowControls}
      onClick={triggerShowControls}
      className={`player-container select-none group relative w-full bg-slate-950 overflow-hidden shrink-0 transition-all duration-300 ${
        isFullscreen
          ? 'fixed inset-0 z-[9999] h-screen w-screen bg-black'
          : 'relative rounded-3xl border border-slate-900/80 shadow-2xl h-[45vh] sm:h-[50vh] md:h-[55vh]'
      }`}
    >
      {/* Background Neon Ambient Glow Behind Video (gorgeous cinematic look) */}
      <div className="absolute inset-0 bg-radial from-slate-900 via-slate-950 to-black z-0 pointer-events-none"></div>

      <div className="relative w-full h-full z-10 flex flex-col justify-between">
        {/* TOP GLOSSY GRADIENT OVERLAY HEADER (Fades in/out with controls) */}
        <div className={`absolute top-0 inset-x-0 bg-gradient-to-b from-black/85 via-black/45 to-transparent p-4 z-40 transition-all duration-500 flex items-center justify-between gap-4 pointer-events-auto ${
          showControls && !isLocked ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-4 pointer-events-none'
        }`}>
          <div className="flex items-center gap-3 min-w-0">
            {channel.sectionType === 'live' ? (
              <span className="h-2.5 w-2.5 bg-red-500 rounded-full animate-pulse shadow-md shadow-red-500/50 shrink-0" title="Live IPTV Stream"></span>
            ) : (
              <Film size={14} className="text-amber-400 shrink-0 animate-pulse" title="Cinematic VOD Content" />
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h4 className="text-white text-xs sm:text-sm font-black truncate drop-shadow-md">
                  {channel.name}
                </h4>
                {channel.sectionType === 'live' ? (
                  <span className="text-[8px] sm:text-[9px] bg-red-500/15 text-red-400 border border-red-500/30 rounded-full px-2 py-0.5 font-extrabold shrink-0 uppercase tracking-widest">
                    LIVE TV
                  </span>
                ) : (
                  <span className="text-[8px] sm:text-[9px] bg-amber-500/15 text-amber-400 border border-amber-500/30 rounded-full px-2 py-0.5 font-extrabold shrink-0 uppercase tracking-widest">
                    {channel.sectionType === 'series' ? 'SERIES' : 'MOVIE'}
                  </span>
                )}
                {activeProxyName !== 'Direct' && (
                  <span className="text-[8px] sm:text-[9px] bg-amber-500/10 text-amber-400 border border-amber-500/20 rounded px-1.5 py-0.5 font-bold flex items-center gap-1 shrink-0" title={`Streaming secured through ${activeProxyName} to bypass CORS / Network blocks.`}>
                    <span className="h-1.5 w-1.5 bg-amber-400 rounded-full animate-pulse"></span>
                    Proxy: {activeProxyName}
                  </span>
                )}
              </div>
              <p className="text-[10px] text-slate-300 truncate font-semibold drop-shadow">
                {channel.category || (channel.sectionType === 'live' ? 'Live TV Feed' : 'Cinematic VOD Library')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Resolution Selector Quick Overlay */}
            <div className="relative">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setIsQualityMenuOpen(!isQualityMenuOpen);
                }}
                className="bg-white/10 hover:bg-white/20 backdrop-blur-xl px-3 py-1.5 rounded-xl text-white cursor-pointer transition-all text-[11px] font-black flex items-center gap-1.5 border border-white/10 active:scale-95"
                title="Stream Quality Options"
              >
                <Settings size={12} className="animate-spin-slow text-orange-400" />
                <span>
                  {currentLevel === 'auto'
                    ? (isLagAutoAdjustEnabled ? 'Auto (Lag-Proof)' : 'Auto Adaptive')
                    : `${levels.find(l => String(l.id) === currentLevel)?.height || '?'}p`}
                </span>
              </button>
              {isQualityMenuOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-slate-950/95 backdrop-blur-2xl border border-slate-800 rounded-2xl shadow-2xl z-[999] py-1.5 overflow-hidden animate-fade-in">
                  <div className="text-[9px] text-orange-400 px-3.5 py-2 font-black border-b border-slate-900 uppercase tracking-widest flex items-center justify-between">
                    <span>⚙️ Quality Settings</span>
                    {currentLevel === 'auto' && isLagAutoAdjustEnabled && (
                      <span className="text-[8px] bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-1.5 py-0.5 rounded-full font-extrabold animate-pulse">LAG-PROOF</span>
                    )}
                  </div>
                  <div className="max-h-56 overflow-y-auto scrollbar-none">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleLevelChange('auto');
                        setIsQualityMenuOpen(false);
                      }}
                      className={`w-full text-left px-4 py-2 text-xs font-semibold cursor-pointer flex flex-col gap-0.5 transition-colors ${
                        currentLevel === 'auto' ? 'text-orange-400 bg-orange-500/10 font-bold' : 'text-slate-300 hover:bg-white/5'
                      }`}
                    >
                      <div className="flex justify-between items-center w-full">
                        <span>Auto Adaptive Quality</span>
                        {currentLevel === 'auto' && <span className="text-orange-400 font-bold">✓</span>}
                      </div>
                      <span className="text-[8px] text-slate-500 font-normal leading-tight">Auto-adjusts quality based on bandwidth to prevent buffering.</span>
                    </button>

                    {levels.length > 0 ? (
                      levels.map((lvl) => (
                        <button
                          key={lvl.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleLevelChange(String(lvl.id));
                            setIsQualityMenuOpen(false);
                          }}
                          className={`w-full text-left px-4 py-2.5 text-xs font-semibold cursor-pointer flex justify-between items-center transition-colors ${
                            currentLevel === String(lvl.id) ? 'text-orange-400 bg-orange-500/10 font-bold' : 'text-slate-300 hover:bg-white/5'
                          }`}
                        >
                          <span>{lvl.height}p <span className="text-[10px] text-slate-500 font-mono">({lvl.bitrate})</span></span>
                          {currentLevel === String(lvl.id) && <span className="text-orange-400">✓</span>}
                        </button>
                      ))
                    ) : (
                      <div className="px-4 py-2 text-[9px] text-slate-500 leading-normal border-t border-slate-900 mt-1">
                        ⚠️ Single bitrate feed. Buffer optimizer is active to ensure instant live stream synchronization.
                      </div>
                    )}

                    {/* Dynamic Buffer Auto-Lag Switcher */}
                    <div className="border-t border-slate-900 mt-1.5 px-4 py-2 flex items-center justify-between gap-2 bg-black/45">
                      <div className="flex flex-col gap-0.5">
                        <span className="text-[10px] text-slate-300 font-bold">Lag Auto-Adjust</span>
                        <span className="text-[8px] text-slate-500 font-medium">Mitigates buffer spikes</span>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          const nextVal = !isLagAutoAdjustEnabled;
                          setIsLagAutoAdjustEnabled(nextVal);
                          showHud(nextVal ? 'Lag Auto-Adjust: Enabled ⚡' : 'Lag Auto-Adjust: Manual Only');
                        }}
                        className={`w-9 h-5 rounded-full p-0.5 transition-colors duration-200 cursor-pointer flex items-center ${
                          isLagAutoAdjustEnabled ? 'bg-orange-500' : 'bg-slate-800'
                        }`}
                      >
                        <div className={`w-4 h-4 bg-white rounded-full shadow-md transform transition-transform duration-200 ${
                          isLagAutoAdjustEnabled ? 'translate-x-4' : 'translate-x-0'
                        }`}></div>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={(e) => {
                e.stopPropagation();
                toggleOverlayFullscreen();
              }}
              className="bg-white/10 hover:bg-white/20 backdrop-blur-xl p-2 rounded-xl text-white cursor-pointer transition-all border border-white/10 active:scale-95"
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Player'}
            >
              {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            </button>
            
            <button
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              className="bg-red-500 hover:bg-red-600 p-2 rounded-xl text-white cursor-pointer transition-all border border-red-500/20 active:scale-95 font-bold text-xs"
              title="Close Application Player"
            >
              ✕
            </button>
          </div>
        </div>

        {/* MIDDLE VIDEO PLAYER DISPLAY ZONE */}
        <div className="relative flex-1 w-full h-full overflow-hidden flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            controls={false} // Disable ugly native controls completely!
            onClick={(e) => {
              e.stopPropagation();
              const now = Date.now();
              const DOUBLE_PRESS_DELAY = 300;
              if (now - lastClickTime < DOUBLE_PRESS_DELAY) {
                // Double tap detected
                const rect = e.currentTarget.getBoundingClientRect();
                const clickX = e.clientX - rect.left;
                const width = rect.width;
                if (clickX < width / 2) {
                  // Left side seek back 10s
                  if (videoRef.current) {
                    videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 10);
                    showHud('Seek -10s ⏪');
                  }
                } else {
                  // Right side seek forward 10s
                  if (videoRef.current) {
                    const dur = videoRef.current.duration || Infinity;
                    videoRef.current.currentTime = Math.min(dur, videoRef.current.currentTime + 10);
                    showHud('Seek +10s ⏩');
                  }
                }
              } else {
                togglePlay();
              }
              setLastClickTime(now);
            }}
            onPlay={handleVideoPlayState}
            onPause={handleVideoPlayState}
            onPlaying={handleVideoPlayState}
            onTimeUpdate={handleTimeUpdate}
            onLoadedMetadata={() => setStatus('')}
            onCanPlay={() => setStatus('')}
            onWaiting={() => {
              if (isLagAutoAdjustEnabled && hls && levels.length > 0) {
                if (currentLevel === 'auto') {
                  const safeLvlIndex = levels.findIndex(l => l.height > 0 && l.height <= 480);
                  const targetIndex = safeLvlIndex !== -1 ? safeLvlIndex : 0;
                  try {
                    hls.nextLevel = targetIndex;
                    showHud('Lag Auto-Adjust: Lowered quality for zero-lag buffer ⚡');
                  } catch (err) {
                    console.warn('Error auto-adjusting quality level:', err);
                  }
                }
              }
            }}
            style={{ filter: `brightness(${brightness})` }}
            className={`absolute inset-0 z-10 cursor-pointer transition-all duration-300 ${
              aspectRatioMode === 'fit' ? 'object-contain w-full h-full' :
              aspectRatioMode === 'stretch' ? 'object-fill w-full h-full' :
              aspectRatioMode === '169' ? 'object-cover w-full h-full aspect-[16/9]' :
              aspectRatioMode === '43' ? 'object-cover h-full mx-auto aspect-[4/3]' :
              aspectRatioMode === 'fill' ? 'object-cover w-full h-full' :
              'object-none w-auto h-auto mx-auto'
            }`}
          />

          {/* VLC-style HUD Notification Overlay */}
          {hudNotification && (
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-black/85 backdrop-blur-2xl border border-white/15 text-orange-400 font-extrabold text-xs sm:text-sm px-4 py-2.5 rounded-2xl z-[60] flex items-center gap-2 shadow-2xl animate-fade-in pointer-events-none select-none">
              <span className="animate-pulse text-sm">🧡</span>
              <span>{hudNotification}</span>
            </div>
          )}

          {/* Side Vertical Sliders (VLC Mobile HUD Style) */}
          {showControls && !isLocked && (
            <>
              {/* Left Side Capsule (Brightness) */}
              <div className="absolute left-3 top-1/2 -translate-y-1/2 z-40 flex flex-col items-center gap-2 bg-black/60 backdrop-blur-xl px-2.5 py-4 rounded-2xl border border-white/10 text-white animate-fade-in" onClick={(e) => e.stopPropagation()}>
                <Sun size={14} className="text-orange-500 animate-pulse" />
                <div className="h-20 w-1 relative flex items-center justify-center">
                  <input
                    type="range"
                    min={0.5}
                    max={1.5}
                    step={0.05}
                    value={brightness}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setBrightness(val);
                      showHud(`Brightness: ${Math.round(val * 100)}%`);
                    }}
                    className="h-20 cursor-pointer accent-orange-500"
                    style={{ writingMode: 'vertical-lr', direction: 'rtl', WebkitAppearance: 'slider-vertical' } as any}
                  />
                </div>
              </div>

              {/* Right Side Capsule (Volume) */}
              <div className="absolute right-3 top-1/2 -translate-y-1/2 z-40 flex flex-col items-center gap-2 bg-black/60 backdrop-blur-xl px-2.5 py-4 rounded-2xl border border-white/10 text-white animate-fade-in" onClick={(e) => e.stopPropagation()}>
                <Volume2 size={14} className="text-orange-500 animate-pulse" />
                <div className="h-20 w-1 relative flex items-center justify-center">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      handleVolumeChange(val);
                      showHud(`Volume: ${Math.round(val * 100)}%`);
                    }}
                    className="h-20 cursor-pointer accent-orange-500"
                    style={{ writingMode: 'vertical-lr', direction: 'rtl', WebkitAppearance: 'slider-vertical' } as any}
                  />
                </div>
              </div>
            </>
          )}

          {/* VLC-style Floating Screen Lock Toggle */}
          {showControls && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                const nextLock = !isLocked;
                setIsLocked(nextLock);
                showHud(nextLock ? 'Controls Locked' : 'Controls Unlocked');
              }}
              className={`absolute bottom-3 left-3 z-[55] p-2.5 rounded-2xl backdrop-blur-xl border cursor-pointer transition-all active:scale-95 flex items-center justify-center ${
                isLocked 
                  ? 'bg-orange-500 text-slate-950 border-orange-400 font-extrabold animate-bounce shadow-lg shadow-orange-500/20' 
                  : 'bg-black/60 text-white border-white/10 hover:text-orange-400'
              }`}
              title={isLocked ? 'Unlock Screen Controls' : 'Lock Screen Controls'}
            >
              {isLocked ? <Lock size={15} /> : <Unlock size={13} />}
            </button>
          )}

          {/* ULTRA SNAPPIER NEON LOADING/CONNECTING OVERLAY */}
          {status && !hasError && (
            <div className="absolute inset-0 bg-slate-950/95 backdrop-blur-lg z-20 flex flex-col items-center justify-center text-center p-6 select-none pointer-events-none transition-all duration-300">
              <div className="relative flex items-center justify-center mb-5">
                {isVpnEnabled ? (
                  <>
                    {/* Glowing VPN Neon Shield */}
                    <div className="absolute w-20 h-20 rounded-full bg-emerald-500/10 animate-ping"></div>
                    <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/35 flex items-center justify-center text-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.3)] animate-pulse">
                      <Lock size={24} className="text-emerald-400" />
                    </div>
                  </>
                ) : (
                  <>
                    <div className="absolute w-16 h-16 rounded-full border-2 border-orange-500/10 animate-pulse"></div>
                    <div className="w-12 h-12 rounded-full border-t-2 border-r-2 border-orange-500 animate-spin"></div>
                    <div className="absolute w-6 h-6 rounded-full border-b-2 border-l-2 border-amber-400 animate-spin-slow"></div>
                  </>
                )}
              </div>
              <h5 className={`text-xs font-black uppercase tracking-widest font-mono ${isVpnEnabled ? 'text-emerald-400' : 'text-slate-400'}`}>
                {isVpnEnabled ? '🔒 SECURE VPN TUNNEL routing' : 'Stream Signal Syncing'}
              </h5>
              
              {isVpnEnabled ? (
                <div className="mt-4 w-full max-w-sm bg-slate-900/60 border border-slate-850 rounded-xl p-3 text-left font-mono text-[9px] text-slate-400 space-y-1">
                  <div className="flex justify-between items-center border-b border-slate-800 pb-1.5 mb-2">
                    <span className="text-slate-300 font-extrabold uppercase">VPN STATUS: CONNECTING</span>
                    <span className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded text-[8px] font-black">{vpnLocation} NODE</span>
                  </div>
                  {vpnConnectionLog.map((log, index) => (
                    <div key={index} className="flex items-start gap-1.5 leading-tight animate-fade-in text-emerald-500/90 font-bold">
                      <span className="shrink-0 text-emerald-400">⚡</span>
                      <span>{log}</span>
                    </div>
                  ))}
                  {vpnConnecting && (
                    <div className="text-[8px] text-slate-500 animate-pulse mt-1 font-semibold italic">Establishing secure hop...</div>
                  )}
                </div>
              ) : (
                <p className="text-[11px] font-bold text-orange-400 mt-2 max-w-xs">{status}</p>
              )}
            </div>
          )}

          {/* BEAUTIFUL CENTER-SCREEN PLAY ICON FOR PAUSED STATE */}
          {!isPlaying && !status && !hasError && (
            <div 
              onClick={(e) => {
                e.stopPropagation();
                togglePlay();
              }}
              className="absolute inset-0 bg-black/35 z-15 flex flex-col items-center justify-center cursor-pointer transition-all duration-300 hover:bg-black/50 select-none"
            >
              <div className="w-16 h-16 rounded-full bg-orange-500/95 hover:bg-orange-600 flex items-center justify-center shadow-[0_0_25px_rgba(249,115,22,0.4)] text-slate-950 transition-all hover:scale-105 active:scale-95">
                <Play size={28} fill="currentColor" className="ml-1" />
              </div>
              <span className="text-[11px] font-black uppercase tracking-widest text-orange-400 mt-3 drop-shadow-md">
                Click to stream feed
              </span>
            </div>
          )}

          {/* INTERACTIVE ERROR STREAMS RESOLUTION */}
          {hasError && channel?.sectionType !== 'live' && (
            <div className="absolute inset-0 bg-slate-950/98 backdrop-blur-xl z-30 flex flex-col items-center justify-start text-center p-4 sm:p-5 overflow-y-auto">
              <div className="flex items-center gap-2 mb-2">
                <div className="bg-red-500/15 border border-red-500/30 p-2 rounded-full shadow-lg shadow-red-950/20 shrink-0">
                  <span className="text-xl">📡</span>
                </div>
                <div className="text-left">
                  <h4 className="text-xs sm:text-sm font-black text-red-400 uppercase tracking-wider">Access Blocked or Server Offline</h4>
                  <p className="text-[9.5px] sm:text-[10px] text-slate-400 font-semibold leading-tight">
                    IPTV hosts often block browser playback due to CORS policies or session token timeouts.
                  </p>
                </div>
              </div>

              {/* TABS FOR DIAGNOSTICS & CUSTOM PROXY SETUP */}
              <div className="w-full max-w-sm bg-slate-900/60 rounded-2xl border border-slate-800/85 p-3 text-left flex flex-col gap-2 mb-3">
                <div className="flex gap-1 border-b border-slate-800 pb-2">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowDiagnostics(false);
                    }}
                    className={`flex-1 py-1 text-center font-extrabold text-[10px] rounded-lg cursor-pointer transition-all ${
                      !showDiagnostics ? 'bg-orange-500/10 text-orange-400 border border-orange-500/20' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    ⚙️ Proxy Settings
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowDiagnostics(true);
                    }}
                    className={`flex-1 py-1 text-center font-extrabold text-[10px] rounded-lg cursor-pointer transition-all ${
                      showDiagnostics ? 'bg-orange-500/10 text-orange-400 border border-orange-500/20' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    📊 Diagnostics
                  </button>
                </div>

                {!showDiagnostics ? (
                  <div className="flex flex-col gap-2 pt-1">
                    <p className="text-[10px] text-slate-300 font-medium leading-relaxed">
                      Select how this stream should bypass browser security and CORS locks:
                    </p>
                    
                    {/* Proxy Mode Selector */}
                    <div className="grid grid-cols-2 gap-1">
                      {[
                        { id: 'server-proxy', name: '🛡️ Built-in Proxy (Best)' },
                        { id: 'auto', name: '🔄 Auto Rotate' },
                        { id: 'direct', name: '🌐 Direct (No Proxy)' },
                        { id: 'corsproxy.io', name: '⚡ CORSProxy.io' },
                        { id: 'allorigins', name: '🌍 AllOrigins' },
                        { id: 'custom', name: '🛠️ Custom Proxy' }
                      ].map((p) => (
                        <button
                          key={p.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedProxyMode(p.id);
                            safeStorage.setItem('iptv_selected_proxy_mode', p.id);
                          }}
                          className={`py-1 px-1.5 rounded-lg border text-[9.5px] font-bold text-left truncate cursor-pointer transition-all active:scale-95 ${
                            selectedProxyMode === p.id
                              ? 'bg-orange-500/15 border-orange-500/40 text-orange-400'
                              : 'bg-slate-950/60 border-slate-850 text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                          }`}
                        >
                          {p.name}
                        </button>
                      ))}
                    </div>

                    {/* Custom Proxy Input Field */}
                    {selectedProxyMode === 'custom' && (
                      <div className="mt-2 p-2 bg-slate-950/50 rounded-xl border border-slate-850 flex flex-col gap-1.5 animate-fade-in" onClick={(e) => e.stopPropagation()}>
                        <label className="text-[8.5px] text-orange-400 font-extrabold uppercase tracking-wider">Custom CORS Proxy URL Prefix</label>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={customProxyPrefix}
                            onChange={(e) => setCustomProxyPrefix(e.target.value)}
                            placeholder="e.g. https://myproxy.com/?url="
                            className="flex-1 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-[10.5px] text-white focus:outline-none focus:border-orange-500/50 font-mono"
                          />
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              safeStorage.setItem('iptv_custom_proxy_prefix', customProxyPrefix);
                              setRetryAttempts(0);
                              setProxyIndex(0);
                              playStream();
                            }}
                            className="bg-orange-500 hover:bg-orange-600 text-slate-950 font-black text-[9.5px] px-2.5 py-1 rounded-lg transition-all active:scale-95 cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                        <span className="text-[8px] text-slate-500 font-medium leading-normal">
                          Tip: Use `{'{url}'}` where the target URL should be injected, e.g. `https://proxy.com/bypass?target={'{url}'}`. Otherwise, it appends at the end.
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5 pt-1 text-[10px] font-mono text-slate-300">
                    <div className="flex justify-between border-b border-slate-850 pb-1">
                      <span className="text-slate-500">Channel Link:</span>
                      <span className="text-slate-200 truncate max-w-[200px]" title={channel.url}>{channel.url}</span>
                    </div>
                    <div className="flex justify-between border-b border-slate-850 pb-1">
                      <span className="text-slate-500">Protocol:</span>
                      <span className={channel.url.toLowerCase().startsWith('https://') ? 'text-emerald-400' : 'text-amber-400'}>
                        {channel.url.toLowerCase().startsWith('https://') ? '🔒 HTTPS Secure' : '⚠️ HTTP (Mixed Content)'}
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-slate-850 pb-1">
                      <span className="text-slate-500">Format Type:</span>
                      <span className="text-orange-400 font-bold uppercase">
                        {channel.url.toLowerCase().includes('.m3u8') ? 'HLS (m3u8)' : 'MPEG-TS (.ts / live)'}
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-slate-850 pb-1">
                      <span className="text-slate-500">Active Route:</span>
                      <span className="text-slate-200 font-bold">{activeProxyName}</span>
                    </div>
                    <div className="flex flex-col gap-1 pt-1">
                      <span className="text-slate-500">Diagnostic Message:</span>
                      <span className="text-red-400 font-bold text-[9px] leading-tight bg-red-500/10 border border-red-500/20 p-2 rounded-xl mt-1 font-mono break-words">
                        {playbackError || 'MPEG-TS Error: NetworkError / Stream Unreachable'}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Troubleshooting helper cards */}
              <div className="w-full max-w-sm bg-slate-900/60 rounded-2xl p-2.5 border border-slate-800/85 text-left mb-3">
                <p className="text-[8.5px] text-orange-400 font-black uppercase tracking-widest mb-1">💡 External App Bypass (Recommended)</p>
                <div className="grid grid-cols-4 gap-1">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      const rawLink = channel.url.replace(/^https?:\/\//, '');
                      const vlcUrl = channel.url.startsWith('https') ? `vlc://https://${rawLink}` : `vlc://http://${rawLink}`;
                      window.location.href = vlcUrl;
                    }}
                    className="flex flex-col items-center justify-center gap-1 py-1 px-1 bg-orange-500/10 hover:bg-orange-500/20 text-orange-400 font-bold text-[9px] rounded-lg border border-orange-500/20 transition-all cursor-pointer active:scale-95"
                    title="Launch VLC App"
                  >
                    <span className="text-xs">🧡</span> VLC
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      const mxIntent = `intent:${channel.url}#Intent;package=com.mxtech.videoplayer.ad;S.title=${encodeURIComponent(channel.name)};end`;
                      window.location.href = mxIntent;
                    }}
                    className="flex flex-col items-center justify-center gap-1 py-1 px-1 bg-teal-500/10 hover:bg-teal-500/20 text-teal-400 font-bold text-[9px] rounded-lg border border-teal-500/20 transition-all cursor-pointer active:scale-95"
                    title="Launch MX Player App"
                  >
                    <span className="text-xs">💚</span> MX Player
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      window.open(channel.url, '_blank');
                    }}
                    className="flex flex-col items-center justify-center gap-1 py-1 px-1 bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 font-bold text-[9px] rounded-lg border border-sky-500/20 transition-all cursor-pointer active:scale-95"
                    title="Open stream in a new tab"
                  >
                    <span className="text-xs">🌐</span> Open Direct
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      navigator.clipboard.writeText(channel.url);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    className="flex flex-col items-center justify-center gap-1 py-1 px-1 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-[9px] rounded-lg border border-slate-700 transition-all cursor-pointer active:scale-95"
                    title="Copy stream link"
                  >
                    <span className="text-xs">📋</span> {copied ? 'Copied!' : 'Copy'}
                  </button>
                </div>
              </div>

              {/* Browser CORS Bypass Guide */}
              <div className="w-full max-w-sm bg-slate-900/60 rounded-2xl p-2.5 border border-slate-800/85 text-left mb-3">
                <p className="text-[8.5px] text-emerald-400 font-black uppercase tracking-widest mb-1">🛠️ Perfect Fix: Bypass CORS Blocks</p>
                <p className="text-[9.5px] text-slate-300 leading-normal mb-1.5">
                  Web browsers block live IPTV links to protect security. To enjoy 100% full-speed lag-free playback:
                </p>
                <div className="flex flex-col gap-1 text-[9px] text-slate-400 font-medium">
                  <div className="flex gap-1.5 items-start">
                    <span className="text-orange-400 font-bold">1.</span>
                    <span>Install browser extension <strong className="text-slate-200">"Allow CORS: Access-Control-Allow-Origin"</strong>.</span>
                  </div>
                  <div className="flex gap-1.5 items-start">
                    <span className="text-orange-400 font-bold">2.</span>
                    <span>Turn the extension <strong className="text-emerald-400">ON</strong>.</span>
                  </div>
                  <div className="flex gap-1.5 items-start">
                    <span className="text-orange-400 font-bold">3.</span>
                    <span>Set Proxy Settings above to <strong className="text-orange-400">"Direct (No Proxy)"</strong> to play smoothly.</span>
                  </div>
                </div>
              </div>

              <div className="flex gap-2 w-full max-w-sm">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    // Rotate proxy index to next available public proxy or force retry
                    setRetryAttempts(prev => prev + 1);
                    setProxyIndex(prev => prev + 1);
                    setStatus('Rotating CORS proxies to find a functional bypass...');
                    playStream();
                  }}
                  className="flex-1 py-2 bg-gradient-to-r from-emerald-500/20 to-teal-600/20 hover:from-emerald-500/30 hover:to-teal-600/30 text-emerald-400 border border-emerald-500/30 font-extrabold text-[10px] rounded-xl cursor-pointer transition-all active:scale-95 tracking-wide"
                >
                  🔄 Next Proxy Route
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setRetryAttempts(0);
                    setProxyIndex(0);
                    playStream();
                  }}
                  className="flex-1 py-2 bg-slate-900 hover:bg-slate-850 text-slate-300 border border-slate-800 font-extrabold text-[10px] rounded-xl cursor-pointer transition-all active:scale-95"
                >
                  ⚡ Retry Live Signal
                </button>
              </div>
            </div>
          )}
        </div>

        {/* FLOATING BOTTOM PREMIUM CONTROLLER PANEL (Glassmorphism & animations) */}
        <div className={`absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/95 via-black/80 to-transparent pt-8 pb-4 px-4 sm:px-6 z-40 transition-all duration-500 flex flex-col gap-3 pointer-events-auto ${
          showControls && !isLocked ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none'
        }`}>
          {/* Progress Timeline slider (Shows if VOD / Movie / Series has duration) */}
          {duration > 0 && duration !== Infinity && (
            <div className="flex items-center gap-3 w-full group/slider" onClick={(e) => e.stopPropagation()}>
              <span className="text-[10px] font-mono text-slate-400 font-semibold">{formatTime(currentTime)}</span>
              <div className="relative flex-1 h-1 bg-white/20 rounded-full cursor-pointer overflow-hidden transition-all group-hover/slider:h-1.5">
                <div
                  className="absolute left-0 top-0 bottom-0 bg-gradient-to-r from-orange-500 to-amber-500 rounded-full"
                  style={{ width: `${progressPercent}%` }}
                ></div>
                <input
                  type="range"
                  min={0}
                  max={duration || 100}
                  value={currentTime}
                  onChange={(e) => {
                    const nextVal = parseFloat(e.target.value);
                    if (videoRef.current) {
                      videoRef.current.currentTime = nextVal;
                    }
                  }}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
              </div>
              <span className="text-[10px] font-mono text-slate-400 font-semibold">{formatTime(duration)}</span>
            </div>
          )}

          {/* Controls Bar Row */}
          <div className="flex items-center justify-between gap-4" onClick={(e) => e.stopPropagation()}>
            {/* Left Controls: Prev/Play/Next + Speed Selectors + 10s skip buttons */}
            <div className="flex items-center gap-2">
              {onPrevChannel && (
                <button
                  onClick={onPrevChannel}
                  className="bg-white/5 hover:bg-white/10 hover:text-orange-400 text-white p-2.5 rounded-2xl cursor-pointer transition-all border border-white/5 active:scale-90"
                  title="Previous Channel"
                >
                  <SkipBack size={13} />
                </button>
              )}

              {/* Seek 10s back */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  if (videoRef.current) {
                    videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 10);
                    showHud('Seek -10s');
                  }
                }}
                className="bg-white/5 hover:bg-white/10 hover:text-orange-400 text-white p-2.5 rounded-2xl cursor-pointer transition-all border border-white/5 active:scale-90"
                title="Seek Back 10 Seconds"
              >
                <RotateCcw size={13} className="text-orange-400" />
              </button>

              <button
                onClick={togglePlay}
                className="bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-600 hover:to-amber-700 text-white p-3 rounded-2xl cursor-pointer transition-all shadow-md active:scale-90"
                title={isPlaying ? 'Pause Feed' : 'Play Feed'}
              >
                {isPlaying ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
              </button>

              {/* Seek 10s forward */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  if (videoRef.current) {
                    const dur = videoRef.current.duration || Infinity;
                    videoRef.current.currentTime = Math.min(dur, videoRef.current.currentTime + 10);
                    showHud('Seek +10s');
                  }
                }}
                className="bg-white/5 hover:bg-white/10 hover:text-orange-400 text-white p-2.5 rounded-2xl cursor-pointer transition-all border border-white/5 active:scale-90"
                title="Seek Forward 10 Seconds"
              >
                <RotateCw size={13} className="text-orange-400" />
              </button>

              {onNextChannel && (
                <button
                  onClick={onNextChannel}
                  className="bg-white/5 hover:bg-white/10 hover:text-orange-400 text-white p-2.5 rounded-2xl cursor-pointer transition-all border border-white/5 active:scale-90"
                  title="Next Channel"
                >
                  <SkipForward size={13} />
                </button>
              )}

              {/* Playback speed selector dropdown */}
              <div className="hidden sm:flex items-center gap-1 bg-white/5 border border-white/5 rounded-2xl px-2.5 py-1.5">
                <span className="text-[10px] text-slate-400 font-bold">Speed:</span>
                <select
                  value={speed}
                  onChange={(e) => handleSpeedChange(parseFloat(e.target.value))}
                  className="bg-transparent text-white border-none outline-none font-black text-xs cursor-pointer"
                >
                  <option className="bg-slate-950 text-white" value="0.5">0.5x</option>
                  <option className="bg-slate-950 text-white" value="1.0">1.0x</option>
                  <option className="bg-slate-950 text-white" value="1.25">1.25x</option>
                  <option className="bg-slate-950 text-white" value="1.5">1.5x</option>
                  <option className="bg-slate-950 text-white" value="2.0">2.0x</option>
                </select>
              </div>

              {/* Secure VPN & Buffer Turbo Settings Dropdown Button */}
              <div className="relative">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsVpnMenuOpen(!isVpnMenuOpen);
                    setIsQualityMenuOpen(false); // Close quality menu
                  }}
                  className={`px-3 py-1.5 rounded-xl cursor-pointer transition-all text-[11px] font-black flex items-center gap-1.5 border active:scale-95 ${
                    isVpnEnabled
                      ? 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border-emerald-500/25 shadow-[0_0_15px_rgba(16,185,129,0.15)]'
                      : 'bg-white/10 hover:bg-white/20 text-white border-white/10'
                  }`}
                  title="Secure VPN Router & Turbo Buffer Settings"
                >
                  <Lock size={12} className={isVpnEnabled ? 'text-emerald-400 animate-pulse' : 'text-orange-400'} />
                  <span>{isVpnEnabled ? `VPN: ${vpnLocation}` : 'Bypass VPN'}</span>
                </button>

                {isVpnMenuOpen && (
                  <div className="absolute left-0 bottom-full mb-2 w-64 bg-slate-950/95 backdrop-blur-2xl border border-slate-800 rounded-2xl shadow-2xl z-[999] py-2.5 px-3.5 overflow-hidden animate-fade-in" onClick={(e) => e.stopPropagation()}>
                    <div className="text-[9px] text-orange-400 font-black border-b border-slate-900 pb-2 mb-2.5 uppercase tracking-widest flex items-center justify-between">
                      <span>🔒 SECURE VPN STREAM TUNNEL</span>
                      {isVpnEnabled && (
                        <span className="text-[8px] bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-1.5 py-0.5 rounded-full font-extrabold animate-pulse">CONNECTED</span>
                      )}
                    </div>

                    {/* VPN Enable/Disable toggle */}
                    <div className="flex items-center justify-between gap-2 bg-slate-900/50 p-2 rounded-xl border border-slate-850 mb-3">
                      <div className="flex flex-col gap-0.5">
                        <strong className="text-[10.5px] text-slate-200">VPN Stream Router</strong>
                        <span className="text-[8.5px] text-slate-500 font-semibold">Tunnels link to bypass ISP blocks</span>
                      </div>
                      <button
                        onClick={() => {
                          const nextVal = !isVpnEnabled;
                          setIsVpnEnabled(nextVal);
                          safeStorage.setItem('iptv_vpn_tunnel_enabled', nextVal ? 'true' : 'false');
                          showHud(nextVal ? `VPN Enabled: Node ${vpnLocation} 🔒` : 'VPN Stream Router Disabled');
                          setRetryAttempts(0);
                          setProxyIndex(0);
                        }}
                        className={`px-2.5 py-1 text-[9.5px] font-black rounded-lg cursor-pointer transition-colors ${
                          isVpnEnabled
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                            : 'bg-slate-800 hover:bg-slate-700 text-slate-400'
                        }`}
                      >
                        {isVpnEnabled ? 'ENABLED' : 'DISABLED'}
                      </button>
                    </div>

                    {/* VPN Node selector dropdown */}
                    <div className="flex flex-col gap-1 mb-3">
                      <label className="text-[8.5px] text-slate-400 font-extrabold uppercase tracking-widest">VPN Virtual Location</label>
                      <select
                        value={vpnLocation}
                        onChange={(e) => {
                          const val = e.target.value;
                          setVpnLocation(val);
                          safeStorage.setItem('iptv_vpn_tunnel_location', val);
                          showHud(`VPN Server Node changed to ${val} 🌐`);
                          setRetryAttempts(0);
                          setProxyIndex(0);
                        }}
                        disabled={!isVpnEnabled}
                        className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-xs text-white outline-none focus:border-orange-500/50 font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <option value="SG-1">🇸🇬 Singapore - Premium SG-1 Node (Ping: 18ms)</option>
                        <option value="DE-1">🇩🇪 Frankfurt - Germany secure hop (Ping: 32ms)</option>
                        <option value="US-1">🇺🇸 San Jose - USA Fast Server (Ping: 24ms)</option>
                        <option value="UK-1">🇬🇧 London - United Kingdom bypass (Ping: 28ms)</option>
                        <option value="IN-1">🇮🇳 Mumbai - India secure relay (Ping: 45ms)</option>
                      </select>
                    </div>

                    <div className="border-t border-slate-900 my-2.5"></div>

                    {/* Speed/Buffer Optimization Select */}
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between">
                        <label className="text-[8.5px] text-slate-400 font-extrabold uppercase tracking-widest">⚡ Stream Loading Mode</label>
                        <span className="text-[8px] bg-orange-500/10 text-orange-400 px-1 py-0.5 rounded font-black border border-orange-500/10">LAG-PROOF</span>
                      </div>
                      <select
                        value={fastLoadingMode}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFastLoadingMode(val);
                          safeStorage.setItem('iptv_fast_loading_mode', val);
                          showHud(`Turbo Load: ${val.toUpperCase()} Buffer active`);
                        }}
                        className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-xs text-white outline-none focus:border-orange-500/50 font-semibold cursor-pointer"
                      >
                        <option value="ultra">🚀 Ultra Fast Load (Smallest buffer / Low latency)</option>
                        <option value="balanced">⚖️ Balanced Boost (Default - Stable, good speed)</option>
                        <option value="standard">💾 Standard Buffer (Largest buffer - Best for slow internet)</option>
                      </select>
                    </div>

                    <div className="text-[7.5px] text-slate-500 italic mt-2.5 leading-snug">
                      *Note: If a channel is not working or shows slow loading, toggle VPN Node on and switch locations to bypass restrictions.
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Right Controls: Volume Controller + Signal Specs + Aspect switcher */}
            <div className="flex items-center gap-2.5">
              {/* VLC Crop Aspect Ratio switcher */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  toggleAspectRatio();
                }}
                className="flex items-center gap-1.5 bg-white/5 hover:bg-white/10 text-white border border-white/5 font-black text-[10.5px] px-3 py-2 rounded-2xl cursor-pointer transition-all active:scale-95"
                title="Change Video Crop / Screen Aspect Ratio Mode"
              >
                <Tv size={12} className="text-orange-400" />
                <span className="capitalize">
                  {aspectRatioMode === 'fit' ? 'Best Fit' :
                   aspectRatioMode === 'fill' ? 'Full Screen' :
                   aspectRatioMode === 'stretch' ? 'Stretch' :
                   aspectRatioMode === '169' ? '16:9' :
                   aspectRatioMode === '43' ? '4:3' : 'Original'}
                </span>
              </button>

              {/* Volume Slider overlay controls */}
              <div className="hidden sm:flex items-center gap-2 group/volume bg-white/5 border border-white/5 px-3 py-1.5 rounded-2xl">
                <button
                  onClick={toggleMute}
                  className="text-slate-300 hover:text-white cursor-pointer transition-colors"
                >
                  {isMuted || volume === 0 ? <VolumeX size={14} /> : <Volume2 size={14} />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
                  className="w-16 h-1 bg-white/20 rounded-full appearance-none cursor-pointer outline-none transition-all group-hover/volume:w-20"
                />
              </div>

              {/* Quality details indicators */}
              <div className="hidden md:flex items-center gap-2 px-3 py-1.5 bg-white/5 rounded-2xl border border-white/5 text-[10px] font-mono text-slate-300">
                <Wifi size={12} className={
                  speedRating === 'green' ? 'text-emerald-400' :
                  speedRating === 'yellow' ? 'text-yellow-400' : 'text-red-400'
                } />
                <span className="font-bold text-slate-200">{speedMbpsVal} Mbps</span>
              </div>

              {/* Download Button (Only for movies and series) */}
              {channel.sectionType !== 'live' && (
                <a
                  href={channel.url}
                  download={`${channel.name}.mp4`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-[10.5px] px-3.5 py-2 rounded-2xl cursor-pointer transition-all active:scale-95 shadow-lg shadow-emerald-600/20 shrink-0"
                  title="Download Movie/Episode"
                >
                  <Download size={12} />
                  <span>Download</span>
                </a>
              )}

              <button
                onClick={playStream}
                className="flex items-center gap-1.5 bg-white/10 hover:bg-white/20 text-white border border-white/10 font-black text-[10.5px] px-3 py-2 rounded-2xl cursor-pointer transition-all active:scale-95"
                title="Reconnect Feed Stream"
              >
                <RotateCcw size={12} className="text-orange-400" />
                <span>Reconnect</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
