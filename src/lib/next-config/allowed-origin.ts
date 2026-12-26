/** Origins allowed to call server actions: the local/Docker app hosts plus any comma-separated `ALLOWED_ORIGINS`. */
export default function allowedOrigins(): string[] {
    const allowedOriginEnv = process.env.ALLOWED_ORIGINS || '';
    const allowedOriginsArray = allowedOriginEnv.split(",");
    return [
        ...["localhost:3000", "127.0.0.1:3000", "app:3000"],
        ...(allowedOriginEnv ? allowedOriginsArray : [])
    ];
} 