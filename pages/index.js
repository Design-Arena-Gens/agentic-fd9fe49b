import { useState } from 'react'
import Head from 'next/head'

export default function Home() {
  const [channelInput, setChannelInput] = useState('')
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState('')

  // Extract contact info from text
  const extractContacts = (text) => {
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
    contacts.emails = [...new Set(emails)]

    // Discord patterns
    const discordRegex = /(?:discord\.gg\/|discord\.com\/invite\/|discordapp\.com\/invite\/)([a-zA-Z0-9-]+)|discord(?:\.gg|app\.com|\.com)?[:\s]+([a-zA-Z0-9#-]+)|(?:^|\s)([a-zA-Z0-9_]+#\d{4})(?:\s|$)/gi
    const discordMatches = text.match(discordRegex) || []
    const discordLinks = text.match(/https?:\/\/(?:www\.)?discord\.(?:gg|com|io)\/[a-zA-Z0-9\/?=&-]+/gi) || []
    contacts.discord = [...new Set([...discordMatches, ...discordLinks])]

    // Instagram patterns
    const instaRegex = /(?:instagram\.com\/|@)([a-zA-Z0-9_.]+)/gi
    const instaLinks = text.match(/https?:\/\/(?:www\.)?instagram\.com\/[a-zA-Z0-9_./?=&-]+/gi) || []
    let instaMatch
    const instaHandles = []
    while ((instaMatch = instaRegex.exec(text)) !== null) {
      if (!instaMatch[1].match(/^(p|reel|stories|explore)$/i)) {
        instaHandles.push('@' + instaMatch[1])
      }
    }
    contacts.instagram = [...new Set([...instaHandles, ...instaLinks])]

    // Twitter/X patterns
    const twitterRegex = /(?:twitter\.com\/|x\.com\/|@)([a-zA-Z0-9_]+)/gi
    const twitterLinks = text.match(/https?:\/\/(?:www\.)?(?:twitter|x)\.com\/[a-zA-Z0-9_/?=&-]+/gi) || []
    let twitterMatch
    const twitterHandles = []
    while ((twitterMatch = twitterRegex.exec(text)) !== null) {
      if (!twitterMatch[1].match(/^(i|intent|share|home|search|hashtag)$/i)) {
        twitterHandles.push('@' + twitterMatch[1])
      }
    }
    contacts.twitter = [...new Set([...twitterHandles, ...twitterLinks])]

    // Other social media links
    const otherPatterns = [
      /https?:\/\/(?:www\.)?facebook\.com\/[a-zA-Z0-9./?=&-]+/gi,
      /https?:\/\/(?:www\.)?tiktok\.com\/@?[a-zA-Z0-9_./?=&-]+/gi,
      /https?:\/\/(?:www\.)?linkedin\.com\/(?:in|company)\/[a-zA-Z0-9-/?=&]+/gi,
      /https?:\/\/(?:www\.)?twitch\.tv\/[a-zA-Z0-9_]+/gi,
      /https?:\/\/(?:www\.)?patreon\.com\/[a-zA-Z0-9_]+/gi,
      /https?:\/\/(?:www\.)?ko-fi\.com\/[a-zA-Z0-9_]+/gi,
      /https?:\/\/(?:www\.)?buymeacoffee\.com\/[a-zA-Z0-9_]+/gi,
      /https?:\/\/linktr\.ee\/[a-zA-Z0-9_]+/gi,
      /https?:\/\/(?:www\.)?snapchat\.com\/add\/[a-zA-Z0-9_]+/gi,
      /https?:\/\/(?:www\.)?threads\.net\/@?[a-zA-Z0-9_.]+/gi,
    ]
    
    otherPatterns.forEach(pattern => {
      const matches = text.match(pattern) || []
      contacts.other.push(...matches)
    })
    contacts.other = [...new Set(contacts.other)]

    return contacts
  }

  const analyzeChannel = async () => {
    if (!channelInput.trim()) {
      setError('Please enter YouTube channel URLs')
      return
    }

    setLoading(true)
    setError('')
    setResults([])
    setProgress('Starting analysis...')

    const channels = channelInput.split('\n').filter(line => line.trim())
    const analyzedResults = []

    for (let i = 0; i < channels.length; i++) {
      const channelUrl = channels[i].trim()
      setProgress(`Analyzing channel ${i + 1} of ${channels.length}: ${channelUrl}`)

      try {
        const response = await fetch('/api/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ channelUrl })
        })

        const data = await response.json()
        
        if (data.error) {
          analyzedResults.push({
            channelUrl,
            channelName: 'Error',
            error: data.error,
            contacts: { emails: [], discord: [], instagram: [], twitter: [], other: [] }
          })
        } else {
          analyzedResults.push(data)
        }
      } catch (err) {
        analyzedResults.push({
          channelUrl,
          channelName: 'Error',
          error: err.message,
          contacts: { emails: [], discord: [], instagram: [], twitter: [], other: [] }
        })
      }
    }

    setResults(analyzedResults)
    setLoading(false)
    setProgress('')
  }

  const hasAnyContact = (contacts) => {
    return contacts.emails.length > 0 || 
           contacts.discord.length > 0 || 
           contacts.instagram.length > 0 || 
           contacts.twitter.length > 0 ||
           contacts.other.length > 0
  }

  const exportResults = () => {
    const exportData = {
      emails: [],
      discord: [],
      other: []
    }

    results.forEach(result => {
      if (result.contacts) {
        if (result.contacts.emails.length > 0) {
          exportData.emails.push({
            channel: result.channelName || result.channelUrl,
            emails: result.contacts.emails
          })
        }
        if (result.contacts.discord.length > 0) {
          exportData.discord.push({
            channel: result.channelName || result.channelUrl,
            discord: result.contacts.discord
          })
        }
        const otherContacts = [
          ...result.contacts.instagram,
          ...result.contacts.twitter,
          ...result.contacts.other
        ]
        if (otherContacts.length > 0) {
          exportData.other.push({
            channel: result.channelName || result.channelUrl,
            socials: otherContacts
          })
        }
      }
    })

    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'youtube-contacts.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <>
      <Head>
        <title>YouTube Channel Analyzer</title>
        <meta name="description" content="Analyze YouTube channels for contact information" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="/favicon.ico" />
      </Head>

      <main className="min-h-screen py-8 px-4">
        <div className="max-w-6xl mx-auto">
          {/* Header */}
          <div className="text-center mb-10">
            <h1 className="text-4xl md:text-5xl font-bold text-white mb-4">
              📺 YouTube Channel Analyzer
            </h1>
            <p className="text-gray-300 text-lg">
              Extract emails, Discord, Instagram, Twitter & other social media from YouTube channels
            </p>
          </div>

          {/* Input Section */}
          <div className="glass rounded-2xl p-6 mb-8">
            <label className="block text-white font-semibold mb-3">
              Enter YouTube Channel URLs (one per line):
            </label>
            <textarea
              value={channelInput}
              onChange={(e) => setChannelInput(e.target.value)}
              placeholder="https://www.youtube.com/@channelname&#10;https://www.youtube.com/channel/UCxxxxxxx&#10;https://www.youtube.com/c/channelname"
              className="w-full h-40 px-4 py-3 rounded-xl bg-white/10 border border-white/20 text-white placeholder-gray-400 focus:outline-none focus:border-blue-400 resize-none scrollbar-thin"
            />
            
            <div className="flex flex-wrap gap-4 mt-4">
              <button
                onClick={analyzeChannel}
                disabled={loading}
                className={`flex-1 min-w-[200px] py-3 px-6 rounded-xl font-semibold text-white transition-all ${
                  loading 
                    ? 'bg-gray-600 cursor-not-allowed' 
                    : 'bg-gradient-to-r from-red-500 to-pink-500 hover:from-red-600 hover:to-pink-600 shadow-lg hover:shadow-xl'
                }`}
              >
                {loading ? '⏳ Analyzing...' : '🔍 Analyze Channels'}
              </button>
              
              {results.length > 0 && (
                <button
                  onClick={exportResults}
                  className="py-3 px-6 rounded-xl font-semibold text-white bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-600 hover:to-emerald-600 shadow-lg hover:shadow-xl transition-all"
                >
                  📥 Export Results
                </button>
              )}
            </div>

            {error && (
              <p className="mt-4 text-red-400 bg-red-500/20 rounded-lg p-3">{error}</p>
            )}
            
            {progress && (
              <p className="mt-4 text-blue-300 bg-blue-500/20 rounded-lg p-3 loading">{progress}</p>
            )}
          </div>

          {/* Results Section */}
          {results.length > 0 && (
            <div className="space-y-6">
              <h2 className="text-2xl font-bold text-white">Results ({results.length} channels)</h2>
              
              {/* Summary Stats */}
              <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                <div className="glass rounded-xl p-4 text-center">
                  <div className="text-3xl mb-2">📧</div>
                  <div className="text-2xl font-bold text-white">
                    {results.reduce((sum, r) => sum + (r.contacts?.emails?.length || 0), 0)}
                  </div>
                  <div className="text-gray-400 text-sm">Emails</div>
                </div>
                <div className="glass rounded-xl p-4 text-center">
                  <div className="text-3xl mb-2">💬</div>
                  <div className="text-2xl font-bold text-white">
                    {results.reduce((sum, r) => sum + (r.contacts?.discord?.length || 0), 0)}
                  </div>
                  <div className="text-gray-400 text-sm">Discord</div>
                </div>
                <div className="glass rounded-xl p-4 text-center">
                  <div className="text-3xl mb-2">📸</div>
                  <div className="text-2xl font-bold text-white">
                    {results.reduce((sum, r) => sum + (r.contacts?.instagram?.length || 0), 0)}
                  </div>
                  <div className="text-gray-400 text-sm">Instagram</div>
                </div>
                <div className="glass rounded-xl p-4 text-center">
                  <div className="text-3xl mb-2">🐦</div>
                  <div className="text-2xl font-bold text-white">
                    {results.reduce((sum, r) => sum + (r.contacts?.twitter?.length || 0), 0)}
                  </div>
                  <div className="text-gray-400 text-sm">Twitter/X</div>
                </div>
                <div className="glass rounded-xl p-4 text-center">
                  <div className="text-3xl mb-2">🔗</div>
                  <div className="text-2xl font-bold text-white">
                    {results.reduce((sum, r) => sum + (r.contacts?.other?.length || 0), 0)}
                  </div>
                  <div className="text-gray-400 text-sm">Other</div>
                </div>
              </div>

              {/* Channel Results */}
              <div className="space-y-4">
                {results.map((result, index) => (
                  <div key={index} className="glass rounded-xl p-6 result-card">
                    <div className="flex items-start justify-between mb-4">
                      <div>
                        <h3 className="text-xl font-bold text-white">
                          {result.channelName || 'Unknown Channel'}
                        </h3>
                        <p className="text-gray-400 text-sm break-all">{result.channelUrl}</p>
                        {result.subscribers && (
                          <p className="text-gray-400 text-sm">{result.subscribers}</p>
                        )}
                      </div>
                      {hasAnyContact(result.contacts) ? (
                        <span className="px-3 py-1 rounded-full bg-green-500/30 text-green-400 text-sm font-medium">
                          ✓ Found Contacts
                        </span>
                      ) : (
                        <span className="px-3 py-1 rounded-full bg-gray-500/30 text-gray-400 text-sm font-medium">
                          No Contacts
                        </span>
                      )}
                    </div>

                    {result.error && (
                      <p className="text-red-400 bg-red-500/20 rounded-lg p-3 mb-4">
                        Error: {result.error}
                      </p>
                    )}

                    {hasAnyContact(result.contacts) && (
                      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {/* Emails */}
                        {result.contacts.emails.length > 0 && (
                          <div className="bg-white/5 rounded-lg p-4">
                            <h4 className="flex items-center gap-2 text-white font-semibold mb-2">
                              <span>📧</span> Emails
                            </h4>
                            <ul className="space-y-1">
                              {result.contacts.emails.map((email, i) => (
                                <li key={i} className="text-blue-300 text-sm break-all">
                                  <a href={`mailto:${email}`} className="hover:underline">{email}</a>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {/* Discord */}
                        {result.contacts.discord.length > 0 && (
                          <div className="bg-white/5 rounded-lg p-4">
                            <h4 className="flex items-center gap-2 text-white font-semibold mb-2">
                              <span>💬</span> Discord
                            </h4>
                            <ul className="space-y-1">
                              {result.contacts.discord.map((discord, i) => (
                                <li key={i} className="text-purple-300 text-sm break-all">
                                  {discord.startsWith('http') ? (
                                    <a href={discord} target="_blank" rel="noopener noreferrer" className="hover:underline">{discord}</a>
                                  ) : discord}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {/* Instagram */}
                        {result.contacts.instagram.length > 0 && (
                          <div className="bg-white/5 rounded-lg p-4">
                            <h4 className="flex items-center gap-2 text-white font-semibold mb-2">
                              <span>📸</span> Instagram
                            </h4>
                            <ul className="space-y-1">
                              {result.contacts.instagram.map((insta, i) => (
                                <li key={i} className="text-pink-300 text-sm break-all">
                                  {insta.startsWith('http') ? (
                                    <a href={insta} target="_blank" rel="noopener noreferrer" className="hover:underline">{insta}</a>
                                  ) : (
                                    <a href={`https://instagram.com/${insta.replace('@', '')}`} target="_blank" rel="noopener noreferrer" className="hover:underline">{insta}</a>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {/* Twitter */}
                        {result.contacts.twitter.length > 0 && (
                          <div className="bg-white/5 rounded-lg p-4">
                            <h4 className="flex items-center gap-2 text-white font-semibold mb-2">
                              <span>🐦</span> Twitter/X
                            </h4>
                            <ul className="space-y-1">
                              {result.contacts.twitter.map((twitter, i) => (
                                <li key={i} className="text-sky-300 text-sm break-all">
                                  {twitter.startsWith('http') ? (
                                    <a href={twitter} target="_blank" rel="noopener noreferrer" className="hover:underline">{twitter}</a>
                                  ) : (
                                    <a href={`https://twitter.com/${twitter.replace('@', '')}`} target="_blank" rel="noopener noreferrer" className="hover:underline">{twitter}</a>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {/* Other */}
                        {result.contacts.other.length > 0 && (
                          <div className="bg-white/5 rounded-lg p-4">
                            <h4 className="flex items-center gap-2 text-white font-semibold mb-2">
                              <span>🔗</span> Other Socials
                            </h4>
                            <ul className="space-y-1">
                              {result.contacts.other.map((link, i) => (
                                <li key={i} className="text-gray-300 text-sm break-all">
                                  <a href={link} target="_blank" rel="noopener noreferrer" className="hover:underline">{link}</a>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Source info */}
                    {result.sources && result.sources.length > 0 && (
                      <div className="mt-4 text-gray-500 text-xs">
                        Found in: {result.sources.join(', ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Footer */}
          <footer className="text-center mt-12 text-gray-500 text-sm">
            <p>YouTube Channel Analyzer - Extract contact info from channels and video descriptions</p>
          </footer>
        </div>
      </main>
    </>
  )
}
