export interface Song {
  title: string
  url: string
  requestedBy: string
}

export interface SongQueue {
  enqueue(song: Song): boolean
  dequeue(): Song | null
  peek(): Song | null
  getAll(): Song[]
  size(): number
  isEmpty(): boolean
  clear(): void
}

const MAX_QUEUE_SIZE = 20

export function createQueue(): SongQueue {
  const songs: Song[] = []

  return {
    enqueue(song: Song): boolean {
      if (songs.length >= MAX_QUEUE_SIZE) return false
      songs.push(song)
      return true
    },
    dequeue(): Song | null {
      return songs.shift() ?? null
    },
    peek(): Song | null {
      return songs[0] ?? null
    },
    getAll(): Song[] {
      return [...songs]
    },
    size(): number {
      return songs.length
    },
    isEmpty(): boolean {
      return songs.length === 0
    },
    clear(): void {
      songs.length = 0
    },
  }
}
