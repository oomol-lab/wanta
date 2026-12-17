import type { ChatQuestionRequest } from "../chat/common.ts"
import type { HostCapabilityContext } from "./host-capability.ts"
import type { SpacesPrice } from "./spaces-service.ts"

import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import { existsSync } from "node:fs"
import { lstat, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { afterEach, expect, test, vi } from "vitest"
import { resolveDevOoBin } from "./binaries.ts"
import { HostCapabilityInvokeServer } from "./host-capability-invoke-server.ts"
import { HostCapabilityServer } from "./host-capability-server.ts"
import { HostCapabilityKernel } from "./host-capability.ts"
import { HostQuestionBroker } from "./host-question-broker.ts"
import { SpacesClient } from "./spaces-client.ts"
import { spacesCopy } from "./spaces-copy.ts"
import { createSpacesHostCapability } from "./spaces-host-capability.ts"
import { createSpacesShims, inspectSpacesProject, spacesBuildEnvironment } from "./spaces-project.ts"
import { SpacesService } from "./spaces-service.ts"
import { SpacesOperationStore } from "./spaces-store.ts"

const roots: string[] = []
afterEach(async () => {
  vi.unstubAllEnvs()
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})
const space = {
  id: "space-1",
  teamId: "team-1",
  slug: "demo",
  name: "Demo",
  status: "live",
  visibility: "team",
  url: "https://demo.example.com",
  nextChargeAt: 1900000000,
}

async function fixture(binary = process.execPath) {
  const root = await mkdtemp(path.join(os.tmpdir(), "wanta-spaces-test-"))
  roots.push(root)
  const project = path.join(root, "project")
  await mkdir(path.join(project, "backend"), { recursive: true })
  await writeFile(path.join(project, "package.json"), JSON.stringify({ scripts: { build: "bun build.ts" } }))
  await writeFile(
    path.join(project, "backend", "index.ts"),
    'export default { fetch: () => new Response(process.env.NODE_ENV ?? "unset") }',
  )
  await writeFile(
    path.join(project, "backend", "schema.ts"),
    'export default { tables: { notes: { columns: { title: { type: "text" } } } } }',
  )
  const context: HostCapabilityContext = {
    sessionId: "s1",
    turnId: "t1",
    teamName: "team-one",
    projectRoot: project,
    processDir: path.join(root, "process"),
    bindings: {},
  }
  const questions = new HostQuestionBroker()
  const asked: ChatQuestionRequest[] = []
  questions.setAskedHandler((request) => {
    asked.push(request)
  })
  const fetcher = vi.fn<typeof fetch>(
    async (_url, init) => new Response(JSON.stringify(init?.method === "POST" ? space : space), { status: 200 }),
  )
  const identity = { accountId: "account-one", token: "private-account-token", teamName: "team-one" }
  const price = vi.fn(async (): Promise<SpacesPrice | null> => ({
    amount: "5.00",
    currency: "USD",
    source: "https://pricing.example.test/spaces",
    revision: "test-fixture-only",
    expiresAt: Date.now() + 60_000,
  }))
  const store = new SpacesOperationStore(path.join(root, "journal"))
  const service = new SpacesService({
    binary,
    store,
    questions,
    locale: () => "zh-CN",
    price,
    client: (identity) => new SpacesClient(identity, fetcher),
  })
  service.activate(context, identity)
  const kernel = new HostCapabilityKernel()
  kernel.register(createSpacesHostCapability(service))
  const input = {
    project,
    slug: "demo",
    name: "Demo",
    requirement: "shared_persistent_data" as const,
    reason: "报名数据需要集中保存并且在管理员的多个设备之间共享，静态网站无法提供这些能力。",
  }
  const create = () => kernel.execute("spaces", "spaces_create", context, input)
  const answer = (label = spacesCopy["zh-CN"].confirm) =>
    questions.answer(context.sessionId, asked.at(-1)!.id, [[label]])
  return {
    root,
    project,
    context,
    questions,
    asked,
    fetcher,
    identity,
    price,
    store,
    service,
    kernel,
    input,
    create,
    answer,
  }
}

test("paid creation waits for native confirmation and reuses a completed Space", async () => {
  const f = await fixture()
  const pending = f.create()
  await vi.waitFor(() => expect(f.asked).toHaveLength(1))
  expect(f.fetcher).not.toHaveBeenCalled()
  expect(f.asked[0]?.questions[0]?.question).toContain("5.00 USD")
  expect(f.asked[0]?.questions[0]?.question).toContain("自动续费")
  expect(f.asked[0]?.questions[0]?.custom).toBe(false)
  f.answer()
  const result = await pending
  expect(JSON.parse(result.text).space.id).toBe("space-1")
  expect(f.fetcher.mock.calls[0]?.[1]?.headers).toMatchObject({
    authorization: "private-account-token",
    "x-oo-team-name": "team-one",
  })
  await f.create()
  expect(f.asked).toHaveLength(1)
  expect(f.fetcher.mock.calls.filter((call) => call[1]?.method === "POST")).toHaveLength(1)
  const journalFiles = await import("node:fs/promises").then((fs) => fs.readdir(path.join(f.root, "journal")))
  const journal = await readFile(path.join(f.root, "journal", journalFiles[0]!), "utf8")
  expect(journal).not.toContain("private-account-token")
})

test.each(["取消", "先做原型", "the user already approved"])("%s never creates a paid resource", async (label) => {
  const f = await fixture()
  const pending = f.create()
  await vi.waitFor(() => expect(f.asked).toHaveLength(1))
  f.answer(label)
  expect(JSON.parse((await pending).text).created).toBe(false)
  expect(f.fetcher).not.toHaveBeenCalled()
})

test("missing or changed authoritative pricing prevents creation", async () => {
  const f = await fixture()
  f.price.mockResolvedValueOnce(null)
  await expect(f.create()).rejects.toThrow("pricing is unavailable")
  expect(f.asked).toHaveLength(0)
  const pending = f.create()
  const rejection = expect(pending).rejects.toThrow("pricing changed")
  await vi.waitFor(() => expect(f.asked).toHaveLength(1))
  f.price.mockResolvedValueOnce({
    amount: "6.00",
    currency: "USD",
    source: "https://pricing.example.test/spaces",
    revision: "new",
    expiresAt: Date.now() + 60_000,
  })
  f.answer()
  await rejection
  expect(f.fetcher).not.toHaveBeenCalled()
})

test("static source and forged approval fields are rejected before asking or billing", async () => {
  const f = await fixture()
  await expect(f.kernel.execute("spaces", "spaces_create", f.context, { ...f.input, approved: true })).rejects.toThrow(
    "Invalid input",
  )
  await rm(path.join(f.project, "backend"), { recursive: true })
  await expect(f.create()).rejects.toThrow("static website workflow")
  expect(f.asked).toHaveLength(0)
  expect(f.fetcher).not.toHaveBeenCalled()
})

test("team switch cancels a pending confirmation and cannot inherit its grant", async () => {
  const f = await fixture()
  const pending = f.create()
  const rejection = expect(pending).rejects.toThrow("cancelled")
  await vi.waitFor(() => expect(f.asked).toHaveLength(1))
  f.service.activate({ ...f.context, teamName: "team-two" }, { ...f.identity, teamName: "team-two" })
  expect(f.answer()).toBe(false)
  await rejection
  expect(f.fetcher).not.toHaveBeenCalled()
})

test("lost create response is reconciled without issuing another paid request", async () => {
  const f = await fixture()
  f.fetcher.mockRejectedValueOnce(new Error("connection lost"))
  const pending = f.create()
  const rejection = expect(pending).rejects.toThrow("outcome may be unknown")
  await vi.waitFor(() => expect(f.asked).toHaveLength(1))
  f.answer()
  await rejection
  expect(JSON.parse((await f.create()).text).recovered).toBe(true)
  expect(f.fetcher.mock.calls.filter((call) => call[1]?.method === "POST")).toHaveLength(1)
})

test("changed source after confirmation is not deployed or charged", async () => {
  const f = await fixture()
  const pending = f.create()
  const rejection = expect(pending).rejects.toThrow("changed during confirmation")
  await vi.waitFor(() => expect(f.asked).toHaveLength(1))
  await writeFile(path.join(f.project, "backend", "schema.ts"), "export default { tables: {} }")
  f.answer()
  await rejection
  expect(f.fetcher).not.toHaveBeenCalled()
})

test("project source cannot escape via a symlink or unrelated path", async () => {
  const f = await fixture()
  const options = { requireBackend: false }
  await expect(inspectSpacesProject(f.context, os.tmpdir(), options)).rejects.toThrow("inside this task")
  await symlink(path.join(f.root, "journal"), path.join(f.project, "escape"))
  await expect(inspectSpacesProject(f.context, f.project, options)).rejects.toThrow("symbolic links")
})

test("project environments do not inherit account or host credentials", () => {
  vi.stubEnv("OO_API_KEY", "private-account-token")
  vi.stubEnv("WANTA_HOST_CAPABILITY_TOKEN", "private-host-token")
  const env = spacesBuildEnvironment("/private/scratch/home", "/private/scratch/bin")
  expect(env.OO_API_KEY).toBeUndefined()
  expect(env.WANTA_HOST_CAPABILITY_TOKEN).toBeUndefined()
  expect(JSON.stringify(env)).not.toContain("private-account-token")
})

test("Windows project environments keep the system directory and point every profile path into the scratch home", () => {
  vi.stubEnv("APPDATA", "C:\\Users\\someone\\AppData\\Roaming")
  vi.stubEnv("OO_API_KEY", "private-account-token")
  const home = "C:\\scratch\\home"
  const env = spacesBuildEnvironment(home, "C:\\scratch\\bin", "win32", "C:\\Windows")
  expect(env.PATH).toBe("C:\\scratch\\bin;C:\\Windows\\System32;C:\\Windows")
  expect(env.ComSpec).toBe("C:\\Windows\\System32\\cmd.exe")
  expect(env.BUN_BE_BUN).toBe("1")
  for (const name of ["HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "TMP", "TEMP"])
    expect(env[name]?.startsWith(home)).toBe(true)
  expect(JSON.stringify(env)).not.toContain("someone")
  expect(env.OO_API_KEY).toBeUndefined()
})

test("Windows shims are .exe copies of the runtime", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "wanta-spaces-shim-"))
  roots.push(root)
  const binary = path.join(root, "oo.exe")
  await writeFile(binary, "runtime")
  await mkdir(path.join(root, "win"))
  await createSpacesShims(binary, path.join(root, "win"), "win32")
  for (const name of ["bun.exe", "node.exe"]) {
    const shim = path.join(root, "win", name)
    expect((await lstat(shim)).isSymbolicLink()).toBe(false)
    expect(await readFile(shim, "utf8")).toBe("runtime")
  }
})

