import { describe, it, expect } from 'vitest'
import { createQueue, type Song } from '../../src/modules/music/queue.ts'

const song = (n: number): Song => ({ title: `Song ${n}`, url: `https://yt/${n}`, requestedBy: 'user-1' })

describe('Queue — contract', () => {
  it('starts empty', () => {
    expect(createQueue().isEmpty()).toBe(true)
  })

  it('enqueue then dequeue returns the same song', () => {
    const q = createQueue()
    q.enqueue(song(1))
    expect(q.dequeue()).toEqual(song(1))
  })

  it('maintains FIFO order across multiple songs', () => {
    const q = createQueue()
    q.enqueue(song(1))
    q.enqueue(song(2))
    q.enqueue(song(3))
    expect(q.dequeue()?.title).toBe('Song 1')
    expect(q.dequeue()?.title).toBe('Song 2')
    expect(q.dequeue()?.title).toBe('Song 3')
  })

  it('isEmpty is true after all songs are dequeued', () => {
    const q = createQueue()
    q.enqueue(song(1))
    q.dequeue()
    expect(q.isEmpty()).toBe(true)
  })
})

describe('Queue — boundaries', () => {
  it('accepts exactly 20 songs', () => {
    const q = createQueue()
    for (let i = 0; i < 20; i++) expect(q.enqueue(song(i))).toBe(true)
    expect(q.size()).toBe(20)
  })

  it('rejects the 21st song and returns false', () => {
    const q = createQueue()
    for (let i = 0; i < 20; i++) q.enqueue(song(i))
    expect(q.enqueue(song(20))).toBe(false)
    expect(q.size()).toBe(20)
  })

  it('dequeue on empty queue returns null, not undefined, not a throw', () => {
    expect(createQueue().dequeue()).toBeNull()
  })

  it('peek does not remove the song', () => {
    const q = createQueue()
    q.enqueue(song(1))
    q.peek()
    expect(q.size()).toBe(1)
  })

  it('peek on empty queue returns null', () => {
    expect(createQueue().peek()).toBeNull()
  })

  it('clear resets size to 0', () => {
    const q = createQueue()
    q.enqueue(song(1))
    q.enqueue(song(2))
    q.clear()
    expect(q.size()).toBe(0)
    expect(q.isEmpty()).toBe(true)
  })

  it('getAll returns a copy — mutating it does not affect the queue', () => {
    const q = createQueue()
    q.enqueue(song(1))
    const all = q.getAll()
    all.pop()
    expect(q.size()).toBe(1)
  })

  it('can enqueue again after clearing a full queue', () => {
    const q = createQueue()
    for (let i = 0; i < 20; i++) q.enqueue(song(i))
    q.clear()
    expect(q.enqueue(song(99))).toBe(true)
  })
})
