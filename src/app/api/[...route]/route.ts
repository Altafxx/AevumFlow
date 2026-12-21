import { fetchExploreVideos } from '@/app/action/video'
import { fetchVideoByIDWithAuth } from '@/lib/video-queries'
import { fetchFolders } from '@/app/action/folder'
import { Hono } from 'hono'
import { handle } from '@hono/vercel'
import { ApiError } from 'next/dist/server/api-utils'
import { revalidatePath } from 'next/cache'
import { INTERNAL_TOKEN_HEADER, isInternalRequest } from '@/lib/internal-request'

// export const runtime = 'edge'

const app = new Hono().basePath('/api')

app.get('/videos', async (c) => {
    const videos = await fetchExploreVideos()

    return c.json(videos)
})

app.get('/videos/:id', async (c) => {
    const id = Number(c.req.param('id'))
    if (!Number.isInteger(id) || id < 1) return c.json({ error: "Not found" }, 404)

    const video = await fetchVideoByIDWithAuth(id)
    if (!video) return c.json({ error: "Not found" }, 404)

    // An explicit allow-list: the folder name is only for its members, and the allowed list is the uploader's business.
    return c.json({
        id: video.id,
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

app.get('folder', async (c) => {
    const folder = await fetchFolders()

    return c.json(folder)
})

app.get('/revalidate', async (c) => {
    if (!isInternalRequest(c.req.header(INTERNAL_TOKEN_HEADER))) {
        return c.json({ error: 'Forbidden' }, 403)
    }

    const params = c.req.query()

    if (!params.path?.startsWith('/')) throw new ApiError(400, 'Path is required')

    revalidatePath(params.path)

    return c.json({ message: 'Revalidated' })
})

export const GET = handle(app)
// export const POST = handle(app)
