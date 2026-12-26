import { ProcessingJobType } from "@/generated/prisma/enums"

type JobType = (typeof ProcessingJobType)[keyof typeof ProcessingJobType]

const KEY_PREFIX = "aevumflow"

/** Valkey list holding queued job ids for a job type. */
export const queueKey = (type: JobType) => `${KEY_PREFIX}:queue:${type}`

/** Valkey list holding job ids a worker has claimed for a job type. */
export const processingKey = (type: JobType) => `${KEY_PREFIX}:processing:${type}`

export const ACTIVE_STAGES_KEY = `${KEY_PREFIX}:active`
