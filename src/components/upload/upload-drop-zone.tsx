"use client";
import { Button } from "@/components/ui/button";
import { FileVideo, RefreshCw, Trash2 } from "lucide-react";
import { useState } from "react";
import { useI18n } from "@/components/i18n-provider";
import { localizeFormError } from "@/lib/i18n/form-errors";
import { formatSize } from "@/components/upload/upload-helpers";

/** Opens the hidden `#video` file input's picker. */
function openFilePicker() {
    document.getElementById("video")?.click();
}

interface UploadDropZoneProps {
    previewUrl: string | null;
    selectedFile: File | null;
    isUploading: boolean;
    videoError?: unknown;
    onChooseFiles: (files: FileList | null) => void;
    onClear: () => void;
}

/** Video picker with drag and drop, local preview, uploading overlay, Replace/Remove actions, and the video validation error. */
export function UploadDropZone({ previewUrl, selectedFile, isUploading, videoError, onChooseFiles, onClear }: UploadDropZoneProps) {
    const { t, locale } = useI18n();
    const [isDragging, setIsDragging] = useState(false);

    return (
        <div className="min-w-0">
            <input
                id="video"
                type="file"
                accept="video/*"
                className="sr-only"
                tabIndex={-1}
                aria-hidden
                onChange={(event) => onChooseFiles(event.target.files)}
            />

            <div
                onDragOver={(event) => {
                    event.preventDefault();
                    if (!isUploading) setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(event) => {
                    event.preventDefault();
                    setIsDragging(false);
                    if (!isUploading) onChooseFiles(event.dataTransfer.files);
                }}
                className={`relative aspect-video overflow-hidden rounded-xl bg-[#1B1F3A] text-white shadow-[0_30px_60px_-30px_rgba(27,31,58,0.6)] ring-2 transition-[box-shadow] ${isDragging ? "ring-[#F5A524]" : videoError ? "ring-destructive" : "ring-transparent"}`}
            >
                {previewUrl ? (
                    <video
                        key={previewUrl}
                        src={previewUrl}
                        controls={!isUploading}
                        muted
                        playsInline
                        preload="metadata"
                        className="h-full w-full bg-black object-contain"
                    />
                ) : (
                    <button
                        type="button"
                        onClick={() => openFilePicker()}
                        className="group flex h-full w-full flex-col items-center justify-center gap-4 px-6 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#F5A524]"
                    >
                        <span className="flex size-16 items-center justify-center rounded-full bg-white/10 transition-colors group-hover:bg-white/15">
                            <FileVideo size={28} aria-hidden />
                        </span>
                        <span>
                            <span className="block text-lg font-semibold">
                                {isDragging ? t("upload.drop.dragging") : t("upload.drop.idle")}
                            </span>
                            <span className="mt-1 block text-sm text-white/70">{t("upload.drop.choose")}</span>
                        </span>
                    </button>
                )}

                {isUploading ? (
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#1B1F3A] to-transparent px-5 pb-5 pt-16">
                        <p className="text-sm font-medium">{t("upload.uploading")}</p>
                        <div className="relative mt-3 h-1.5 overflow-hidden rounded-full bg-white/20">
                            <div className="encoding-sweep absolute inset-y-0 left-0 rounded-full bg-[#F5A524]" />
                        </div>
                    </div>
                ) : null}
            </div>

            {selectedFile ? (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                    <p className="min-w-0 text-sm">
                        <span className="block truncate font-medium">{selectedFile.name}</span>
                        <span className="text-muted-foreground">{formatSize(selectedFile.size)}</span>
                    </p>
                    <div className="flex gap-2">
                        <Button type="button" variant="outline" size="sm" disabled={isUploading} onClick={() => openFilePicker()}>
                            <RefreshCw className="h-4 w-4" />
                            {t("upload.replace")}
                        </Button>
                        <Button type="button" variant="ghost" size="sm" disabled={isUploading} onClick={onClear}>
                            <Trash2 className="h-4 w-4" />
                            {t("common.remove")}
                        </Button>
                    </div>
                </div>
            ) : null}
            {videoError ? <p role="alert" className="mt-3 text-sm text-destructive">{localizeFormError(String(videoError), locale)}</p> : null}
        </div>
    );
}
