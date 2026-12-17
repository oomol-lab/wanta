import { z } from "zod"
import { spacesBaseUrl } from "../domain.ts"

export const spaceSchema = z.object({
  id: z.string().min(1),
  teamId: z.string().min(1),
  slug: z.string(),
  name: z.string(),
  status: z.enum(["creating", "live", "suspended", "failed", "deleting"]),
  visibility: z.enum(["team", "public"]),
  building: z.boolean().optional(),
  url: z.url(),
  nextChargeAt: z.number().nullable().optional(),
  graceUntil: z.number().nullable().optional(),
})
export type Space = z.infer<typeof spaceSchema>
export const spaceJobSchema = z.object({
  id: z.string(),
  status: z.enum(["queued", "running", "succeeded", "failed", "cancelled"]),
  version: z.number().nullable().optional(),
  error: z.string().nullable().optional(),
})
export type SpaceJob = z.infer<typeof spaceJobSchema>

/** A presigned object storage upload. The URL is a credential: it is never logged, journaled or returned. */
const storageUploadSchema = z.object({
  method: z.literal("PUT"),
  url: z.url({ protocol: /^https$/ }),
  headers: z.record(z.string(), z.string()),
})
export type SpacesStorageUpload = z.infer<typeof storageUploadSchema>
export const siteUploadDeclaredSchema = z.object({ uploadId: z.string().min(1), upload: storageUploadSchema })
export const backendDeploySchema = z.object({
  id: z.string().min(1),
  status: z.enum(["uploading", "expired", "queued", "running", "active", "superseded", "failed", "cancelled"]),
  error: z.string().nullable().optional(),
})
export type BackendDeploy = z.infer<typeof backendDeploySchema>
export const backendDeployDeclaredSchema = z.object({ deploy: backendDeploySchema, upload: storageUploadSchema })

/** Schema changes that break code already deployed; the service refuses them until they are confirmed. */
export const SPACES_SCHEMA_CONFIRMATIONS = ["column_rename", "unique_index"] as const
export type SpacesSchemaConfirmation = (typeof SPACES_SCHEMA_CONFIRMATIONS)[number]

export interface SpacesIdentity {
  accountId: string
  token: string
  teamName: string
}

export class SpacesApiError extends Error {
  public readonly code: string
  public readonly status: number
  /** Only for `schema_confirmation_required`: the known change kinds the service asks to confirm. */
  public readonly confirmations: SpacesSchemaConfirmation[]
  public constructor(code: string, status: number, confirmations: SpacesSchemaConfirmation[] = []) {
    super(`Spaces: ${code} (HTTP ${status}).`)
    this.code = code
    this.status = status
    this.confirmations = confirmations
  }
}

interface RequestOptions {
  json?: unknown
  /** Idempotency-Key of a write. Upload declarations and commits pass `idempotency: "none"` instead. */
  key?: string
  idempotency?: "none"
  signal?: AbortSignal
  timeoutMs?: number
}

const uploadTimeoutMs = 10 * 60_000
const uploadAttempts = 4
const retryableUploadStatuses = new Set([429, 500, 502, 503, 504])

/** No raw URLs, credentials or backend keys are accepted from the model. */
export class SpacesClient {
  private readonly identity: SpacesIdentity
  private readonly fetcher: typeof fetch
  private readonly baseUrl: string
  public constructor(identity: SpacesIdentity, fetcher: typeof fetch = fetch, baseUrl = spacesBaseUrl) {
    this.identity = identity
    this.fetcher = fetcher
    this.baseUrl = baseUrl
  }

