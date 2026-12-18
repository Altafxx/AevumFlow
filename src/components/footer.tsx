import Link from "next/link";

// lucide-react 1.x dropped brand icons; this is the same path lucide 0.x shipped.
function GithubIcon({ size = 20 }: { size?: number }) {
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
            <path d="M9 18c-4.51 2-5-2-7-2" />
        </svg>
    );
}

export default function Footer() {
    return (
        <footer className="py-6 border-t bg-background/50 backdrop-blur-xl">
            <div className="container mx-auto px-4 sm:px-6 lg:px-8">
                <div className="flex items-center justify-between">
                    <p className="text-sm text-muted-foreground">
                        © {new Date().getFullYear()}
                    </p>
                    <div className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 bg-primary rounded-full translate-y-[1px]" />
                        <span className="font-medium">AevumFlow</span>
                    </div>
                    <Link
                        href="https://github.com/Altafxx/aevumflow"
                        target="_blank"
                        className="text-muted-foreground hover:text-primary transition-colors"
                    >
                        <GithubIcon size={20} />
                    </Link>
                </div>
            </div>
        </footer>
    );
}

// https://vod.danielaltaf.dev/video/5cdfbbd7-9f86-4f29-a967-67d6df55d0c1.json/master.m3u8
// https://vod.danielaltaf.dev/video/597554da-6282-4a93-92a8-f09eb4c756b0.json/master.m3u8

