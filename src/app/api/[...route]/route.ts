import { fetchExploreVideos, fetchVideoByIDWithAuth } from '@/app/action/video'
import { fetchFolders } from '@/app/action/folder'
import { Hono } from 'hono'
import { handle } from '@hono/vercel'
import { ApiError } from 'next/dist/server/api-utils'
import { revalidatePath } from 'next/cache'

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

    // A folder name is only for the folder's members.
    return c.json({ ...video, folder: undefined })
})

app.get('folder', async (c) => {
    const folder = await fetchFolders()

    return c.json(folder)
})

app.get('/revalidate', async (c) => {
    const params = c.req.query()

    if (!params.path) throw new ApiError(400, 'Path is required')

    revalidatePath(params.path)

    return c.json({ message: 'Revalidated' })
})

export const GET = handle(app)
// export const POST = handle(app)
