// Packs all static assets into a standalone TypeScript entrypoint and compiles dist/ShalomVS.exe
import { readdirSync, statSync, mkdirSync } from "fs";
import { join, relative } from "path";

const ROOT = join(import.meta.dir, "..");
const DIST = join(ROOT, "dist");
mkdirSync(DIST, { recursive: true });

const INCLUDE_FILES = [
  "index.html",
  "styles.css",
  "manifest.json",
  "sw.js",
  "assets/icon.svg",
  "assets/icon-192.png",
  "assets/icon-512.png",
];

const INCLUDE_DIRS = ["src", "assets/voice"];

function collectFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      results.push(...collectFiles(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

async function main() {
  const allPaths: string[] = INCLUDE_FILES.map((p) => join(ROOT, p));
  for (const d of INCLUDE_DIRS) {
    allPaths.push(...collectFiles(join(ROOT, d)));
  }

  const assetEntries: string[] = [];
  for (const fullPath of allPaths) {
    const rel = "/" + relative(ROOT, fullPath).replace(/\\/g, "/");
    const bytes = new Uint8Array(await Bun.file(fullPath).arrayBuffer());
    const b64 = Buffer.from(bytes).toString("base64");
    assetEntries.push(`  ${JSON.stringify(rel)}: ${JSON.stringify(b64)},`);
  }

  const entrySource = `// Auto-generated standalone executable entry for ShalomVS
import { existsSync } from "fs";

const ASSETS_B64: Record<string, string> = {
${assetEntries.join("\n")}
};

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".wav": "audio/wav",
};

const cache = new Map<string, Uint8Array>();
function getAsset(pathname: string): Uint8Array | null {
  if (cache.has(pathname)) return cache.get(pathname)!;
  const b64 = ASSETS_B64[pathname];
  if (!b64) return null;
  const buf = new Uint8Array(Buffer.from(b64, "base64"));
  cache.set(pathname, buf);
  return buf;
}

function startServer(preferredPort: number) {
  for (let port = preferredPort; port < preferredPort + 20; port++) {
    try {
      return Bun.serve({
        port,
        fetch(req) {
          const url = new URL(req.url);
          const pathname = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
          const data = getAsset(pathname);
          if (!data) return new Response("Not Found", { status: 404 });
          const ext = pathname.slice(pathname.lastIndexOf(".")).toLowerCase();
          return new Response(data, {
            headers: {
              "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
              "Cache-Control": "no-cache",
            },
          });
        },
      });
    } catch {
      // Try next port
    }
  }
  throw new Error("Nenhuma porta livre encontrada entre 3000 e 3019.");
}

const server = startServer(Number(process.env.PORT) || 3000);
const url = \`http://localhost:\${server.port}\`;
console.log("========================================");
console.log("  ShalomVS — Multitrack & Click");
console.log(\`  Rodando em: \${url}\`);
console.log("  Mantenha esta janela aberta durante o uso.");
console.log("========================================");

// Launch in native app-window mode via Edge or Chrome (fallback to default browser)
const browserCandidates = [
  "C:\\\\Program Files (x86)\\\\Microsoft\\\\Edge\\\\Application\\\\msedge.exe",
  "C:\\\\Program Files\\\\Microsoft\\\\Edge\\\\Application\\\\msedge.exe",
  "C:\\\\Program Files\\\\Google\\\\Chrome\\\\Application\\\\chrome.exe",
  "C:\\\\Program Files (x86)\\\\Google\\\\Chrome\\\\Application\\\\chrome.exe",
];

let launched = false;
for (const exe of browserCandidates) {
  if (existsSync(exe)) {
    Bun.spawn([exe, \`--app=\${url}\`], { stdout: "ignore", stderr: "ignore" });
    launched = true;
    break;
  }
}
if (!launched) {
  Bun.spawn(["cmd", "/c", "start", "", url], { stdout: "ignore", stderr: "ignore" });
}
`;

  const entryPath = join(ROOT, "scripts", ".standaloneEntry.ts");
  await Bun.write(entryPath, entrySource);

  const outExe = join(DIST, "ShalomVS.exe");
  console.log("Compilando executável standalone para Windows...");
  const proc = Bun.spawn(["bun", "build", "--compile", "--minify", entryPath, "--outfile", outExe], {
    stdout: "inherit",
    stderr: "inherit",
  });
  const code = await proc.exited;
  if (code !== 0) {
    throw new Error(`Falha ao compilar ShalomVS.exe (código ${code})`);
  }
  const sizeMb = (statSync(outExe).size / 1024 / 1024).toFixed(2);
  console.log(`Executável gerado com sucesso: ${outExe} (${sizeMb} MB)`);
}

main();
