"use client";
import { Button } from "@/components/ui/button";
import { LoaderPinwheel } from "lucide-react";
import Link from "next/link";
import { useI18n } from "@/components/i18n-provider";
import { ROUTES } from "@/lib/routes";

/** Spinner shown while the upload page checks workspace upload access. */
export function UploadLoading() {
    const { t } = useI18n();
    return (
        <main className="flex min-h-[60vh] items-center justify-center py-24">
            <LoaderPinwheel className="animate-spin text-muted-foreground" aria-label={t("upload.loading")} />
        </main>
    )
}

/** "You can't upload here" view for users without upload permission in the current workspace. */
export function UploadBlocked({ workspaceName }: { workspaceName: string | null }) {
    const { t } = useI18n();
    return (
        <main className="relative isolate mx-auto w-full max-w-xl pb-24 pt-16 sm:pt-24">
            <div aria-hidden className="fixed inset-0 -z-10 bg-background" />
            <h1 className="text-3xl font-bold tracking-tight">{t("upload.blocked.title")}</h1>
            <p className="mt-3 text-muted-foreground">
                {workspaceName
                    ? t("upload.blocked.workspace", { workspace: workspaceName })
                    : t("upload.blocked.generic")}
            </p>
            <Button asChild variant="outline" className="mt-6">
                <Link href={ROUTES.home}>{t("upload.blocked.back")}</Link>
            </Button>
        </main>
    )
}