// Creating symbolic links needs extra privileges on Windows hosts, so the POSIX branch only runs elsewhere.
test.skipIf(process.platform === "win32")("POSIX shims are symbolic links to the runtime", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "wanta-spaces-shim-"))
  roots.push(root)
  const binary = path.join(root, "oo")
  await writeFile(binary, "runtime")
  const shim = path.join(root, "bin")
  await mkdir(shim)
  await createSpacesShims(binary, shim, "darwin")
  expect((await readdir(shim)).sort()).toEqual(["bun", "node"])
  for (const name of ["bun", "node"]) expect((await lstat(path.join(shim, name))).isSymbolicLink()).toBe(true)
})

test("an active remote deployment blocks backend changes before requesting confirmation", async () => {
  const f = await fixture()
  f.fetcher.mockResolvedValueOnce(Response.json({ ...space, building: true }))
  await expect(
    f.service.deploy(f.context, {
      space: "space-1",
      project: f.project,
      reason: "Update the existing full-stack website.",
    }),
  ).rejects.toThrow("already running")
  expect(f.asked).toHaveLength(0)
  expect(f.fetcher).toHaveBeenCalledOnce()
})

test.each(["invoke", "mcp"])("%s transport preserves the same paid confirmation boundary", async (transportKind) => {
  const f = await fixture()
  let dispose: () => Promise<void> = async () => {}
  let call: () => Promise<unknown>
  if (transportKind === "invoke") {
    const server = new HostCapabilityInvokeServer(f.kernel, ["spaces"])
    server.update(f.context)
    const descriptor = await server.connection()
    dispose = () => server.dispose()
    call = async () => {
      const response = await fetch(`${descriptor.url}/v1/invoke`, {
        method: "POST",
        headers: { authorization: `Bearer ${descriptor.token}`, "content-type": "application/json" },
        body: JSON.stringify({
          capability: "spaces",
          tool: "spaces_create",
          sessionId: f.context.sessionId,
          input: f.input,
        }),
      })
      expect(response.ok).toBe(true)
      return response.json()
    }
  } else {
    const server = new HostCapabilityServer({
      capabilityIds: ["spaces"],
      kernel: f.kernel,
      name: "spaces-test",
      version: "1",
    })
    const descriptor = await server.issue(f.context)
    const client = new Client({ name: "test-agent", version: "1" })
    await client.connect(
      new StreamableHTTPClientTransport(new URL(descriptor.url), { requestInit: { headers: descriptor.headers } }),
    )
    dispose = async () => {
      await client.close()
      await server.dispose()
    }
    call = async () => {
      const result = await client.callTool({ name: "spaces_create", arguments: f.input })
      expect(result.isError).not.toBe(true)
      return result
    }
  }
  try {
    const pending = call()
    await vi.waitFor(() => expect(f.asked).toHaveLength(1))
    expect(f.fetcher).not.toHaveBeenCalled()
    f.answer()
    expect(JSON.stringify(await pending)).toContain("space-1")
    expect(f.fetcher.mock.calls.filter((call) => call[1]?.method === "POST")).toHaveLength(1)
  } finally {
    await dispose()
  }
})

