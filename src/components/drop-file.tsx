"use client"
import React, { useCallback } from 'react'
import { useDropzone } from 'react-dropzone'
import { Card, CardContent, CardFooter, CardHeader } from './ui/card'
import { useI18n } from '@/components/i18n-provider'

/** Renders a basic drag-and-drop file selection card powered by `react-dropzone`. */
export default function Filezone() {
    const { t } = useI18n()
    const onDrop = useCallback((acceptedFiles: File[]) => {
        if (acceptedFiles.length > 0) {
            console.log(acceptedFiles);
        }
    }, [])
    const { getRootProps, getInputProps, isDragActive } = useDropzone({ onDrop })

    return (
        <Card {...getRootProps()}>
            <CardHeader />
            <CardContent>
                <input {...getInputProps()} />
                {
                    isDragActive ?
                        <p>{t("media.dropFile.active")}</p> :
                        <p>{t("media.dropFile.idle")}</p>
                }
            </CardContent>
            <CardFooter />
        </Card>
    )
}