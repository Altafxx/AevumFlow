type UploadListener = (active: boolean) => void

let activeUploads = 0
const listeners = new Set<UploadListener>()

function emit() {
    const active = activeUploads > 0
    for (const listener of listeners) listener(active)
}

/** Whether any upload is currently in progress in this browser session. */
export function hasActiveUpload() {
    return activeUploads > 0
}

/** Marks an upload as started and notifies listeners; returns an idempotent callback that ends it. */
export function beginActiveUpload() {
    activeUploads += 1
    emit()
    let ended = false
    return () => {
        if (ended) return
        ended = true
        activeUploads = Math.max(0, activeUploads - 1)
        emit()
    }
}

/** Subscribes to active-upload changes, calling the listener immediately with the current state; returns an unsubscribe function. */
export function subscribeActiveUploads(listener: UploadListener) {
    listeners.add(listener)
    listener(activeUploads > 0)
    return () => {
        listeners.delete(listener)
    }
}
