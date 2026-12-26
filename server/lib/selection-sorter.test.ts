import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { buildMacCommand, buildWindowsBat } from "./selection-sorter";

const tmp = path.resolve(os.tmpdir());
const gitBash = "C:\\Program Files\\Git\\bin\\bash.exe";
const bash = process.platform === "win32" ? gitBash : "/bin/bash";

function withTemp(run: (root: string) => void) {
  const root = fs.mkdtempSync(path.join(tmp, "eventfold-sorter-"));
  try { run(root); } finally {
    const resolved = path.resolve(root);
    assert.equal(path.dirname(resolved), tmp);
    assert.ok(path.basename(resolved).startsWith("eventfold-sorter-"));
    fs.rmSync(resolved, { recursive: true, force: true });
  }
}

function put(root: string, relative: string, contents: string) {
  const dest = path.join(root, relative);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, contents);
}

function execute(root: string, kind: "win" | "mac", picks: {folderName: string;originalFilename: string}[], raw = false) {
  const filename = kind === "win" ? "sort.bat" : "sort.command";
  const script = kind === "win" ? buildWindowsBat("Dummy event", picks, picks.length, raw) : buildMacCommand("Dummy event", picks, picks.length, raw);
  fs.writeFileSync(path.join(root, filename), script);
  const child = kind === "win"
    ? spawnSync("cmd.exe", ["/d", "/c", filename], { cwd: root, input: "\r\n", encoding: "utf8", timeout: 10000 })
    : spawnSync(bash, [filename], { cwd: root, encoding: "utf8", timeout: 10000 });
  assert.ifError(child.error);
  return child.status;
}

for (const kind of ["win", "mac"] as const) {
  const skip = kind === "win" ? process.platform !== "win32" : !fs.existsSync(bash);
  describe(kind + " sorter regression", { skip }, () => {
    it("never copies a parent duplicate when a named-folder photo is missing", () => withTemp(root => {
      put(root, "Ceremony/IMG_001.JPG", "correct");
      put(root, "IMG_002.JPG", "unrelated parent");
      put(root, "IMG_002.CR3", "unrelated RAW");
      assert.equal(execute(root, kind, [
        { folderName:"Ceremony", originalFilename:"IMG_001.JPG" },
        { folderName:"Ceremony", originalFilename:"IMG_002.JPG" },
      ], true), 0);
      assert.equal(fs.readFileSync(path.join(root, "Selected/Ceremony/IMG_001.JPG"), "utf8"), "correct");
      assert.ok(!fs.existsSync(path.join(root, "Selected/IMG_002.JPG")));
      assert.ok(!fs.existsSync(path.join(root, "Selected/IMG_002.CR3")));
      assert.equal(fs.readFileSync(path.join(root, "IMG_002.JPG"), "utf8"), "unrelated parent");
    }));

    it("refuses an unrelated parent containing the only same-named photo", () => withTemp(root => {
      put(root, "IMG_001.JPG", "unrelated");
      assert.equal(execute(root, kind, [{folderName:"Ceremony",originalFilename:"IMG_001.JPG"}]), 1);
      assert.ok(!fs.existsSync(path.join(root, "Selected")));
    }));

    it("supports a script placed directly inside the exact named folder", () => withTemp(root => {
      put(root, "Ceremony/IMG 001.JPG", "correct");
      put(root, "Ceremony/IMG 001.CR3", "raw");
      const named = path.join(root, "Ceremony");
      assert.equal(execute(named, kind, [{folderName:"Ceremony",originalFilename:"IMG 001.JPG"}], true), 0);
      assert.equal(fs.readFileSync(path.join(named, "Selected/IMG 001.JPG"), "utf8"), "correct");
      assert.equal(fs.readFileSync(path.join(named, "Selected/IMG 001.CR3"), "utf8"), "raw");
    }));

    it("supports a raw-only match but does not copy wildcard or altered filenames", () => withTemp(root => {
      put(root, "Ceremony/IMG_001.CR3", "raw");
      put(root, "Ceremony/IMG_002.JPG", "unrelated");
      assert.equal(execute(root, kind, [
        {folderName:"Ceremony", originalFilename:"IMG_001.JPG"},
        {folderName:"Ceremony", originalFilename:"IMG_*.JPG"},
      ],true),0);
      assert.equal(fs.readFileSync(path.join(root, "Selected/Ceremony/IMG_001.CR3"), "utf8"),"raw");
      assert.ok(!fs.existsSync(path.join(root, "Selected/Ceremony/IMG_002.JPG")));
    }));

    it("preserves a flat All Photos selection", () => withTemp(root => {
      put(root, "IMG_001.JPG", "flat");
      assert.equal(execute(root, kind, [{folderName:"All Photos",originalFilename:"IMG_001.JPG"}]),0);
      assert.equal(fs.readFileSync(path.join(root, "Selected/IMG_001.JPG"),"utf8"),"flat");
    }));
  });
}