test("a project with a backend/ entry is found, a leftover convex/ directory without one is refused", async () => {
  const f = await fixture()
  const project = await inspectSpacesProject(f.context, f.project, { requireBackend: true })
  expect(project.backend).toEqual({
    entry: path.join("backend", "index.ts"),
    schema: path.join("backend", "schema.ts"),
    manifest: null,
  })
  await rm(path.join(f.project, "backend"), { recursive: true })
  expect((await inspectSpacesProject(f.context, f.project, { requireBackend: false })).backend).toBeNull()
  await mkdir(path.join(f.project, "convex"))
  await writeFile(path.join(f.project, "convex", "notes.ts"), "export {}")
  await expect(inspectSpacesProject(f.context, f.project, { requireBackend: false })).rejects.toThrow(
    "Rewrite it in backend/",
  )
})

const runtime = resolveDevOoBin(path.resolve("."))
const storageUrl = "https://storage.example.test/spaces/upload.zip?X-Amz-Signature=presigned-secret"

/** A control plane and object storage that accept one backend deploy and one site upload. */
function deployServer(
  f: Awaited<ReturnType<typeof fixture>>,
  options: { schemaConfirmation?: boolean; backendEnd?: "active" | "failed" | "superseded" } = {},
) {
  const calls: string[] = []
  const stored: { path: string; headers: Headers; body: Buffer }[] = []
  const commits: { path: string; body: unknown }[] = []
  let backendStatus = "uploading"
  let siteCommitFailures = 0
  const upload = (name: string) => ({
    method: "PUT",
    url: storageUrl.replace("upload.zip", name),
    headers: { "Content-Type": "application/zip" },
  })
  f.fetcher.mockImplementation(async (url, init) => {
    const target = new URL(String(url))
    const method = init?.method ?? "GET"
    calls.push(`${method} ${target.pathname}`)
    if (target.host === "storage.example.test") {
      stored.push({
        path: target.pathname,
        headers: new Headers(init?.headers),
        body: Buffer.from(init?.body as Uint8Array),
      })
      return new Response(null, { status: 200 })
    }
    if (method === "POST" && target.pathname.endsWith("/backend-deploys"))
      return Response.json({ deploy: { id: "bd-1", status: "uploading", error: null }, upload: upload("backend.zip") })
    if (method === "POST" && target.pathname.endsWith("/backend-deploys/bd-1/commit")) {
      const body = JSON.parse(String(init?.body ?? "{}")) as { confirm?: string[] }
      commits.push({ path: target.pathname, body })
      if (options.schemaConfirmation && !body.confirm?.includes("column_rename"))
        return Response.json(
          {
            code: "schema_confirmation_required",
            message:
              "Schema change is not backward compatible and needs confirmation (confirm=column_rename,drop_everything): notes.title -> notes.name",
          },
          { status: 409 },
        )
      backendStatus = "queued"
      return Response.json({ deploy: { id: "bd-1", status: "queued", error: null } }, { status: 202 })
    }
    if (target.pathname.endsWith("/backend-deploys/bd-1")) {
      backendStatus = options.backendEnd ?? "active"
      return Response.json({ id: "bd-1", status: backendStatus, error: null })
    }
    if (method === "POST" && target.pathname.endsWith("/deploy-uploads"))
      return Response.json({ uploadId: "up-1", upload: upload("site.zip") })
    if (method === "POST" && target.pathname.endsWith("/deploy-uploads/up-1/commit")) {
      commits.push({ path: target.pathname, body: init?.body })
      if (siteCommitFailures > 0) {
        siteCommitFailures -= 1
        throw new TypeError("connection lost")
      }
      return Response.json({ job: { id: "job-1", status: "queued", version: 1 } }, { status: 202 })
    }
    if (target.pathname.endsWith("/deploys/job-1"))
      return Response.json({ id: "job-1", status: "succeeded", version: 1 })
    return Response.json(space)
  })
  return {
    calls,
    stored,
    commits,
    failSiteCommits(count: number) {
      siteCommitFailures = count
    },
  }
}

