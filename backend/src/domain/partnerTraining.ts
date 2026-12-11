const youtubeHosts = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtu.be',
  'www.youtu.be',
])

export function getYouTubeVideoId(value?: string | null): string | null {
  if (!value) return null

  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || !youtubeHosts.has(url.hostname.toLowerCase())) return null

    const pathParts = url.pathname.split('/').filter(Boolean)
    const id = url.hostname.endsWith('youtu.be')
      ? pathParts[0]
      : pathParts[0] === 'watch'
        ? url.searchParams.get('v')
        : ['embed', 'shorts', 'live'].includes(pathParts[0] ?? '')
          ? pathParts[1]
          : null

    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null
  } catch {
    return null
  }
}
