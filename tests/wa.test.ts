import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createFamilyServer } from "../server/app.ts";
import { bridgeRequest } from "../server/netlify-bridge.ts";
import { treeFixture } from "./fixtures/tree.ts";
import { createBackup } from "../src/backup.ts";
import { waNumber } from "../src/wa-number.ts";

test("nomor WA lokal, internasional, dan input yang tidak boleh menjadi tautan", () => {
  for (const phone of ["0812-3456-7890", "6281234567890", "+62 812 3456 7890"])
    assert.equal(waNumber(phone), "6281234567890");
  for (const phone of [
    "",
    "123",
    "08120x34567890",
    "+62081234567890",
    "08123456789?text=hai",
    "08+123456789",
  ])
    assert.equal(waNumber(phone), "");
  assert.equal(waNumber("+1 (555) 123-4567"), "15551234567");
});

test(
  "undangan WA sekali pakai, persetujuan dan pemisahan jalur serta ruang keluarga",
  { skip: !process.env.TEST_WA_DATABASE_URL },
  async () => {
    const origin = "http://localhost";
    const app = await createFamilyServer({
      database: process.env.TEST_WA_DATABASE_URL!,
      origin,
      staticDir: "dist",
      bootstrapToken: "test-only",
      enableFamilyRegistration: true,
    });
    app.listen(0, "127.0.0.1");
    await once(app, "listening");
    type User = { cookie: string; id: string; familyCode?: string };
    const call = async (path: string, data?: any, who?: User) => {
      const zip = data instanceof Uint8Array;
      const response = await bridgeRequest(
        new Request(origin + "/api/" + path, {
          method: zip ? "PUT" : data ? "POST" : "GET",
          headers: {
            Origin: origin,
            ...(who
              ? { Cookie: who.cookie, "X-Silsilah-Account": who.id }
              : {}),
            "Content-Type": zip ? "application/zip" : "application/json",
          },
          body: zip
            ? Buffer.from(data)
            : data
              ? JSON.stringify(data)
              : undefined,
        }),
        "203.0.113.34",
        app.handleRequest,
      );
      const result = await response.json();
      return {
        status: response.status,
        ...result,
        cookie: response.headers.get("set-cookie")?.split(";")[0],
      };
    };
    function session(r: any): User {
      assert.ok(r.cookie, r.error);
      return { ...r.user, cookie: r.cookie };
    }
    const password = "tes-keluarga-privat-123";
    try {
      const profile = { name: "Pemilik", login: "utama", password };
      const owner = session(
        await call("setup", { ...profile, code: "test-only" }),
      );
      const second = session(
        await call("register-family", {
          ...profile,
          familyName: "Ruang privat",
        }),
      );
      const data = treeFixture(),
        phone = "081234567890";
      data.persons[1].phone = phone;
      data.persons[2].phone = "081212121212";
      const zip = () => createBackup(data, async () => "");
      for (const actor of [owner, second])
        assert.equal(
          (await call("snapshot?baseRevision=0", await zip(), actor)).status,
          200,
        );
      const input = { person: "P", name: "P", phone };
      const issue = (who?: User, p = input) => call("wa/invite", p, who);
      const list = async (who: User) =>
        (await call("wa/requests", undefined, who)).rows;
      const approve = (who: User, id: string) =>
        call("wa/requests", { id, action: "approve" }, who);
      assert.equal((await issue()).status, 401);
      assert.equal(
        (await issue(owner, { ...input, phone: "081255555555" })).status,
        409,
      );
      assert.equal(
        (await call("wa/contact", { number: "salah" }, owner)).status,
        400,
      );
      assert.equal(
        (await call("wa/contact", { number: "081255557777" }, owner)).number,
        "6281255557777",
      );
      assert.equal(
        (await call("wa/contact", undefined, owner)).number,
        "6281255557777",
      );
      assert.equal((await call("wa/contact", undefined, second)).number, "");
      assert.equal(
        (await call("wa/contact", { number: "+6281344448888" }, second)).number,
        "6281344448888",
      );
      const first = await issue(owner);
      assert.equal(first.admin, "6281255557777");
      assert.equal(first.number, "6281234567890");
      assert.equal((await list(second)).length, 0);
      const confirm = (await issue(owner)).confirm;
      assert.equal((await approve(owner, confirm)).status, 409);
      const { token, login } = await call(
        "wa/invite",
        { ...input, replace: confirm },
        owner,
      );
      assert.equal(
        (await call("wa/claim", { token: first.token })).status,
        410,
      );
      const inspect = await call("wa/claim", { token }, second);
      assert.equal(inspect.familyCode, "");
      assert.equal(inspect.admin, "6281255557777");
      assert.equal(inspect.login, login);
      assert.equal(inspect.cookie, undefined);
      assert.equal(
        (await call("wa/claim", { token, password: "pendek" })).status,
        400,
      );
      const responses = await Promise.all([
        call("wa/claim", { token, password, role: "owner", person: "G" }),
        call("wa/claim", { token, password }),
      ]);
      assert.deepEqual(responses.map((r) => r.status).sort(), [202, 410]);
      assert.equal((await call("login", { login, password })).status, 401);
      const [row] = await list(owner);
      assert.equal(row.pending, true);
      assert.equal(row.password, undefined);
      assert.equal(row.token, undefined);
      assert.equal((await call("revision", undefined, owner)).waPending, 1);
      assert.equal((await approve(second, row.id)).status, 409);
      assert.equal((await approve(owner, row.id)).status, 200);
      assert.equal((await approve(owner, row.id)).status, 409);
      assert.equal((await issue(owner)).status, 409);
      const editor = session(await call("login", { login, password }));
      const user = (await call("members", undefined, owner)).users.find(
        (u: any) => u.login === login,
      );
      assert.equal(user.role, "editor");
      assert.equal(user.branch_id, "P");
      assert.equal((await call("wa/requests", undefined, editor)).status, 403);
      assert.equal(
        (await call("wa/contact", { number: "" }, editor)).status,
        403,
      );
      assert.equal(
        (await call("wa/contact", { number: "" }, owner)).number,
        "",
      );
      const other = await issue(second);
      assert.equal(other.admin, "6281344448888");
      assert.equal(
        (await call("wa/claim", { token: other.token, password }, owner))
          .familyCode,
        second.familyCode,
      );
      assert.equal(
        (await approve(second, (await list(second))[0].id)).status,
        200,
      );
      assert.equal(
        (await call("login", { login: other.login, password })).status,
        401,
      );
      assert.equal(
        session(
          await call("login", {
            login: other.login,
            password,
            familyCode: second.familyCode,
          }),
        ).familyCode,
        second.familyCode,
      );
      const child = await issue(editor, {
        person: "C",
        name: "C",
        phone: data.persons[2].phone!,
      });
      assert.equal(child.status, 200);
      assert.equal(
        (
          await call(
            "wa/requests",
            { id: (await list(owner))[0].id, action: "reject" },
            owner,
          )
        ).status,
        200,
      );
      assert.equal(
        (await call("wa/claim", { token: child.token, password })).status,
        410,
      );
      const pendingChild = await issue(editor, {
        person: "C",
        name: "C",
        phone: data.persons[2].phone!,
      });
      data.persons[2].phone = "081255552222";
      data.persons.push({ ...data.persons[1], id: "NEW", name: "New" });
      const proposal = await call(
        "snapshot?baseRevision=1",
        await zip(),
        editor,
      );
      assert.equal(proposal.status, 202);
      assert.equal(
        (await call("wa/claim", { token: pendingChild.token, password }))
          .status,
        410,
      );
      const draft = await issue(editor, { person: "NEW", name: "New", phone });
      assert.equal(draft.proposed, true);
      assert.equal(
        (await call("wa/claim", { token: draft.token, password })).status,
        202,
      );
      const pending = (await list(owner))[0];
      assert.equal(pending.ready, false);
      assert.equal((await approve(owner, pending.id)).status, 409);
      assert.equal(
        (
          await call(
            "proposals/" + proposal.proposalId + "/decision",
            { action: "approve", version: proposal.proposalVersion },
            owner,
          )
        ).status,
        200,
      );
      assert.equal((await approve(owner, pending.id)).status, 200);
    } finally {
      await new Promise<void>((resolve) => app.close(() => resolve()));
    }
  },
);
