import { docsSource } from "@/lib/docs-source"
import { DocsLayout } from "fumadocs-ui/layouts/docs"
import { RootProvider } from "fumadocs-ui/provider/next"
import type { ReactNode } from "react"
import "./docs.css"

/** Documentation layout wrapping `/docs` pages in Fumadocs navigation and sidebar tree. */
export default function Layout({ children }: { children: ReactNode }) {
    return (
        <RootProvider>
            <div className="min-h-screen bg-fd-background text-fd-foreground">
                <DocsLayout
                    tree={docsSource.getPageTree()}
                    nav={{
                        title: "AevumFlow Docs",
                        url: "/docs",
                    }}
                    links={[
                        {
                            text: "Back to App",
                            url: "/",
                        },
                    ]}
                >
                    {children}
                </DocsLayout>
            </div>
        </RootProvider>
    )
}
