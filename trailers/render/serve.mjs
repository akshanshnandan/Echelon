// Minimal static server for the offline trailer renderer (port 5183 by default).
//   /trailers/*  -> this repository's trailers/ directory (viewer + director source)
//   /three/*     -> web/node_modules/three (pinned dependency of the web app)
//   /media/*     -> ECHELON_MEDIA (default C:/Users/aksha/Desktop/Echelon-media/trailers) for verified snapshot data + fonts
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { resolve, extname, normalize, sep } from "node:path";

const root = resolve(import.meta.dirname, "../..");
export const mediaRoot = resolve(process.env.ECHELON_MEDIA ?? "C:/Users/aksha/Desktop/Echelon-media/trailers");
const mounts = { "/trailers/": resolve(root, "trailers"), "/three/": resolve(root, "web/node_modules/three"), "/media/": mediaRoot, "/webfonts/": resolve(root, "web/public/fonts") };
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json",
  ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".ttf": "font/ttf", ".svg": "image/svg+xml" };

export function serve(port = Number(process.env.TRAILER_PORT ?? 5183)) {
  const server = createServer(async (req, res) => {
    try {
      const url = decodeURIComponent(new URL(req.url, "http://x").pathname);
      const mount = Object.keys(mounts).find(m => url.startsWith(m));
      if (!mount) { res.writeHead(404).end(); return; }
      const base = mounts[mount];
      const file = normalize(resolve(base, "." + sep + url.slice(mount.length)));
      if (!file.startsWith(base)) { res.writeHead(403).end(); return; }
      if (!(await stat(file)).isFile()) throw new Error("not file");
      res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
      res.end(await readFile(file));
    } catch { res.writeHead(404).end(); }
  });
  return new Promise(ok => server.listen(port, "127.0.0.1", () => ok(server)));
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const s = await serve();
  console.log("trailer server on http://127.0.0.1:" + s.address().port + "/trailers/viewer/index.html");
}
