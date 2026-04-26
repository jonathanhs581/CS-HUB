export function runInBackground(promise: Promise<unknown>) {
  promise.catch((error: unknown) => {
    console.error('[async]', error)
  })
}

export function runAllInBackground(promises: Array<Promise<unknown>>) {
  for (const promise of promises) {
    runInBackground(promise)
  }
}
