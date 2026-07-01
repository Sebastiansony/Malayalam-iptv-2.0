import express from "express";
import path from "path";
import http from "http";
import https from "https";
import { URL } from "url";
import { createServer as createViteServer } from "vite";
import zlib from "zlib";

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Health check
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  // Global CORS middleware for API endpoints
  app.use((req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "*");
    if (req.method === "OPTIONS") {
      return res.sendStatus(204);
    }
    next();
  });

  // Robust, low-latency, streaming-capable IPTV proxy with recursive redirect following
  app.get("/api/stream-proxy", (req, res) => {
    let targetUrl = req.query.url as string;
    
    // Rescue/Fallback: Extract target URL from raw original URL string to avoid parameter truncation on nested query strings
    const rawUrl = req.originalUrl;
    const urlMatch = rawUrl.match(/[?&]url=([^#]+)/);
    if (urlMatch && urlMatch[1]) {
      try {
        const decoded = decodeURIComponent(urlMatch[1]);
        if (decoded.startsWith("http://") || decoded.startsWith("https://")) {
          targetUrl = decoded;
        }
      } catch (e) {
        console.warn("Proxy url rescue decoding failed:", e);
      }
    }

    if (!targetUrl) {
      return res.status(400).send("URL is required");
    }

    const maxRedirects = 5;

    function fetchStream(currentUrl: string, redirectCount: number) {
      if (redirectCount > maxRedirects) {
        return res.status(502).send("Error: Too many redirects from target server.");
      }

      try {
        const parsedUrl = new URL(currentUrl);
        const requestLibrary = parsedUrl.protocol === "https:" ? https : http;

        // Spoof user-agent, referer, and origin to bypass basic hotlinking protections
        const headers: Record<string, string> = {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Accept": "*/*",
          "Accept-Encoding": "gzip, deflate, br, identity",
          "Referer": parsedUrl.origin + "/",
          "Origin": parsedUrl.origin
        };

        // Forward range requests for smooth seeking and playback
        if (req.headers.range) {
          headers["Range"] = req.headers.range;
        }

        const proxyReq = requestLibrary.request(
          currentUrl,
          {
            method: "GET",
            headers,
            rejectUnauthorized: false, // Bypass SSL certificate issues common with local IPTV servers
            timeout: 10000, // 10 seconds connection timeout
          },
          (proxyRes) => {
            // Handle redirects (301, 302, 303, 307, 308)
            const statusCode = proxyRes.statusCode || 200;
            if (statusCode >= 300 && statusCode < 400 && proxyRes.headers.location) {
              let redirectUrl = proxyRes.headers.location;
              // Handle relative paths
              if (!redirectUrl.startsWith("http://") && !redirectUrl.startsWith("https://")) {
                redirectUrl = new URL(redirectUrl, currentUrl).href;
              }
              console.log(`Following redirect to: ${redirectUrl} (${redirectCount + 1}/${maxRedirects})`);
              return fetchStream(redirectUrl, redirectCount + 1);
            }

            // Set permissive CORS headers to guarantee seamless local streaming
            res.setHeader("Access-Control-Allow-Origin", "*");
            res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
            res.setHeader("Access-Control-Allow-Headers", "*");

            const contentType = proxyRes.headers["content-type"] || "";
            const isPlaylist = currentUrl.toLowerCase().includes(".m3u8") || 
                               contentType.toLowerCase().includes("mpegurl") || 
                               contentType.toLowerCase().includes("m3u8");

            if (isPlaylist) {
              // Read, parse and rewrite .m3u8 HLS playlists to route relative tracks/segments through this proxy
              const contentEncoding = proxyRes.headers["content-encoding"] || "";
              let decompressStream: NodeJS.ReadableStream = proxyRes;

              if (contentEncoding.includes("gzip")) {
                decompressStream = proxyRes.pipe(zlib.createGunzip());
              } else if (contentEncoding.includes("deflate")) {
                decompressStream = proxyRes.pipe(zlib.createInflate());
              } else if (contentEncoding.includes("br")) {
                decompressStream = proxyRes.pipe(zlib.createBrotliDecompress());
              }

              let body = "";
              decompressStream.on("data", (chunk) => {
                body += chunk.toString("utf8");
              });
              decompressStream.on("end", () => {
                const rewrittenPlaylist = rewriteM3U8(body, currentUrl);
                res.setHeader("Content-Type", contentType || "application/vnd.apple.mpegurl");
                res.removeHeader("Content-Encoding"); // We are returning uncompressed plain text now
                res.setHeader("Content-Length", Buffer.byteLength(rewrittenPlaylist));
                res.status(statusCode).send(rewrittenPlaylist);
              });
              decompressStream.on("error", (err) => {
                console.error("Decompression of HLS playlist failed:", err);
                // Fallback: send original compressed or raw proxyRes as-is if stream errors out
                if (!res.headersSent) {
                  res.status(502).send("Failed to decompress and rewrite playlist");
                }
              });
            } else {
              // Binary streaming (MPEG-TS or HLS video chunks)
              if (contentType) {
                res.setHeader("Content-Type", contentType);
              } else {
                // Default to MPEG-TS binary stream if content type is unspecified
                res.setHeader("Content-Type", "video/mp2t");
              }

              // Tell upstream proxies (like Nginx) not to buffer the live streaming chunks
              res.setHeader("X-Accel-Buffering", "no");
              res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
              res.setHeader("Pragma", "no-cache");
              res.setHeader("Expires", "0");

              if (proxyRes.headers["content-length"]) {
                res.setHeader("Content-Length", proxyRes.headers["content-length"]);
              }
              if (proxyRes.headers["content-range"]) {
                res.setHeader("Content-Range", proxyRes.headers["content-range"]);
              }
              if (proxyRes.headers["accept-ranges"]) {
                res.setHeader("Accept-Ranges", proxyRes.headers["accept-ranges"]);
              }

              res.status(statusCode);
              proxyRes.pipe(res);
            }
          }
        );

        proxyReq.on("error", (err) => {
          console.error("IPTV Proxy Stream Error:", err.message);
          if (!res.headersSent) {
            res.status(500).send("Stream Connection Error: " + err.message);
          }
        });

        proxyReq.on("timeout", () => {
          console.error("IPTV Proxy Connection Timeout:", currentUrl);
          proxyReq.destroy();
          if (!res.headersSent) {
            res.status(504).send("Error: Stream connection timed out.");
          }
        });

        // Handle connection closed by player (VLC, browser etc)
        req.on("close", () => {
          proxyReq.destroy();
        });

        proxyReq.end();
      } catch (err: any) {
        if (!res.headersSent) {
          res.status(400).send("Invalid stream source URL: " + err.message);
        }
      }
    }

    fetchStream(targetUrl, 0);
  });

  // VPN Stream Proxy with simulated secure nodes and headers-scrambling bypass
  app.get("/api/vpn-proxy", (req, res) => {
    let targetUrl = req.query.url as string;
    const vpnNode = (req.query.node as string) || "SG-1";
    
    // Rescue/Fallback: Extract target URL
    const rawUrl = req.originalUrl;
    const urlMatch = rawUrl.match(/[?&]url=([^#&]+)/);
    if (urlMatch && urlMatch[1]) {
      try {
        const decoded = decodeURIComponent(urlMatch[1]);
        if (decoded.startsWith("http://") || decoded.startsWith("https://")) {
          targetUrl = decoded;
        }
      } catch (e) {
        console.warn("VPN URL rescue decoding failed:", e);
      }
    }

    if (!targetUrl) {
      return res.status(400).send("VPN Router Error: URL is required");
    }

    console.log(`[VPN TUNNEL ROTATOR] Routing through Node ${vpnNode} for Stream: ${targetUrl}`);

    const maxRedirects = 5;

    function fetchStreamVpn(currentUrl: string, redirectCount: number) {
      if (redirectCount > maxRedirects) {
        return res.status(502).send("VPN Error: Too many redirects in secure tunnel.");
      }

      try {
        const parsedUrl = new URL(currentUrl);
        const requestLibrary = parsedUrl.protocol === "https:" ? https : http;

        // Strip tracking/identifying client headers and spoof VPN router headers
        const headers: Record<string, string> = {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
          "Accept": "*/*",
          "Accept-Encoding": "gzip, deflate, br, identity",
          "Referer": parsedUrl.origin + "/",
          "Origin": parsedUrl.origin,
          "X-VPN-Node": vpnNode,
          "X-VPN-Encrypted-Tunnel": "AES-256-GCM-Scrambled",
          "X-VPN-Protocol": "OpenVPN-TLS-Tunnel",
          "X-Forwarded-For": `103.22.201.${Math.floor(Math.random() * 254) + 1}`, // Spoof clean VPN node subnet IPs
          "Client-IP": `103.22.201.${Math.floor(Math.random() * 254) + 1}`
        };

        if (req.headers.range) {
          headers["Range"] = req.headers.range;
        }

        const proxyReq = requestLibrary.request(
          currentUrl,
          {
            method: "GET",
            headers,
            rejectUnauthorized: false, // Bypass SSL cert errors common with pirate IPTV streams
            timeout: 8000, // Shorter timeout for snappier VPN reconnections
          },
          (proxyRes) => {
            const statusCode = proxyRes.statusCode || 200;
            if (statusCode >= 300 && statusCode < 400 && proxyRes.headers.location) {
              let redirectUrl = proxyRes.headers.location;
              if (!redirectUrl.startsWith("http://") && !redirectUrl.startsWith("https://")) {
                redirectUrl = new URL(redirectUrl, currentUrl).href;
              }
              return fetchStreamVpn(redirectUrl, redirectCount + 1);
            }

            res.setHeader("Access-Control-Allow-Origin", "*");
            res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
            res.setHeader("Access-Control-Allow-Headers", "*");
            res.setHeader("X-VPN-Status", "CONNECTED");
            res.setHeader("X-VPN-Route-Node", vpnNode);

            const contentType = proxyRes.headers["content-type"] || "";
            const isPlaylist = currentUrl.toLowerCase().includes(".m3u8") || 
                               contentType.toLowerCase().includes("mpegurl") || 
                               contentType.toLowerCase().includes("m3u8");

            if (isPlaylist) {
              const contentEncoding = proxyRes.headers["content-encoding"] || "";
              let decompressStream: NodeJS.ReadableStream = proxyRes;

              if (contentEncoding.includes("gzip")) {
                decompressStream = proxyRes.pipe(zlib.createGunzip());
              } else if (contentEncoding.includes("deflate")) {
                decompressStream = proxyRes.pipe(zlib.createInflate());
              } else if (contentEncoding.includes("br")) {
                decompressStream = proxyRes.pipe(zlib.createBrotliDecompress());
              }

              let body = "";
              decompressStream.on("data", (chunk) => {
                body += chunk.toString("utf8");
              });
              decompressStream.on("end", () => {
                // Pass the VPN proxy path as prefix so segments are also VPN-tunneled!
                const rewrittenPlaylist = rewriteM3U8(body, currentUrl, `/api/vpn-proxy?node=${vpnNode}`);
                res.setHeader("Content-Type", contentType || "application/vnd.apple.mpegurl");
                res.removeHeader("Content-Encoding");
                res.setHeader("Content-Length", Buffer.byteLength(rewrittenPlaylist));
                res.status(statusCode).send(rewrittenPlaylist);
              });
              decompressStream.on("error", (err) => {
                console.error("VPN decompression of HLS playlist failed:", err);
                if (!res.headersSent) {
                  res.status(502).send("Failed to decompress and rewrite playlist inside VPN tunnel");
                }
              });
            } else {
              if (contentType) {
                res.setHeader("Content-Type", contentType);
              } else {
                res.setHeader("Content-Type", "video/mp2t");
              }

              res.setHeader("X-Accel-Buffering", "no");
              res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
              res.setHeader("Pragma", "no-cache");
              res.setHeader("Expires", "0");

              if (proxyRes.headers["content-length"]) {
                res.setHeader("Content-Length", proxyRes.headers["content-length"]);
              }
              if (proxyRes.headers["content-range"]) {
                res.setHeader("Content-Range", proxyRes.headers["content-range"]);
              }
              if (proxyRes.headers["accept-ranges"]) {
                res.setHeader("Accept-Ranges", proxyRes.headers["accept-ranges"]);
              }

              res.status(statusCode);
              proxyRes.pipe(res);
            }
          }
        );

        proxyReq.on("error", (err) => {
          console.error("VPN Proxy Stream Error:", err.message);
          if (!res.headersSent) {
            res.status(500).send("VPN Tunnel Stream Connection Error: " + err.message);
          }
        });

        proxyReq.on("timeout", () => {
          console.error("VPN Proxy Connection Timeout:", currentUrl);
          proxyReq.destroy();
          if (!res.headersSent) {
            res.status(504).send("Error: VPN stream connection timed out.");
          }
        });

        req.on("close", () => {
          proxyReq.destroy();
        });

        proxyReq.end();
      } catch (err: any) {
        if (!res.headersSent) {
          res.status(400).send("VPN Router Error: Invalid URL: " + err.message);
        }
      }
    }

    fetchStreamVpn(targetUrl, 0);
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`IPTV Full-Stack App running on http://0.0.0.0:${PORT}`);
  });
}

function rewriteM3U8(content: string, playlistUrl: string, proxyPrefix: string = "/api/stream-proxy"): string {
  try {
    const parsedPlaylistUrl = new URL(playlistUrl);
    // Get the base path of the playlist URL (everything up to the last slash)
    const basePath = playlistUrl.substring(0, playlistUrl.lastIndexOf("/") + 1);
    const hostOrigin = parsedPlaylistUrl.origin;

    const lines = content.split(/\r?\n/);
    const rewrittenLines = lines.map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      // If it's a comment/tag, return it as-is
      if (trimmed.startsWith("#")) {
        // Some tags like #EXT-X-KEY or #EXT-X-MAP can contain relative URIs, e.g. URI="segment.key"
        // Let's rewrite relative URIs inside those tags too to use the stream-proxy!
        if (trimmed.includes('URI="') || trimmed.includes("URI=")) {
          return trimmed.replace(/URI=["']([^"']+)["']/g, (match, p1) => {
            const absoluteUrl = (p1.startsWith("http://") || p1.startsWith("https://"))
              ? p1
              : (p1.startsWith("/") ? `${hostOrigin}${p1}` : `${basePath}${p1}`);
            const connector = proxyPrefix.includes("?") ? "&url=" : "?url=";
            const proxiedUrl = `${proxyPrefix}${connector}${encodeURIComponent(absoluteUrl)}`;
            return `URI="${proxiedUrl}"`;
          });
        }
        return line;
      }

      // It's a URI line (segment or sub-playlist link). Let's resolve relative to base path.
      let absoluteUrl = trimmed;
      if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
        if (trimmed.startsWith("/")) {
          absoluteUrl = `${hostOrigin}${trimmed}`;
        } else {
          absoluteUrl = `${basePath}${trimmed}`;
        }
      }

      // Route the absolute URI through our proxy for a 100% security/CORS bypass
      const connector = proxyPrefix.includes("?") ? "&url=" : "?url=";
      return `${proxyPrefix}${connector}${encodeURIComponent(absoluteUrl)}`;
    });

    return rewrittenLines.join("\n");
  } catch (err) {
    console.error("Failed to rewrite HLS playlist relative paths:", err);
    return content;
  }
}

startServer();
