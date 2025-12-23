export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const { channelUrl } = req.body

  if (!channelUrl) {
    return res.status(400).json({ error: 'Channel URL is required' })
  }

  try {
    // Extract channel identifier from URL
    const channelInfo = parseChannelUrl(channelUrl)
    
    if (!channelInfo) {
      return res.status(400).json({ error: 'Invalid YouTube channel URL' })
    }

    // Fetch channel page
    const channelData = await fetchChannelData(channelInfo)
    
    // Extract contacts from all collected text
    const contacts = extractContacts(channelData.allText)
    
    return res.status(200).json({
      channelUrl,
      channelName: channelData.channelName,
      subscribers: channelData.subscribers,
      contacts,
      sources: channelData.sources
    })
  } catch (error) {
    console.error('Error analyzing channel:', error)
    return res.status(500).json({ error: error.message || 'Failed to analyze channel' })
  }
}

function parseChannelUrl(url) {
  try {
    const urlObj = new URL(url.trim())
    
    // Handle various YouTube URL formats
    // @handle format: youtube.com/@channelname
    const handleMatch = url.match(/youtube\.com\/@([^/?]+)/)
    if (handleMatch) {
      return { type: 'handle', value: handleMatch[1] }
    }
    
    // Channel ID format: youtube.com/channel/UCxxxxx
    const channelIdMatch = url.match(/youtube\.com\/channel\/([^/?]+)/)
    if (channelIdMatch) {
      return { type: 'channelId', value: channelIdMatch[1] }
    }
    
    // Custom URL format: youtube.com/c/channelname
    const customMatch = url.match(/youtube\.com\/c\/([^/?]+)/)
    if (customMatch) {
      return { type: 'custom', value: customMatch[1] }
    }
    
    // User format: youtube.com/user/username
    const userMatch = url.match(/youtube\.com\/user\/([^/?]+)/)
    if (userMatch) {
      return { type: 'user', value: userMatch[1] }
    }
    
    // Plain channel name without prefix
    const plainMatch = url.match(/youtube\.com\/([^@/][^/?]+)/)
    if (plainMatch && !['watch', 'results', 'playlist', 'feed', 'gaming', 'premium'].includes(plainMatch[1])) {
      return { type: 'custom', value: plainMatch[1] }
    }
    
    return null
  } catch {
    return null
  }
}

