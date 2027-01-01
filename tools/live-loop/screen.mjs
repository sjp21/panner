/** Behind a locked screen macOS may stop drawing windows, so a run there proves nothing. @param {string} session what `ioreg -a -n Root -d 1` says */
export function isLocked(session) {
  if (!/<key>kCGSSessionOnConsoleKey<\/key>\s*<true\/>/.test(session)) return true
  return /<key>CGSSessionScreenIsLocked<\/key>\s*<true\/>/.test(session)
}
