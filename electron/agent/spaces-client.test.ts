import { expect, test, vi } from "vitest"
import { z } from "zod"
import { SpacesApiError, SpacesClient } from "./spaces-client.ts"

test("Spaces never follows a redirect carrying the Wanta account token", async () => {
  const fetcher = vi.fn<typeof fetch>(async (_url, init) => {
    expect(init?.redirect).toBe("error")
    throw new TypeError("redirect forbidden")
  })
  const client = new SpacesClient({ accountId: "a", token: "account-secret", teamName: "team" }, fetcher)
  await expect(client.get("demo")).rejects.toThrow("outcome may be unknown")
  expect(fetcher).toHaveBeenCalledOnce()
})

test("missing team and missing write idempotency fail before any network request", async () => {
  const fetcher = vi.fn<typeof fetch>()
  const identity = { accountId: "a", token: "account-secret", teamName: "" }
  await expect(new SpacesClient(identity, fetcher).get("demo")).rejects.toThrow("explicit team")
  await expect(
    new SpacesClient({ ...identity, teamName: "team" }, fetcher).request("POST", "/v1/spaces", z.object({})),
  ).rejects.toThrow("idempotency")
  expect(fetcher).not.toHaveBeenCalled()
})

test("upstream diagnostics cannot echo credentials into tool errors", async () => {
  const fetcher = vi.fn<typeof fetch>(async () =>
    Response.json({ code: "insufficient_balance", message: "account-secret" }, { status: 402 }),
  )
  const client = new SpacesClient({ accountId: "a", token: "account-secret", teamName: "team" }, fetcher)
  await expect(client.get("demo")).rejects.toThrow("insufficient_balance (HTTP 402)")
  try {
    await client.get("demo")
  } catch (error) {
    expect(String(error)).not.toContain("account-secret")
  }
})

const upload = {
  method: "PUT" as const,
  url: "https://storage.example.test/site.zip?X-Amz-Signature=presigned-secret",
  headers: { "Content-Type": "application/zip", "Content-Length": "3" },
}

test("archives go to object storage with the signed headers only, never the account token or team", async () => {
  const fetcher = vi.fn<typeof fetch>(async () => new Response(null, { status: 200 }))
  const client = new SpacesClient({ accountId: "a", token: "account-secret", teamName: "team" }, fetcher)
  await client.store(upload, Buffer.from("zip"))
  const [url, init] = fetcher.mock.calls[0]!
  expect(url).toBe(upload.url)
  expect(init?.method).toBe("PUT")
  expect(init?.redirect).toBe("error")
  const headers = new Headers(init?.headers)
  expect(headers.get("content-type")).toBe("application/zip")
  expect(headers.get("authorization")).toBeNull()
  expect(headers.get("x-oo-team-name")).toBeNull()
})

test("a storage upload is retried on transient failures and its errors never quote the presigned URL", async () => {
  const fetcher = vi.fn<typeof fetch>(async () => new Response("busy", { status: 503 }))
  fetcher.mockRejectedValueOnce(new TypeError(`fetch failed: ${upload.url}`))
  const client = new SpacesClient({ accountId: "a", token: "account-secret", teamName: "team" }, fetcher)
  const failure = await client.store(upload, Buffer.from("zip")).catch((error: unknown) => error)
  expect(String(failure)).toContain("HTTP 503")
  expect(String(failure)).not.toContain("presigned-secret")
  expect(fetcher).toHaveBeenCalledTimes(4)
}, 15_000)

test("a storage upload whose signed length does not match the archive is refused before sending", async () => {
  const fetcher = vi.fn<typeof fetch>()
  const client = new SpacesClient({ accountId: "a", token: "account-secret", teamName: "team" }, fetcher)
  await expect(client.store(upload, Buffer.from("larger zip"))).rejects.toThrow("does not match")
  expect(fetcher).not.toHaveBeenCalled()
})

test("upload declarations and commits carry no idempotency key, other writes still require one", async () => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({}))
  const client = new SpacesClient({ accountId: "a", token: "account-secret", teamName: "team" }, fetcher)
  await client.request("POST", "/v1/spaces/demo/deploy-uploads", z.object({}), {
    json: { sizeBytes: 3 },
    idempotency: "none",
  })
  expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get("Idempotency-Key")).toBeNull()
  await expect(client.request("POST", "/v1/spaces", z.object({}))).rejects.toThrow("idempotency")
})

test("a schema confirmation error keeps only the known change kinds, not the service message", async () => {
  const fetcher = vi.fn<typeof fetch>(async () =>
    Response.json(
      {
        code: "schema_confirmation_required",
        message: "needs confirmation (confirm=unique_index,drop_table,column_rename): secret_table.secret_column",
      },
      { status: 409 },
    ),
  )
  const client = new SpacesClient({ accountId: "a", token: "account-secret", teamName: "team" }, fetcher)
  const failure = await client.get("demo").catch((error: unknown) => error)
  expect(failure).toBeInstanceOf(SpacesApiError)
  expect((failure as SpacesApiError).confirmations).toEqual(["column_rename", "unique_index"])
  expect(String(failure)).not.toContain("secret_table")
})
