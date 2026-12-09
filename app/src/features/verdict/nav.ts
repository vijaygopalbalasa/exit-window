// A tiny signal so the Check tab press and Android Back can ask the Check screen to return to its input and examples.
const listeners = new Set<() => void>()

export function onCheckTop(fn: () => void): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function requestCheckTop(): void {
  listeners.forEach((l) => l())
}