  public async request<T>(
    method: "GET" | "POST",
    pathname: string,
    schema: z.ZodType<T>,
    options: RequestOptions = {},
  ): Promise<T> {
    if (!this.identity.token || !this.identity.teamName.trim())
      throw new Error("Spaces requires an OOMOL account and an explicit team.")
    if (!pathname.startsWith("/v1/spaces") || pathname.includes("..")) throw new Error("Invalid Spaces endpoint.")
    if (method === "POST" && !options.key && options.idempotency !== "none")
      throw new Error("Spaces writes require an idempotency key.")
    const headers: Record<string, string> = {
      authorization: this.identity.token,
      "x-oo-team-name": this.identity.teamName,
      accept: "application/json",
    }
    if (options.key) headers["Idempotency-Key"] = options.key
    if (options.json !== undefined) headers["Content-Type"] = "application/json"
    const timeout = AbortSignal.timeout(options.timeoutMs ?? 60_000)
    const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout
    let response: Response
    try {
      response = await this.fetcher(`${this.baseUrl}${pathname}`, {
        method,
        headers,
        redirect: "error",
        signal,
        body: options.json !== undefined ? JSON.stringify(options.json) : undefined,
      })
    } catch {
      throw new Error(
        "Spaces request did not complete. Its outcome may be unknown; reconcile the existing operation before retrying.",
      )
    }
    const text = await response.text()
    if (text.length > 4 * 1024 * 1024) throw new Error("Spaces response is too large.")
    let payload: unknown
    try {
      payload = JSON.parse(text)
    } catch {
      throw new Error(`Spaces returned an invalid response (HTTP ${response.status}).`)
    }
    if (!response.ok) {
      const error = z
        .object({ code: z.string().regex(/^[a-zA-Z0-9_]+$/), message: z.string().optional() })
        .safeParse(payload)
      if (!error.success) throw new SpacesApiError("request_failed", response.status)
      throw new SpacesApiError(
        error.data.code,
        response.status,
        error.data.code === "schema_confirmation_required" ? schemaConfirmations(error.data.message) : [],
      )
    }
    const parsed = schema.safeParse(payload)
    if (!parsed.success) throw new Error("Spaces returned an unexpected response shape.")
    return parsed.data
  }

  public get(space: string, signal?: AbortSignal): Promise<Space> {
    return this.request("GET", spacePath(space), spaceSchema, { signal })
  }

  /**
   * Sends an archive straight to object storage. The request carries the signed headers only,
   * never the account token or the team, and a failure never quotes the presigned URL.
   */
  public async store(upload: SpacesStorageUpload, zip: Buffer, signal?: AbortSignal): Promise<void> {
    const headers = new Headers(upload.headers)
    for (const name of ["authorization", "cookie", "x-oo-team-name"])
      if (headers.has(name)) throw new Error("Spaces returned an unexpected upload request.")
    const signedLength = headers.get("content-length")
    // The length is signed into the URL; object storage would refuse any other body.
    if (signedLength !== null && signedLength !== String(zip.length))
      throw new Error("Spaces returned an upload that does not match the archive.")
    headers.delete("content-length")
    const deadline = AbortSignal.timeout(uploadTimeoutMs)
    const combined = signal ? AbortSignal.any([signal, deadline]) : deadline
    let failure = "object storage could not be reached"
    for (let attempt = 1; attempt <= uploadAttempts; attempt += 1) {
      combined.throwIfAborted()
      try {
        // The whole archive is one buffer, so a repeated attempt overwrites the same object.
        const response = await this.fetcher(upload.url, {
          method: "PUT",
          headers,
          redirect: "error",
          signal: combined,
          body: new Uint8Array(zip),
        })
        await response.body?.cancel().catch(() => {})
        if (response.ok) return
        failure = `object storage answered HTTP ${response.status}`
        if (!retryableUploadStatuses.has(response.status)) break
      } catch {
        if (combined.aborted) break
        failure = "object storage could not be reached"
      }
      if (attempt < uploadAttempts) await delay(attempt * 1_000, combined)
    }
    combined.throwIfAborted()
    throw new Error(`Spaces upload failed: ${failure}. Nothing new was deployed from this archive.`)
  }
}

export function spacePath(space: string, suffix = ""): string {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9-]{0,99}$/.test(space)) throw new Error("Invalid Space identifier.")
  return `/v1/spaces/${encodeURIComponent(space)}${suffix}`
}

/** Reads only the known change kinds after `confirm=`; the rest of the service message is not kept. */
function schemaConfirmations(message: string | undefined): SpacesSchemaConfirmation[] {
  const listed = /confirm=([a-z_,]+)/.exec(message ?? "")?.[1]?.split(",") ?? []
  return SPACES_SCHEMA_CONFIRMATIONS.filter((item) => listed.includes(item))
}

async function delay(milliseconds: number, signal: AbortSignal): Promise<void> {
  await new Promise<void>((resolve) => {
    const timer = setTimeout(done, milliseconds)
    function done() {
      clearTimeout(timer)
      signal.removeEventListener("abort", done)
      resolve()
    }
    signal.addEventListener("abort", done, { once: true })
  })
}
