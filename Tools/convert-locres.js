// 將引擎內建的 zh-Hans 編輯器語系檔 (locres v3) 轉為正體中文 zh-Hant, 輸出到本外掛的 Content/Localization
// 用法: npm install && node convert-locres.js [輸出路徑]
// 引擎路徑由專案 .uproject 的 EngineAssociation 自動解析, 來源與 uec.ps1 相同 (LauncherInstalled.dat / HKCU Builds)
// 轉換只改寫檔案尾端的共用字串表 (經 OpenCC s2twp 簡轉繁), magic / 版本 / namespace / key / source hash / 字串索引全部原樣保留,
// 因此不會出現 key 對不上或 hash 需要重算的問題
// 人工修正寫在 overrides.json, 每次轉換時套用, 不直接改 .locres
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const OpenCC = require("opencc-js");

const LocResMagic = [0x7574140e, 0xfc034a67, 0x9d90154a, 0x1b7f37c3];
const convert = OpenCC.Converter({ from: "cn", to: "twp" });

function readLocres(file) {
  const b = fs.readFileSync(file);
  if (b.length < 33) throw new Error(`${file}: 檔案太小`);
  for (let i = 0; i < 4; ++i) {
    if (b.readUInt32LE(i * 4) !== LocResMagic[i]) throw new Error(`${file}: 不是 LocRes v3 (magic 不符)`);
  }
  const version = b[16];
  if (version !== 3) throw new Error(`${file}: 不支援的 LocRes 版本 ${version}`);

  const stringArrayOffset = Number(b.readBigInt64LE(17));
  const entryCount = b.readUInt32LE(25);
  const namespaceCount = b.readUInt32LE(29);
  if (!(stringArrayOffset > 33 && stringArrayOffset < b.length)) throw new Error(`${file}: 字串表位移異常`);

  const entries = b.subarray(33, stringArrayOffset);

  let p = stringArrayOffset;
  const stringCount = b.readInt32LE(p);
  p += 4;
  if (stringCount < 0) throw new Error(`${file}: 字串數量異常`);

  const strings = [];
  for (let i = 0; i < stringCount; ++i) {
    const len = b.readInt32LE(p);
    p += 4;
    let s;
    if (len < 0) {
      const n = -len;
      s = b.toString("utf16le", p, p + (n - 1) * 2);
      p += n * 2;
    } else {
      s = b.toString("latin1", p, p + (len - 1));
      p += len;
    }
    const refCount = b.readInt32LE(p);
    p += 4;
    strings.push({ s, refCount });
  }
  if (p !== b.length) throw new Error(`${file}: 字串表結尾不符 (${p} != ${b.length})`);

  return { b, stringArrayOffset, entryCount, namespaceCount, entries, strings };
}

function writeLocres(file, src, translated) {
  const parts = [];
  const count = Buffer.alloc(4);
  count.writeInt32LE(translated.length, 0);
  parts.push(count);

  for (let i = 0; i < translated.length; ++i) {
    const t = translated[i];
    const isAscii = /^[\x00-\x7f]*$/.test(t);
    const lenBuf = Buffer.alloc(4);
    if (isAscii) {
      const n = t.length + 1;
      lenBuf.writeInt32LE(n, 0);
      parts.push(lenBuf, Buffer.from(t + "\0", "latin1"));
    } else {
      const n = t.length + 1;
      lenBuf.writeInt32LE(-n, 0);
      const sb = Buffer.alloc(n * 2);
      sb.write(t, 0, "utf16le");
      parts.push(lenBuf, sb);
    }
    const rc = Buffer.alloc(4);
    rc.writeInt32LE(src.strings[i].refCount, 0);
    parts.push(rc);
  }

  const header = Buffer.from(src.b.subarray(0, 33));
  const stringArrayOffset = 33 + src.entries.length;
  header.writeBigInt64LE(BigInt(stringArrayOffset), 17);

  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([header, src.entries, ...parts]));
}

