type UploadListener = (active: boolean) => void

let activeUploads = 0
const listeners = new Set<UploadListener>()

function emit() {
    const active = activeUploads > 0
    for (const listener of listeners) listener(active)
}

export function hasActiveUpload() {
    return activeUploads > 0
}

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

export function subscribeActiveUploads(listener: UploadListener) {
    listeners.add(listener)
    listener(activeUploads > 0)
    return () => {
        listeners.delete(listener)
    }
}