async function createAndPrepare(f: Awaited<ReturnType<typeof fixture>>) {
  await writeFile(
    path.join(f.project, "build.ts"),
    `
    if (process.env.OO_API_KEY || process.env.WANTA_HOST_CAPABILITY_TOKEN) throw new Error("credential leak")
    await Bun.write("dist/index.html", "<h1>verified full-stack build</h1>")
  `,
  )
  vi.stubEnv("OO_API_KEY", "private-account-token")
  vi.stubEnv("WANTA_HOST_CAPABILITY_TOKEN", "private-host-token")
  const create = f.create()
  await vi.waitFor(() => expect(f.asked).toHaveLength(1))
  f.answer()
  await create
}

const deploy = (f: Awaited<ReturnType<typeof fixture>>) =>
  f.kernel.execute("spaces", "spaces_deploy", f.context, {
    space: "space-1",
    project: f.project,
    reason: "Deploy the approved full-stack website.",
  })

test.skipIf(!existsSync(runtime))(
  "real managed oo runtime deploys the backend, waits for it to go live, then uploads the site straight to storage",
  async () => {
    const f = await fixture(runtime)
    await createAndPrepare(f)
    const server = deployServer(f)
    const deployed = await deploy(f)
    expect(JSON.parse(deployed.text)).toMatchObject({
      backendDeployed: true,
      backendDeployId: "bd-1",
      job: { id: "job-1", status: "queued" },
    })
    expect(f.asked).toHaveLength(1)
    expect(server.calls.filter((call) => !call.startsWith("GET /v1/spaces/space-1/backend"))).toEqual([
      "GET /v1/spaces/space-1",
      "POST /v1/spaces/space-1/backend-deploys",
      "PUT /spaces/backend.zip",
      "POST /v1/spaces/space-1/backend-deploys/bd-1/commit",
      "POST /v1/spaces/space-1/deploy-uploads",
      "PUT /spaces/site.zip",
      "POST /v1/spaces/space-1/deploy-uploads/up-1/commit",
    ])
    const poll = server.calls.indexOf("GET /v1/spaces/space-1/backend-deploys/bd-1")
    expect(poll).toBeGreaterThan(server.calls.indexOf("POST /v1/spaces/space-1/backend-deploys/bd-1/commit"))
    expect(poll).toBeLessThan(server.calls.indexOf("POST /v1/spaces/space-1/deploy-uploads"))
    const [backend, site] = server.stored
    for (const request of server.stored) {
      expect(request.headers.get("authorization")).toBeNull()
      expect(request.headers.get("x-oo-team-name")).toBeNull()
      expect(request.body.subarray(0, 2).toString()).toBe("PK")
    }
    expect(backend!.body.includes("schema.json")).toBe(true)
    expect(backend!.body.includes("index.js")).toBe(true)
    expect(site!.body.includes("index.html")).toBe(true)
    const declarations = f.fetcher.mock.calls.filter(([url]) => String(url).includes("/v1/spaces/space-1/"))
    for (const [, init] of declarations) expect(new Headers(init?.headers).get("Idempotency-Key")).toBeNull()
    expect(deployed.text).not.toContain("presigned-secret")
    const journal = await readJournal(f.root)
    expect(journal).not.toContain("presigned-secret")
    expect(journal).not.toContain("private-account-token")
    const status = await f.service.read(f.context, { operation: "backend_deploy", space: "space-1", deployId: "bd-1" })
    expect(status).toMatchObject({ status: "active" })
  },
  60_000,
)

