import { docsSource } from "@/lib/docs-source"
import { DocsLayout } from "fumadocs-ui/layouts/docs"
import { RootProvider } from "fumadocs-ui/provider/next"
import type { ReactNode } from "react"
import "./docs.css"

export default function Layout({ children }: { children: ReactNode }) {
    return (
        <RootProvider>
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
        </RootProvider>
    )
}
