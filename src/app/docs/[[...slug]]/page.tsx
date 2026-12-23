import { docsSource } from "@/lib/docs-source"
import defaultMdxComponents from "fumadocs-ui/mdx"
import { DocsBody, DocsDescription, DocsPage, DocsTitle } from "fumadocs-ui/layouts/docs/page"
import type { Metadata } from "next"
import { notFound } from "next/navigation"

export default async function Page(props: {
    params: Promise<{ slug?: string[] }>
}) {
    const params = await props.params
    const page = docsSource.getPage(params.slug)
    if (!page) notFound()

    const { body: MDX, toc } = await page.data.load()

    return (
        <DocsPage toc={toc}>
            <DocsTitle>{page.data.title}</DocsTitle>
            <DocsDescription>{page.data.description}</DocsDescription>
            <DocsBody>
                <MDX components={{ ...defaultMdxComponents }} />
            </DocsBody>
        </DocsPage>
    )
}

export async function generateStaticParams() {
    return docsSource.generateParams()
}

export async function generateMetadata(props: {
    params: Promise<{ slug?: string[] }>
}): Promise<Metadata> {
    const params = await props.params
    const page = docsSource.getPage(params.slug)
    if (!page) notFound()

    return {
        title: `${page.data.title} — AevumFlow Docs`,
        description: page.data.description,
    }
}