// 載入人工修正表. terms 對 OpenCC 轉換後的文字做子字串替換, from 要寫正體;
// exact 對原始簡體字串做整句取代 (優先於 terms), from 要寫簡體; 兩者的 to 都是直接輸出的正體
function loadOverrides(overridesFile, targets) {
  if (!fs.existsSync(overridesFile)) {
    return { terms: [], exact: [] };
  }
  const raw = JSON.parse(fs.readFileSync(overridesFile, "utf8").replace(/^\uFEFF/, ""));
  const all = { terms: [], exact: [] };

  for (const kind of ["terms", "exact"]) {
    const list = raw[kind] || [];
    if (!Array.isArray(list)) throw new Error(`${overridesFile}: ${kind} 必須是陣列`);

    const seen = new Set();
    for (let i = 0; i < list.length; ++i) {
      const item = list[i];
      const where = `${overridesFile}: ${kind}[${i}]`;
      if (!item || typeof item.from !== "string" || typeof item.to !== "string") {
        throw new Error(`${where}: 需要字串欄位 from 與 to`);
      }
      if (!item.from || !item.to) throw new Error(`${where}: from 與 to 不可為空`);
      const target = item.target === undefined || item.target === "*" ? "*" : item.target;
      if (target !== "*" && !targets.includes(target)) {
        throw new Error(`${where}: 未知的 target "${item.target}", 可用值為 * 或 ${targets.join(", ")}`);
      }
      const key = `${target}\u0000${item.from}`;
      if (seen.has(key)) throw new Error(`${where}: target=${target} 的 from 重複`);
      seen.add(key);
      all[kind].push({ target, from: item.from, to: item.to, hits: 0 });
    }
  }

  return all;
}

function makeReplacer(overrides, target) {
  const pick = (kind) => overrides[kind].filter((it) => it.target === "*" || it.target === target);
  const exactByOrigin = new Map();
  for (const it of pick("exact")) {
    if (!exactByOrigin.has(it.from)) exactByOrigin.set(it.from, it);
  }
  // 先套用該 target 專屬詞彙, 再套用全域詞彙; 同一組內長詞優先, 避免短詞先吃掉長詞的一部分
  const terms = [...pick("terms").filter((it) => it.target !== "*"), ...pick("terms").filter((it) => it.target === "*")];
  terms.sort((a, b) => b.from.length - a.from.length);

  return (source) => {
    const exact = exactByOrigin.get(source);
    if (exact) {
      exact.hits++;
      return exact.to;
    }

    let text = convert(source);
    for (const term of terms) {
      if (text.includes(term.from)) {
        term.hits += text.split(term.from).length - 1;
        text = text.split(term.from).join(term.to);
      }
    }
    return text;
  };
}

function convertFile(inFile, outFile, replace) {
  const src = readLocres(inFile);
  const translated = src.strings.map((it) => replace(it.s));
  writeLocres(outFile, src, translated);

  // 驗證: 重新讀回, 確認結構與 entry 區塊完全一致
  const check = readLocres(outFile);
  if (check.strings.length !== src.strings.length) throw new Error(`${outFile}: 字串數量不一致`);
  if (!check.entries.equals(src.entries)) throw new Error(`${outFile}: entry 區塊不一致`);

  const changed = translated.filter((t, i) => t !== src.strings[i].s).length;
  return {
    file: outFile,
    entries: src.entryCount,
    namespaces: src.namespaceCount,
    strings: src.strings.length,
    changed,
    sizeKB: Math.round(fs.statSync(outFile).size / 1024),
  };
}

// 引擎編輯器語系分成這幾個 target, 每個 target 各是一個 localization path
const jobs = ["Category", "Editor", "Engine", "Keywords", "PropertyNames", "ToolTips"];

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
}

