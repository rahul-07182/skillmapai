const VERIFIED_YOUTUBE_VIDEOS = [
  {
    skills: ['html'],
    id: 'BsDoLVMnmZs',
    title: 'HTML Tutorial For Beginners In Hindi (With Notes) 🔥',
    channel: 'CodeWithHarry',
    duration: '3:11:12',
    thumbnail: 'https://i.ytimg.com/vi/BsDoLVMnmZs/hqdefault.jpg',
    level: 'Beginner',
  },
  {
    skills: ['python'],
    id: 'gfDE2a7MKjA',
    title: 'Python Tutorial For Beginners In Hindi (With Notes) 🔥',
    channel: 'CodeWithHarry',
    duration: '11:52:24',
    thumbnail: 'https://i.ytimg.com/vi/gfDE2a7MKjA/hqdefault.jpg',
    level: 'Beginner',
  },
  {
    skills: ['css'],
    id: 'yfoY53QXEnI',
    title: 'CSS Crash Course For Absolute Beginners',
    channel: 'Traversy Media',
    duration: '1:25:11',
    thumbnail: 'https://i.ytimg.com/vi/yfoY53QXEnI/hqdefault.jpg',
    level: 'Beginner',
  },
  {
    skills: ['react'],
    id: 'bMknfKXIFA8',
    title: "React Course - Beginner's Tutorial for React JavaScript Library [2022]",
    channel: 'freeCodeCamp.org',
    duration: '11:55:27',
    thumbnail: 'https://i.ytimg.com/vi/bMknfKXIFA8/hqdefault.jpg',
    level: 'Beginner',
  },
  {
    skills: ['react'],
    id: 'w7ejDZ8SWv8',
    title: 'React JS Crash Course',
    channel: 'Traversy Media',
    duration: '1:48:47',
    thumbnail: 'https://i.ytimg.com/vi/w7ejDZ8SWv8/hqdefault.jpg',
    level: 'Beginner',
  },
  {
    skills: ['javascript'],
    id: 'hdI2bqOjy3c',
    title: 'JavaScript Crash Course For Beginners',
    channel: 'Traversy Media',
    duration: '1:40:30',
    thumbnail: 'https://i.ytimg.com/vi/hdI2bqOjy3c/hqdefault.jpg',
    level: 'Beginner',
  },
  {
    skills: ['javascript'],
    id: 'jS4aFq5-91M',
    title: 'JavaScript Programming - Full Course',
    channel: 'freeCodeCamp.org',
    duration: '7:44:20',
    thumbnail: 'https://i.ytimg.com/vi/jS4aFq5-91M/hqdefault.jpg',
    level: 'Beginner',
  },
  {
    skills: ['sql'],
    id: 'HXV3zeQKqGY',
    title: 'SQL Tutorial - Full Database Course for Beginners',
    channel: 'freeCodeCamp.org',
    duration: '4:20:39',
    thumbnail: 'https://i.ytimg.com/vi/HXV3zeQKqGY/hqdefault.jpg',
    level: 'Beginner',
  },
  {
    skills: ['git'],
    id: 'RGOj5yH7evk',
    title: 'Git and GitHub for Beginners - Crash Course',
    channel: 'freeCodeCamp.org',
    duration: '1:08:30',
    thumbnail: 'https://i.ytimg.com/vi/RGOj5yH7evk/hqdefault.jpg',
    level: 'Beginner',
  },
  {
    skills: ['node.js'],
    id: 'fBNz5xF-Kx4',
    title: 'Node.js Crash Course',
    channel: 'Traversy Media',
    duration: '1:30:07',
    thumbnail: 'https://i.ytimg.com/vi/fBNz5xF-Kx4/hqdefault.jpg',
    level: 'Beginner',
  },
  {
    skills: ['spreadsheets', 'excel'],
    id: 'Vl0H-qTclOg',
    title: 'Microsoft Excel Tutorial for Beginners - Full Course',
    channel: 'freeCodeCamp.org',
    duration: '2:26:09',
    thumbnail: 'https://i.ytimg.com/vi/Vl0H-qTclOg/hqdefault.jpg',
    level: 'Beginner',
  },
]

export function getYoutubeRecommendations(skillName) {
  const normalizedSkill = typeof skillName === 'string' ? skillName.trim().toLowerCase() : ''
  return VERIFIED_YOUTUBE_VIDEOS
    .filter((video) => video.skills.includes(normalizedSkill))
    .slice(0, 3)
}

export function getYoutubeSearchUrl(skillName, topic = '') {
  const skill = typeof skillName === 'string' ? skillName.trim() : ''
  const lesson = typeof topic === 'string' ? topic.trim() : ''
  const query = `${skill} ${lesson || 'beginner tutorial'}`.trim()
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`
}
