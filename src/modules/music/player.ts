import YTDlpWrap from 'yt-dlp-wrap'
import type { Song } from './queue.ts'

const ytdlp = new YTDlpWrap()
const YTDLP_TIMEOUT_MS = 30_000

interface VideoInfo {
  title?: string
  webpage_url?: string
  formats?: Array<{ acodec?: string; vcodec?: string; abr?: number; url?: string }>
}

export async function resolveSongInfo(query: string): Promise<Pick<Song, 'title' | 'url'>> {
  const searchQuery = query.startsWith('http') ? query : `ytsearch1:${query}`
  const info = (await withTimeout(ytdlp.getVideoInfo(searchQuery), YTDLP_TIMEOUT_MS)) as VideoInfo
  return {
    title: info.title ?? query,
    url: info.webpage_url ?? query,
  }
}

export async function resolveStreamUrl(query: string): Promise<string> {
  const searchQuery = query.startsWith('http') ? query : `ytsearch1:${query}`
  const info = (await withTimeout(ytdlp.getVideoInfo(searchQuery), YTDLP_TIMEOUT_MS)) as VideoInfo
  const format = info.formats
    ?.filter(f => f.acodec !== 'none' && f.vcodec === 'none')
    .sort((a, b) => (b.abr ?? 0) - (a.abr ?? 0))[0]
  if (!format?.url) throw new Error('No audio stream found for this video')
  return format.url
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('TIMEOUT')), ms)
    ),
  ])
}