// 從起點往上找 .uproject, 專案根目錄或外掛 Tools 目錄下執行都能找到
function findUproject(startDir) {
  let dir = path.resolve(startDir);
  for (;;) {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      entries = [];
    }
    const hit = entries.find((it) => it.isFile() && it.name.toLowerCase().endsWith(".uproject"));
    if (hit) return path.join(dir, hit.name);
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

// 與 uec.ps1 相同: HKCU Builds 可對應版本字串、GUID 或自訂引擎名稱
function readRegisteredBuilds() {
  const builds = new Map();
  let output;
  try {
    output = execFileSync("reg", ["query", "HKCU\\Software\\Epic Games\\Unreal Engine\\Builds"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return builds;
  }
  for (const line of output.split(/\r?\n/)) {
    const match = line.match(/^\s+(.+?)\s{4,}REG_[A-Z_]+\s{4,}(.+?)\s*$/);
    if (match) builds.set(match[1], match[2]);
  }
  return builds;
}

// 與 uec.ps1 相同: 收集所有候選引擎安裝路徑, 取第一個含有 Engine\Build\BatchFiles\Build.bat 的
function resolveEngineRoot() {
  const uproject = findUproject(process.cwd()) || findUproject(__dirname);
  if (!uproject) {
    throw new Error("找不到 .uproject, 請在專案目錄或其子目錄下執行");
  }

  const engineAssociation = readJson(uproject).EngineAssociation;
  if (!engineAssociation) {
    throw new Error(`${uproject}: EngineAssociation 為空`);
  }

  const candidates = [];
  if (/^\d+\.\d+$/.test(engineAssociation)) {
    const programData = process.env.ProgramData || path.join(process.env.SystemDrive || "C:", "ProgramData");
    const launcherData = path.join(programData, "Epic", "UnrealEngineLauncher", "LauncherInstalled.dat");
    if (fs.existsSync(launcherData)) {
      const installed = readJson(launcherData).InstallationList || [];
      for (const item of installed) {
        if (item.AppName === `UE_${engineAssociation}` && item.InstallLocation) {
          candidates.push(item.InstallLocation);
        }
      }
    }
  }

  const registered = readRegisteredBuilds();
  if (registered.has(engineAssociation)) {
    candidates.push(registered.get(engineAssociation));
  }

  const engineRoot = candidates.find(
    (dir) => dir && fs.existsSync(path.join(dir, "Engine", "Build", "BatchFiles", "Build.bat"))
  );
  if (!engineRoot) {
    throw new Error(
      `EngineAssociation "${engineAssociation}" 找不到對應的引擎安裝路徑 (已檢查 LauncherInstalled.dat 與 HKCU Builds)`
    );
  }
  return engineRoot;
}

function main() {
  const srcRoot = path.join(resolveEngineRoot(), "Engine", "Content", "Localization");
  if (!fs.existsSync(srcRoot)) {
    throw new Error(`找不到引擎 Localization 目錄: ${srcRoot}`);
  }

  const dstRoot = (process.argv[2] || path.resolve(__dirname, "../Content/Localization")).replace(/[\\/]+$/, "");
  const overridesFile = path.join(__dirname, "overrides.json");
  const overrides = loadOverrides(overridesFile, jobs);

  for (const target of jobs) {
    const inFile = path.join(srcRoot, target, "zh-Hans", `${target}.locres`);
    const outFile = path.join(dstRoot, target, "zh-Hant", `${target}.locres`);
    const r = convertFile(inFile, outFile, makeReplacer(overrides, target));
    console.log(
      `${target}: entries=${r.entries} ns=${r.namespaces} strings=${r.strings} changed=${r.changed} -> ${r.sizeKB} KB`
    );
  }

  const active = [...overrides.terms, ...overrides.exact];
  if (active.length > 0) {
    console.log("overrides:");
    for (const it of active) {
      const scope = it.target === "*" ? "all" : it.target;
      const kind = overrides.exact.includes(it) ? "exact" : "term";
      const note = it.hits === 0 ? " (未套用到任何字串)" : "";
      console.log(`  [${scope}] ${kind}: ${it.from} -> ${it.to}  hits=${it.hits}${note}`);
    }
  }
}

try {
  main();
} catch (err) {
  console.error(`Error: ${err.message}`);
  process.exit(1);
}
