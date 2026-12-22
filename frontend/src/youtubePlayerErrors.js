export function getYouTubePlayerError(errorCode) {
  switch (errorCode) {
    case 2:
      return 'YouTube rejected the video ID or an embed setting.'
    case 5:
      return 'YouTube could not play this video in the embedded player.'
    case 100:
      return 'This video is unavailable, private, or has been removed.'
    case 101:
    case 150:
      return 'The video owner does not allow this video to be embedded.'
    case 153:
      return 'YouTube could not verify the page requesting playback. Check your browser privacy or referrer settings.'
    default:
      return 'YouTube could not load this video in the embedded player.'
  }
}