async function fetchChannelData(channelInfo) {
  const allText = []
  const sources = []
  let channelName = ''
  let subscribers = ''
  
  // Build channel URL based on type
  let channelPageUrl
  switch (channelInfo.type) {
    case 'handle':
      channelPageUrl = `https://www.youtube.com/@${channelInfo.value}`
      break
    case 'channelId':
      channelPageUrl = `https://www.youtube.com/channel/${channelInfo.value}`
      break
    case 'custom':
      channelPageUrl = `https://www.youtube.com/c/${channelInfo.value}`
      break
    case 'user':
      channelPageUrl = `https://www.youtube.com/user/${channelInfo.value}`
      break
    default:
      throw new Error('Invalid channel type')
  }

  // Fetch main channel page
  try {
    const aboutUrl = channelPageUrl + '/about'
    const mainPageResponse = await fetch(aboutUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8'
      }
    })
    
    if (mainPageResponse.ok) {
      const html = await mainPageResponse.text()
      
      // Extract channel name
      const nameMatch = html.match(/"channelMetadataRenderer":\{"title":"([^"]+)"/)
      if (nameMatch) {
        channelName = nameMatch[1]
      } else {
        const titleMatch = html.match(/<title>([^<]+)<\/title>/)
        if (titleMatch) {
          channelName = titleMatch[1].replace(' - YouTube', '').trim()
        }
      }
      
      // Extract subscriber count
      const subMatch = html.match(/"subscriberCountText":\{"accessibility":\{"accessibilityData":\{"label":"([^"]+)"/)
      if (subMatch) {
        subscribers = subMatch[1]
      }
      
      // Extract description from channel about page
      const descMatch = html.match(/"description":\{"simpleText":"([^"]*)"/)
      if (descMatch) {
        allText.push(decodeUnicodeEscapes(descMatch[1]))
        sources.push('Channel About')
      }
      
      // Extract links from channel page
      const linksMatch = html.match(/"channelExternalLinkViewModel":\{"title":\{"content":"[^"]+"\},"link":\{"content":"([^"]+)"/g)
      if (linksMatch) {
        linksMatch.forEach(match => {
          const linkExtract = match.match(/"link":\{"content":"([^"]+)"/)
          if (linkExtract) {
            allText.push(decodeUnicodeEscapes(linkExtract[1]))
          }
        })
        sources.push('Channel Links')
      }
      
      // Extract all URLs and text containing contact patterns
      const allUrlsMatch = html.match(/https?:\/\/[^\s"<>]+/g)
      if (allUrlsMatch) {
        allText.push(allUrlsMatch.join(' '))
      }
      
      // Look for email patterns directly in HTML
      const emailsInHtml = html.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g)
      if (emailsInHtml) {
        allText.push(emailsInHtml.join(' '))
        if (!sources.includes('Channel Page')) sources.push('Channel Page')
      }
    }
  } catch (err) {
    console.error('Error fetching channel about page:', err)
  }

  // Fetch channel videos page to get latest video descriptions
  try {
    const videosUrl = channelPageUrl + '/videos'
    const videosResponse = await fetch(videosUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8'
      }
    })

    if (videosResponse.ok) {
      const html = await videosResponse.text()
      
      // Extract video IDs from the videos page
      const videoIds = []
      const videoIdMatches = html.match(/"videoId":"([^"]+)"/g)
      if (videoIdMatches) {
        videoIdMatches.forEach(match => {
          const id = match.match(/"videoId":"([^"]+)"/)[1]
          if (!videoIds.includes(id) && videoIds.length < 5) {
            videoIds.push(id)
          }
        })
      }

      // Fetch descriptions of latest videos
      for (const videoId of videoIds) {
        try {
          const videoDesc = await fetchVideoDescription(videoId)
          if (videoDesc) {
            allText.push(videoDesc)
            if (!sources.includes('Video Descriptions')) sources.push('Video Descriptions')
          }
        } catch (err) {
          console.error('Error fetching video description:', err)
        }
      }
    }
  } catch (err) {
    console.error('Error fetching videos page:', err)
  }

  // Fetch featured channels / community page for more links
  try {
    const featuredUrl = channelPageUrl + '/channels'
    const featuredResponse = await fetch(featuredUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9'
      }
    })

    if (featuredResponse.ok) {
      const html = await featuredResponse.text()
      const linksInFeatured = html.match(/https?:\/\/[^\s"<>]+/g)
      if (linksInFeatured) {
        allText.push(linksInFeatured.join(' '))
        if (!sources.includes('Featured Channels')) sources.push('Featured Channels')
      }
    }
  } catch (err) {
    // Ignore errors for featured channels
  }

  return {
    channelName: channelName || channelInfo.value,
    subscribers,
    allText: allText.join('\n'),
    sources
  }
}

async function fetchVideoDescription(videoId) {
  try {
    const videoUrl = `https://www.youtube.com/watch?v=${videoId}`
    const response = await fetch(videoUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9'
      }
    })

    if (response.ok) {
      const html = await response.text()
      
      // Extract description
      const descMatch = html.match(/"description":\{"simpleText":"([^"]*)"\}/)
      if (descMatch) {
        return decodeUnicodeEscapes(descMatch[1])
      }
      
      // Alternative description format
      const descMatch2 = html.match(/"shortDescription":"([^"]*)"/)
      if (descMatch2) {
        return decodeUnicodeEscapes(descMatch2[1])
      }
      
      // Extract all links from video page
      const linksMatch = html.match(/https?:\/\/[^\s"<>\\]+/g)
      if (linksMatch) {
        return linksMatch.join(' ')
      }
    }
  } catch (err) {
    console.error('Error fetching video description:', err)
  }
  return ''
}

