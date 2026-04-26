export function runInBackground(promise: Promise<unknown>) {
  promise.catch((error: unknown) => {
    console.error('[async]', error)
  })
}