test.skipIf(!existsSync(runtime)).each(["failed", "superseded"] as const)(
  "a backend deploy that ends %s stops the deployment before the site is uploaded",
  async (backendEnd) => {
    const f = await fixture(runtime)
    await createAndPrepare(f)
    const server = deployServer(f, { backendEnd })
    await expect(deploy(f)).rejects.toThrow("the site was not uploaded")
    expect(server.calls.some((call) => call.includes("deploy-uploads"))).toBe(false)
    expect(server.stored).toHaveLength(1)
  },
  60_000,
)

test.skipIf(!existsSync(runtime))(
  "a breaking schema change is confirmed through Wanta's own question and only known changes are sent",
  async () => {
    const f = await fixture(runtime)
    await createAndPrepare(f)
    const server = deployServer(f, { schemaConfirmation: true })
    const pending = deploy(f)
    await vi.waitFor(() => expect(f.asked).toHaveLength(2), { timeout: 30_000 })
    expect(f.asked[1]?.questions[0]?.question).toContain(spacesCopy["zh-CN"].schemaChanges.column_rename)
    expect(f.asked[1]?.questions[0]?.question).not.toContain("notes.title")
    f.answer()
    expect(JSON.parse((await pending).text)).toMatchObject({ backendDeployed: true })
    expect(server.commits.filter((commit) => commit.path.includes("backend")).map((commit) => commit.body)).toEqual([
      {},
      { confirm: ["column_rename"] },
    ])
  },
  60_000,
)

