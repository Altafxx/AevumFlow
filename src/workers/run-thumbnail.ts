import { ProcessingJobType } from "@/lib/video-queue"
import { startWorker } from "@/workers/run-worker"

void startWorker(ProcessingJobType.THUMBNAIL)
