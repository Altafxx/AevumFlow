import { fetchExploreVideos } from '@/app/action/video-reads'
import { fetchVideoByIDWithAuth } from '@/lib/video-queries'
import { fetchFolders } from '@/app/action/folder'
import { Hono } from 'hono'
import { createLogger } from '@/lib/logger'
import { parsePage } from "@/lib/pagination"

const log = createLogger('api')
import { handle } from '@hono/vercel'
import { revalidatePath } from 'next/cache'
import { INTERNAL_TOKEN_HEADER, isInternalRequest } from '@/lib/internal-request'

const app = new Hono().basePath('/api')

app.onError((error, c) => {
    log.error('Unhandled API error', { err: error })
    return c.json({ error: 'Internal server error' }, 500)
})

app.get('/videos', async (c) => {
    const { items } = await fetchExploreVideos(undefined, parsePage(c.req.query("page")))

    return c.json(items)
})

app.get('/videos/:id', async (c) => {
    const id = c.req.param('id').trim()
    if (!id) return c.json({ error: "Not found" }, 404)

    const video = await fetchVideoByIDWithAuth(id)
    if (!video) return c.json({ error: "Not found" }, 404)

    // An explicit allow-list: the folder name is only for its members, and the allowed list is the uploader's business.
    return c.json({
        id: video.id,
        publicId: video.publicId,
        title: video.title,
        description: video.description,
        path: video.path,
        thumbnail: video.thumbnail,
        visibility: video.visibility,
        isProcessing: video.isProcessing,
        isReady: video.isReady,
        viewCount: video.viewCount,
        createdAt: video.createdAt,
        workspaceId: video.workspaceId,
        owner: video.owner ? { id: video.owner.id, name: video.owner.name } : null,
        versions: video.versions.map((version) => ({ resolution: version.resolution, createdAt: version.createdAt })),
    })
})

app.get('/folder', async (c) => {
    const folder = await fetchFolders()

    return c.json(folder)
})

app.get('/revalidate', async (c) => {
    if (!isInternalRequest(c.req.header(INTERNAL_TOKEN_HEADER))) {
        return c.json({ error: 'Forbidden' }, 403)
    }

    const params = c.req.query()

    if (!params.path?.startsWith('/')) return c.json({ error: 'Path is required' }, 400)

    revalidatePath(params.path)

    return c.json({ message: 'Revalidated' })
})

export const GET = handle(app)