function decodeUnicodeEscapes(str) {
  if (!str) return ''
  return str
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '')
    .replace(/\\u([0-9a-fA-F]{4})/g, (match, code) => String.fromCharCode(parseInt(code, 16)))
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\')
}

function extractContacts(text) {
  const contacts = {
    emails: [],
    discord: [],
    instagram: [],
    twitter: [],
    other: []
  }

  if (!text) return contacts

  // Email patterns
  const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/gi
  const emails = text.match(emailRegex) || []
  // Filter out common non-email matches
  contacts.emails = [...new Set(emails)].filter(email => 
    !email.includes('sentry.io') && 
    !email.includes('youtube.com') &&
    !email.includes('google.com') &&
    !email.endsWith('.png') &&
    !email.endsWith('.jpg') &&
    !email.endsWith('.webp')
  )

  // Discord patterns
  const discordLinks = text.match(/https?:\/\/(?:www\.)?discord\.(?:gg|com|io)\/[a-zA-Z0-9\/?=&-]+/gi) || []
  const discordInvites = text.match(/discord\.gg\/[a-zA-Z0-9-]+/gi) || []
  const discordTags = text.match(/[a-zA-Z0-9_]+#\d{4}/g) || []
  contacts.discord = [...new Set([...discordLinks, ...discordInvites, ...discordTags])]

  // Instagram patterns  
  const instaLinks = text.match(/https?:\/\/(?:www\.)?instagram\.com\/[a-zA-Z0-9_.]+\/?/gi) || []
  contacts.instagram = [...new Set(instaLinks)].filter(link => 
    !link.includes('/p/') && 
    !link.includes('/reel/') &&
    !link.includes('/stories/')
  )

  // Twitter/X patterns
  const twitterLinks = text.match(/https?:\/\/(?:www\.)?(?:twitter|x)\.com\/[a-zA-Z0-9_]+\/?/gi) || []
  contacts.twitter = [...new Set(twitterLinks)].filter(link =>
    !link.includes('/status/') &&
    !link.includes('/intent/') &&
    !link.includes('/share') &&
    !link.includes('/i/')
  )

  // Other social media links
  const otherPatterns = [
    /https?:\/\/(?:www\.)?facebook\.com\/[a-zA-Z0-9.]+\/?/gi,
    /https?:\/\/(?:www\.)?tiktok\.com\/@[a-zA-Z0-9_.]+\/?/gi,
    /https?:\/\/(?:www\.)?linkedin\.com\/(?:in|company)\/[a-zA-Z0-9-]+\/?/gi,
    /https?:\/\/(?:www\.)?twitch\.tv\/[a-zA-Z0-9_]+\/?/gi,
    /https?:\/\/(?:www\.)?patreon\.com\/[a-zA-Z0-9_]+\/?/gi,
    /https?:\/\/(?:www\.)?ko-fi\.com\/[a-zA-Z0-9_]+\/?/gi,
    /https?:\/\/(?:www\.)?buymeacoffee\.com\/[a-zA-Z0-9_]+\/?/gi,
    /https?:\/\/linktr\.ee\/[a-zA-Z0-9_]+\/?/gi,
    /https?:\/\/(?:www\.)?snapchat\.com\/add\/[a-zA-Z0-9_]+\/?/gi,
    /https?:\/\/(?:www\.)?threads\.net\/@?[a-zA-Z0-9_.]+\/?/gi,
    /https?:\/\/(?:www\.)?reddit\.com\/(?:r|u|user)\/[a-zA-Z0-9_]+\/?/gi,
    /https?:\/\/(?:www\.)?github\.com\/[a-zA-Z0-9_-]+\/?/gi,
  ]
  
  otherPatterns.forEach(pattern => {
    const matches = text.match(pattern) || []
    contacts.other.push(...matches)
  })
  contacts.other = [...new Set(contacts.other)]

  return contacts
}