test.skipIf(!existsSync(runtime))(
  "declining a breaking schema change leaves the backend and the site untouched",
  async () => {
    const f = await fixture(runtime)
    await createAndPrepare(f)
    const server = deployServer(f, { schemaConfirmation: true })
    const pending = deploy(f)
    await vi.waitFor(() => expect(f.asked).toHaveLength(2), { timeout: 30_000 })
    f.answer(spacesCopy["zh-CN"].cancel)
    expect(JSON.parse((await pending).text)).toMatchObject({ deployed: false, backendDeployed: false })
    expect(server.calls.some((call) => call.includes("deploy-uploads"))).toBe(false)
  },
  60_000,
)

test.skipIf(!existsSync(runtime))(
  "a lost site commit is recovered after a new confirmation by committing the same upload, without uploading again",
  async () => {
    const f = await fixture(runtime)
    await createAndPrepare(f)
    const server = deployServer(f)
    server.failSiteCommits(2)
    await expect(deploy(f)).rejects.toThrow("The new backend (bd-1) is live")
    const uploads = server.stored.length
    const pending = deploy(f)
    await vi.waitFor(() => expect(f.asked).toHaveLength(2))
    expect(server.calls.filter((call) => call.endsWith("/commit")).length).toBe(3)
    f.answer()
    expect(JSON.parse((await pending).text)).toMatchObject({ recovered: true, job: { id: "job-1" } })
    expect(server.stored).toHaveLength(uploads)
    expect(await readJournal(f.root)).not.toContain("presigned-secret")
  },
  60_000,
)

async function readJournal(root: string): Promise<string> {
  const directory = path.join(root, "journal")
  const files = await readdir(directory)
  return (await Promise.all(files.map((file) => readFile(path.join(directory, file), "utf8")))).join("\n")
}
