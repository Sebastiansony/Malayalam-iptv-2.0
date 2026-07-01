import { Channel } from '../types';

export function classifyChannel(name: string, category: string): 'live' | 'movie' | 'series' {
  const normName = (name || '').toLowerCase();
  const normCat = (category || '').toLowerCase();
  
  // Series classification indicators
  if (
    normCat.includes('series') || normCat.includes('season') || normCat.includes('s0') || normCat.includes('s1') ||
    normCat.includes('show') || normCat.includes('episode') || normCat.includes('tvshow') || normCat.includes('tv-show') ||
    normCat.includes('tv series') ||
    normName.includes('s01') || normName.includes('s02') || normName.includes('s03') || normName.includes('s04') ||
    normName.includes('s05') || normName.includes('s06') || normName.includes('s07') || normName.includes('s08') ||
    normName.includes('s09') || normName.includes('season') || normName.includes('episode') || normName.includes('complete series')
  ) {
    return 'series';
  }
  
  // Movie classification indicators
  if (
    normCat.includes('movie') || normCat.includes('cinema') || normCat.includes('film') || normCat.includes('vod') ||
    normCat.includes('action') || normCat.includes('comedy') || normCat.includes('thriller') || normCat.includes('horror') ||
    normCat.includes('drama') || normCat.includes('romance') || normCat.includes('adventure') || normCat.includes('sci-fi') ||
    normCat.includes('animation') || normCat.includes('documentary') || normCat.includes('fiction') ||
    normCat.includes('bollywood') || normCat.includes('hollywood') || normCat.includes('mollywood') || normCat.includes('tollywood') ||
    normName.includes('movie') || normName.includes('(20') || normName.includes('(19') || normName.includes('vod') ||
    normName.includes('fhd movie') || normName.includes('hd movie')
  ) {
    return 'movie';
  }
  
  // Default falls back to live TV streams
  return 'live';
}

export function parseM3U(content: string, playlistId: string): Channel[] {
  const lines = content.split(/\r?\n/);
  const channels: Channel[] = [];
  let idx = 0;
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.startsWith('#EXTINF:')) {
      const nameMatch = line.match(/#EXTINF:.*?,\s*(.+)/);
      const name = nameMatch ? nameMatch[1] : 'Unknown Stream Channel';
      
      // Highly robust logo matching supporting tvg-logo, logo, logo-url, with or without quotes
      let logo: string | null = null;
      const logoMatch = line.match(/tvg-logo=["']([^"']*)["']/i) ||
                        line.match(/\blogo=["']([^"']*)["']/i) ||
                        line.match(/\blogo-url=["']([^"']*)["']/i) ||
                        line.match(/tvg-logo=([^\s,"'\s]+)/i) ||
                        line.match(/\blogo=([^\s,"'\s]+)/i);
                        
      if (logoMatch) {
        logo = logoMatch[1];
      }
      
      // Fallback check: see if there is an #EXTIMG: line on the line right after this #EXTINF
      if (!logo && i + 1 < lines.length) {
        const nextLine = lines[i + 1].trim();
        if (nextLine.startsWith('#EXTIMG:')) {
          logo = nextLine.replace('#EXTIMG:', '').trim();
        }
      }
      
      const groupMatch = line.match(/group-title="([^"]*)"/);
      let group = groupMatch ? groupMatch[1] : 'General';
      
      let streamUrl = '';
      for (let j = i + 1; j < lines.length; j++) {
        const candidate = lines[j].trim();
        if (!candidate) continue;
        if (candidate.startsWith('#')) {
          if (candidate.startsWith('#EXTGRP:') && group === 'General') {
            group = candidate.replace('#EXTGRP:', '').trim();
          }
          if (candidate.startsWith('#EXTIMG:') && !logo) {
            logo = candidate.replace('#EXTIMG:', '').trim();
          }
          continue;
        }
        if (/^(http|https|rtmp|rtsp):\/\//i.test(candidate)) {
          streamUrl = candidate;
          i = j;
          break;
        }
      }
      
      if (streamUrl) {
        const sType = classifyChannel(name, group);
        channels.push({
          id: `ch_${playlistId}_${idx++}`,
          name: name.substring(0, 70),
          logo,
          category: group.trim() || 'General',
          url: streamUrl,
          playlistId,
          enabled: true,
          sectionType: sType
        });
      }
    }
  }
  
  return channels;
}
