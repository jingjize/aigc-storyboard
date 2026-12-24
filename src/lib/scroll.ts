export function scrollToShot(shotId: string) {
  document.getElementById(`shot-${shotId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}
