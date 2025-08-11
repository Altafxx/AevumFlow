import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { db } from '@/lib/db-client';

export async function GET(request: NextRequest) {
    try {
        // Get the original URI from nginx
        const originalUri = request.headers.get('x-original-uri');
        
        if (!originalUri) {
            return NextResponse.json({ error: 'Missing original URI' }, { status: 400 });
        }

        // Extract video path from URI (e.g., /video/filename.json/master.m3u8)
        const videoPathMatch = originalUri.match(/^\/video\/(.+?)\.json/);
        
        if (!videoPathMatch) {
            return NextResponse.json({ error: 'Invalid video path' }, { status: 400 });
        }

        const videoFileName = videoPathMatch[1];
        
        // Handle folder structure in path
        let folderPath = '';
        let fileName = videoFileName;
        
        if (videoFileName.includes('/')) {
            const pathParts = videoFileName.split('/');
            fileName = pathParts.pop() || '';
            folderPath = pathParts.join('/');
        }

        // Find the video in database
        const video = await db.video.findFirst({
            where: {
                path: {
                    contains: `${fileName}.json`
                }
            },
            include: {
                folder: true,
                owner: true
            }
        });

        if (!video) {
            return NextResponse.json({ error: 'Video not found' }, { status: 404 });
        }

        // Check if video is public
        if (video.isPublic) {
            // If folder exists, check folder permissions
            if (video.folder && !video.folder.isPublic) {
                return await checkFolderAccess(request, video.folder);
            }
            return NextResponse.json({ access: 'granted' }, { status: 200 });
        }

        // Video is private, check authentication
        const token = await getToken({ req: request });
        
        if (!token || !token.sub) {
            return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
        }

        const userId = token.sub;

        // Check if user is the owner
        if (video.ownerId === userId) {
            return NextResponse.json({ access: 'granted' }, { status: 200 });
        }

        // Check if user is in allowed users list
        if (video.allowedUsers) {
            try {
                const allowedUserIds = JSON.parse(video.allowedUsers);
                if (Array.isArray(allowedUserIds) && allowedUserIds.includes(userId)) {
                    return NextResponse.json({ access: 'granted' }, { status: 200 });
                }
            } catch (error) {
                console.error('Error parsing allowedUsers:', error);
            }
        }

        // Check folder permissions if video is in a folder
        if (video.folder) {
            return await checkFolderAccess(request, video.folder);
        }

        // Access denied
        return NextResponse.json({ error: 'Access denied' }, { status: 403 });

    } catch (error) {
        console.error('Video access check error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}

async function checkFolderAccess(request: NextRequest, folder: any) {
    // If folder is public, grant access
    if (folder.isPublic) {
        return NextResponse.json({ access: 'granted' }, { status: 200 });
    }

    // Folder is private, check authentication
    const token = await getToken({ req: request });
    
    if (!token || !token.sub) {
        return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const userId = token.sub;

    // Check if user is the folder owner
    if (folder.ownerId === userId) {
        return NextResponse.json({ access: 'granted' }, { status: 200 });
    }

    // Check if user is in folder's allowed users list
    if (folder.allowedUsers) {
        try {
            const allowedUserIds = JSON.parse(folder.allowedUsers);
            if (Array.isArray(allowedUserIds) && allowedUserIds.includes(userId)) {
                return NextResponse.json({ access: 'granted' }, { status: 200 });
            }
        } catch (error) {
            console.error('Error parsing folder allowedUsers:', error);
        }
    }

    // Access denied
    return NextResponse.json({ error: 'Access denied' }, { status: 403 });
}

// Handle HEAD requests (nginx auth_request uses HEAD by default)
export async function HEAD(request: NextRequest) {
    const response = await GET(request);
    return new NextResponse(null, { 
        status: response.status,
        headers: response.headers 
    });
}
